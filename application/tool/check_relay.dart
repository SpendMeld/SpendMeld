import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/sync/engine.dart';
import 'package:spendmeld/sync/postgres.dart';

void check(bool ok, String name) {
  if (!ok) throw StateError(name);
}

class Device {
  final String url;
  late GroupSync engine;
  String? saved;
  Device(this.url) {
    open();
  }
  void open() {
    engine = GroupSync(
      url,
      groupRelay(url, ''),
      (s) async {
        saved = s;
      },
      (_) {},
      saved,
    )..start();
  }

  RowData get room => rows(engine.view()['rooms']).first;
  Future<void> run(String op, [RowData? args]) => engine.run({
    'op': op,
    if (engine.rooms.isNotEmpty) 'gid': room['gid'],
    ...?args,
  });
  Future<void> until(bool Function(RowData) ready) async {
    for (int i = 0; i < 150; i++) {
      if (ready(room)) return;
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
    throw StateError('Missing automatic update');
  }
}

Future<void> main(List<String> args) async {
  final url = args.single;
  Future<int> post(
    String path,
    RowData data, [
    String? token,
    String? origin,
  ]) async => (await http.post(
    Uri.parse('$url/v1/$path'),
    headers: {
      'content-type': 'application/json',
      if (token != null) 'authorization': 'Bearer $token',
      'origin': ?origin,
    },
    body: jsonEncode(data),
  )).statusCode;
  check(await post('sm_sync', {}) == 401, 'anonymous read');
  check(await post('session', {}, transferSecret()) == 401, 'invalid session');
  check(
    await post('devices', {}, null, 'https://wrong.example') == 403,
    'cross-origin',
  );
  final a = Device(url), b = Device(url), other = PostgresRelay(url);
  try {
    await a.run('create', {
      'name': 'Owner',
      'title': 'Trip',
      'currency': 'INR',
    });
    await a.run('invite');
    final invite = a.room['invite'];
    await b.run('join', {'name': 'Member', 'code': invite});
    await a.until((r) => r['candidate'] != null);
    check(b.room['check'] == a.room['check'], 'pairing code');
    await a.run('approve', {'member': b.engine.me, 'check': a.room['check']});
    await b.until((r) => r['status'] == 'active');
    await other.connect(null, (_) {}, () {});
    final gid = a.room['gid'];
    check(
      (await other.call('sm_sync', {
            'gid': gid,
            'member': a.engine.me,
          }))['status'] ==
          'unavailable',
      'spoofed member',
    );
    final id = b.engine.me;
    b.engine.close();
    b.open();
    await b.run('refresh');
    check(b.engine.me == id, 'resume');
    await a.run('bill', {'title': 'Meter', 'amount': '450'});
    await b.until((r) => r['entries'].length == 1);
    check(rows(b.room['members']).last['net'] == -22500, 'split');
    await a.run('remove', {'member': id});
    await b.until((r) => r['status'] == 'unavailable');
    stdout.writeln(
      'PASS · PostgreSQL relay auth, invite, live bill, session recovery and removal',
    );
  } finally {
    a.engine.close();
    b.engine.close();
    other.close();
  }
}
