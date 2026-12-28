import 'dart:async';
import 'dart:convert';

import 'package:supabase/supabase.dart';

import '../data/money.dart';

abstract interface class Relay {
  Future<String> connect(
    String? session,
    void Function(String) persist,
    void Function() wake,
  );
  Future<RowData> call(String function, RowData command);
  void close();
}

class SupabaseRelay implements Relay {
  final String url, key;
  SupabaseRelay(this.url, this.key);
  static bool valid(String url, String key) =>
      RegExp(r'^https://[a-z0-9]{12,32}\.supabase\.co$').hasMatch(url) &&
      RegExp(r'^sb_publishable_[A-Za-z0-9_-]{12,128}$').hasMatch(key);
  SupabaseClient? _client;
  StreamSubscription<AuthState>? _listener;
  bool closed = false;
  @override
  Future<String> connect(
    String? session,
    void Function(String) persist,
    void Function() wake,
  ) async {
    if (!valid(url, key)) {
      throw const FormatException('Enter the project URL and publishable key.');
    }
    final client = _client ??= SupabaseClient(url, key);
    if (client.auth.currentSession == null) {
      if (session == null) {
        await client.auth.signInAnonymously();
      } else {
        await client.auth.recoverSession(session);
      }
    }
    if (closed) throw StateError('Locked');
    final id = client.auth.currentUser!.id;
    persist(jsonEncode(client.auth.currentSession!.toJson()));
    if (_listener == null) {
      _listener = client.auth.onAuthStateChange.listen(
        (event) {
          if (event.session != null && !closed) {
            persist(jsonEncode(event.session!.toJson()));
          }
        },
        onError: (_) {
          if (!closed) wake();
        },
      );
      client
          .channel('sm-inbox-$id')
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'sm_wakes',
            filter: PostgresChangeFilter(
              type: PostgresChangeFilterType.eq,
              column: 'recipient',
              value: id,
            ),
            callback: (_) => wake(),
          )
          .subscribe((status, error) {
            if (status == RealtimeSubscribeStatus.subscribed) wake();
          });
    }
    return id;
  }

  @override
  Future<RowData> call(String function, RowData command) async {
    if (closed) throw StateError('Locked');
    return await _client!
            .rpc(function, params: {'cmd': command})
            .timeout(const Duration(seconds: 15))
        as RowData;
  }

  @override
  void close() {
    closed = true;
    _listener?.cancel();
    _client?.dispose();
  }
}
