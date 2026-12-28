import 'dart:async';
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

import '../data/money.dart';
import 'codec.dart';
import 'relay.dart';

/// Only an HTTPS gateway origin can be configured on the client. PostgreSQL
/// credentials belong to the server. Loopback HTTP is for local tests.
bool validGateway(String value) {
  final uri = Uri.tryParse(value);
  if (uri == null ||
      !uri.hasAuthority ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      uri.hasQuery ||
      uri.hasFragment ||
      uri.path.isNotEmpty ||
      value.length > 255 ||
      uri.host.endsWith('.supabase.co') ||
      !RegExp(r'^[a-z0-9.-]+$').hasMatch(uri.host) ||
      !(uri.scheme == 'https' ||
          (uri.scheme == 'http' &&
              (uri.host == '127.0.0.1' || uri.host == 'localhost')))) {
    return false;
  }
  return uri.port > 0 && uri.port <= 65535 && uri.origin == value;
}

Relay groupRelay(String url, String key) {
  if (SupabaseRelay.valid(url, key)) return SupabaseRelay(url, key);
  if (key.isEmpty && validGateway(url)) return PostgresRelay(url);
  throw const FormatException(
    'Use a Supabase URL and publishable key, or a self-hosted HTTPS origin without a key.',
  );
}

// Keep existing SM1 Supabase invites valid. Bind self-hosted invites to the
// full origin (including the port), not just the first label of the hostname.
String invitationScope(String url) =>
    Uri.parse(url).host.endsWith('.supabase.co')
    ? Uri.parse(url).host.split('.').first
    : sha256.convert(utf8.encode(url)).toString();

String transferSecret() =>
    base64UrlEncode(base64Decode(secret())).replaceAll('=', '');
String transferDigest(String token) =>
    sha256.convert(utf8.encode(token)).toString();

class PostgresRelay implements Relay {
  final String url;
  final _client = http.Client();
  String? _token;
  bool _closed = false;
  bool _watching = false;

  PostgresRelay(this.url) {
    if (!validGateway(url)) {
      throw const FormatException('Check the relay origin.');
    }
  }

  Future<RowData> _post(String path, RowData body) async {
    if (_closed) throw StateError('Closed');
    final req = http.Request('POST', Uri.parse('$url/v1/$path'))
      ..followRedirects = false
      ..headers['Content-Type'] = 'application/json'
      ..body = jsonEncode(body);
    if (_token != null) req.headers['Authorization'] = 'Bearer $_token';
    final response = await _client
        .send(req)
        .then(http.Response.fromStream)
        .timeout(Duration(seconds: path == 'watch' ? 32 : 15));
    if (response.statusCode != 200) throw StateError('Relay unavailable');
    return jsonDecode(utf8.decode(response.bodyBytes)) as RowData;
  }

  @override
  Future<String> connect(
    String? session,
    void Function(String) persist,
    void Function() wake,
  ) async {
    if (session != null && !RegExp(r'^[A-Za-z0-9_-]{43}$').hasMatch(session)) {
      throw const FormatException('This session belongs to another provider.');
    }
    _token = session;
    final result = await _post(session == null ? 'devices' : 'session', {});
    if (_closed) throw StateError('Closed');
    final id = result['id'] as String;
    _token = session ?? result['token'] as String;
    persist(_token!);
    if (!_watching) {
      _watching = true;
      unawaited(_watch(result['stamp'] ?? '', wake));
    }
    return id;
  }

  Future<void> _watch(String stamp, void Function() wake) async {
    int backoff = 1;
    while (!_closed) {
      try {
        final res = await _post('watch', {'stamp': stamp});
        stamp = res['stamp'] as String;
        if (!_closed && (res['changed'] == true || backoff > 1)) wake();
        backoff = 1;
      } catch (_) {
        if (_closed) return;
        await Future<void>.delayed(Duration(seconds: backoff));
        if (backoff < 16) backoff *= 2;
      }
    }
  }

  @override
  Future<RowData> call(String function, RowData command) {
    if (function != 'sm_groups' && function != 'sm_sync') {
      throw StateError('Invalid method');
    }
    return _post(function, command);
  }

  @override
  void close() {
    _closed = true;
    _token = null;
    _client.close();
  }
}
