import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'money.dart';

Uri originFor(String input) {
  final u = Uri.tryParse(input.trim());
  if (u == null ||
      u.host.isEmpty ||
      u.userInfo.isNotEmpty ||
      u.hasFragment ||
      u.hasQuery ||
      (u.path != '/' && u.path != '')) {
    throw const FormatException(
      'Use a server origin without a path or credentials.',
    );
  }
  final local =
      kDebugMode &&
      u.scheme == 'http' &&
      ['localhost', '127.0.0.1', '10.0.2.2', '::1'].contains(u.host);
  if (u.scheme != 'https' && !local) {
    throw const FormatException('A trusted HTTPS host is required.');
  }
  return Uri.parse(u.origin);
}

class Api {
  final Uri origin;
  final _http = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  String? _token;
  void Function()? expired;
  Api(String url) : origin = originFor(url);
  void close() {
    _token = null;
    expired = null;
    _http.close(force: true);
  }

  Future<dynamic> call(
    String path, {
    String currency = 'INR',
    RowData? data,
    String? method,
  }) async {
    final req = await _http.openUrl(
      method ?? (data == null ? 'GET' : 'POST'),
      origin.resolve('/api$path'),
    );
    req.followRedirects = false;
    req.headers
      ..contentType = ContentType.json
      ..set('X-Outlay', 'native')
      ..set('X-Currency', currency);
    if (_token != null) req.headers.set('Authorization', 'Bearer $_token');
    if (data != null) req.write(jsonEncode(data));
    final result = await req.close().timeout(const Duration(seconds: 25));
    if (result.statusCode == 401 && _token != null) {
      _token = null;
      expired?.call();
    }
    final text = await utf8.decoder
        .bind(result)
        .join()
        .timeout(const Duration(seconds: 25));
    dynamic body;
    try {
      body = jsonDecode(text);
    } catch (_) {
      throw const FormatException(
        'Unexpected response. Check the SpendMeld server address.',
      );
    }
    if (result.statusCode < 200 || result.statusCode >= 300) {
      throw FormatException(
        body is Map ? body['error'] ?? 'Request failed.' : 'Request failed.',
      );
    }
    if ([
      '/login',
      '/register',
      '/phone/verify',
      '/google/mobile',
    ].contains(path)) {
      final token = body.remove('token');
      if (token is! String || token.length != 43) {
        throw const FormatException('No mobile session received.');
      }
      _token = token;
    }
    return body;
  }
}
