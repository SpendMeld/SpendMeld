import 'dart:convert';
import 'dart:io';

import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/sync/engine.dart';
import 'package:spendmeld/sync/relay.dart';

String sql(String statement) {
  final result = Process.runSync('psql', [
    '-XqAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    statement,
  ]);
  if (result.exitCode != 0) {
    throw StateError('PostgreSQL rejected the test operation.');
  }
  return result.stdout.toString().trim();
}

void check(bool value, String name) {
  if (!value) throw StateError(name);
}

void denied(void Function() fn) {
  try {
    fn();
  } catch (_) {
    return;
  }
  throw StateError('Unauthorized action succeeded');
}

class Client implements Relay {
  final String id = uid();
  bool offline = false;
  String? saved;
  late GroupSync engine;
  Client() {
    sql("insert into auth.users values('$id')");
    start();
  }
  void start() {
    engine = GroupSync(
      'https://localexample.supabase.co',
      this,
      (s) async {
        saved = s;
      },
      (_) {},
      saved,
    );
  }

  @override
  Future<String> connect(
    String? session,
    void Function(String) persist,
    void Function() wake,
  ) async {
    persist(id);
    return id;
  }

  @override
  void close() {}
  String asUser(String statement) =>
      sql("set role authenticated; set sm.test_user='$id'; $statement");
  @override
  Future<RowData> call(String function, RowData command) async {
    if (offline) throw StateError('Offline');
    final body = jsonEncode(command).replaceAll("'", "''");
    return jsonDecode(asUser("select public.$function('$body'::jsonb)"));
  }

  RowData get room => rows(engine.view()['rooms']).first;
  Future<void> send(String op, [RowData? extra]) => engine.run({
    'op': op,
    if (engine.rooms.isNotEmpty) 'gid': room['gid'],
    ...?extra,
  });
  Future<void> sync() => send('refresh');
  RowData get last => rows(room['entries']).first;
  Future<void> amend(String op, [RowData? extra]) =>
      send(op, {'target': last['id'], 'base': last['version'], ...?extra});
  Future<void> pair(Client guest) async {
    await send('invite');
    await guest.send('join', {'name': 'Guest', 'code': room['invite']});
    await sync();
    check(
      guest.room['check'] == room['check'] && room['check'] != null,
      'comparison code',
    );
    await send('approve', {'member': guest.id, 'check': room['check']});
    await guest.sync();
    check(guest.room['status'] == 'active', 'approval');
  }
}

Future<void> main() async {
  final a = Client(), b = Client(), c = Client();
  await a.send('create', {'name': 'Maya', 'title': 'Trip', 'currency': 'INR'});
  final g = a.room['gid'];
  await a.pair(b);
  denied(() => c.asUser('select * from sm_private.events'));
  check(
    c.asUser('select count(*) from public.sm_wakes') == '0',
    'recipient RLS',
  );
  check(
    (await c.call('sm_sync', {'gid': g}))['status'] == 'unavailable',
    'non-member',
  );
  final proof = sql(
    "select count(*) from sm_private.rooms where gid='$g' and invite_hash is null",
  );
  check(proof == '1', 'token consumed');
  b.offline = true;
  await b.send('bill', {'title': 'Taxi', 'amount': '450'});
  await b.sync();
  check(b.room['pending'] == 1, 'outbox');
  b.engine.close();
  b.start();
  b.offline = false;
  await b.sync();
  await a.sync();
  check(b.room['pending'] == 0 && a.last['title'] == 'Taxi', 'restart');
  check(rows(a.room['members']).first['net'] == -22500, 'equal split');
  check(
    !sql('select payload from sm_private.events').contains('Taxi'),
    'ciphertext',
  );
  final event = rows(b.engine.rooms.first['history']).first['event'];
  b.engine.rooms.first['outbox'].add(event);
  // Recreate a lost acknowledgement and request the same sequence.
  b.engine.rooms.first['cursor'] = 0;
  b.engine.rooms.first['history'].clear();
  await b.sync();
  check(
    b.room['pending'] == 0 &&
        sql('select count(*) from sm_private.events') == '1',
    'deduplication',
  );
  await b.amend('edit', {'title': 'Airport taxi', 'amount': '400'});
  await b.sync();
  await a.sync();
  check(a.last['amount'] == 40000, 'edit');
  await b.amend('void');
  await b.sync();
  await a.sync();
  check(rows(a.room['members']).first['net'] == 0, 'void');
  await b.send('bill', {'amount': '500', 'title': 'Dinner'});
  await b.sync();
  await a.sync();
  await a.send('pay', {'amount': '250', 'to': b.id});
  await a.sync();
  await b.sync();
  check(b.last['status'] == 'pending', 'pending repayment');
  await b.amend('accept');
  await b.sync();
  await a.sync();
  check(rows(a.room['members']).first['net'] == 0, 'confirmation');
  await a.pair(c);
  await a.send('remove', {'member': b.id});
  await a.send('bill', {'amount': '100', 'title': 'Lunch'});
  await a.sync();
  await b.sync();
  await c.sync();
  check(
    b.room['status'] == 'unavailable' && c.last['title'] == 'Lunch',
    'member removal',
  );
  check(sql('select max(epoch) from sm_private.events') == '2', 'key rotation');
  await c.call('sm_sync', {
    'gid': g,
    'revision': c.engine.rooms.first['revision'],
    'push': [
      {'id': uid(), 'payload': 'x' * 100},
    ],
  });
  await a.sync();
  check(
    a.room['conflicts'] == 1 && a.last['title'] == 'Lunch',
    'reject corrupt event',
  );
  for (final client in [a, b, c]) {
    client.engine.close();
  }
  stdout.writeln(
    'PASS: pairing, RLS, offline restart, deduplication, corrections, settlement and removal',
  );
}
