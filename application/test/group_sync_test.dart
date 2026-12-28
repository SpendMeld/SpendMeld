import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/ledger.dart';
import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/data/vault.dart';
import 'package:spendmeld/sync/codec.dart';
import 'package:spendmeld/sync/ledger.dart';
import 'package:spendmeld/sync/relay.dart';
import 'package:spendmeld/sync/postgres.dart';
import 'package:spendmeld/screens/shared_groups.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  test('selects one relay and keeps self-hosted origins isolated', () {
    const url = 'https://sync.example.org',
        key = 'sb_publishable_examplelocaltest';
    final own = groupRelay(url, '');
    expect(own, isA<PostgresRelay>());
    own.close();
    final hosted = groupRelay('https://localexample.supabase.co', key);
    expect(hosted, isA<SupabaseRelay>());
    hosted.close();
    expect(invitationScope('https://localexample.supabase.co'), 'localexample');
    expect(
      invitationScope(url),
      isNot(invitationScope('https://sync.example.com')),
    );
    expect(invitationScope(url), isNot(invitationScope('$url:8443')));
    expect(() => groupRelay(url, key), throwsFormatException);
    for (final bad in [
      'http://remote.test',
      'postgresql://db/a',
      'https://u:p@host',
      'https://localexample.supabase.co',
      '$url/',
      '$url?secret=x',
      '$url#secret',
      '$url:99999',
    ]) {
      expect(validGateway(bad), isFalse, reason: bad);
    }
    final token = transferSecret();
    expect(token, hasLength(43));
    expect(transferDigest(token), hasLength(64));
    expect(transferDigest(token), isNot(transferDigest(transferSecret())));
  });

  test('pairing code binds the signer and the group', () async {
    final a = secret(), b = secret(), g = uid(), m = uid();
    final left = await memberKey(a, await invitePublic(b), g, m);
    final right = await memberKey(b, await invitePublic(a), g, m);
    expect(left, right);
    expect(await memberKey(b, await invitePublic(a), uid(), m), isNot(left));
    expect(
      await verificationCode(left, await deviceKey(a)),
      isNot(await verificationCode(left, await deviceKey(b))),
    );
  });
  test('signature binds actor, event id, group and epoch', () async {
    final key = secret(),
        seed = secret(),
        g = uid(),
        m = uid(),
        signer = await deviceKey(seed);
    final event = {'id': uid(), 'title': 'Test dinner'};
    final packet = await pack(seed, key, g, 2, m, event);
    final row = {
      'eid': packet['id'],
      'actor': m,
      'epoch': 2,
      'payload': packet['payload'],
    };
    expect(await unpack(signer, key, g, row), event);
    for (final patch in [
      {'eid': uid()},
      {'actor': uid()},
      {'epoch': 3},
    ]) {
      await expectLater(
        unpack(signer, key, g, {...row, ...patch}),
        throwsA(anything),
      );
    }
    await expectLater(unpack(signer, key, uid(), row), throwsA(anything));
    await expectLater(
      unpack(await deviceKey(secret()), key, g, row),
      throwsA(anything),
    );
  });
  test('only the author may correct a bill at its current version', () {
    final a = uid(), b = uid(), id = uid();
    final ledger = SharedLedger([
      {'uid': a},
      {'uid': b},
    ]);
    ledger.apply({
      'op': 'bill',
      'id': id,
      'amount': 301,
      'title': 'Coffee',
      'people': [a, b],
      'day': '2026-11-17',
    }, a);
    final before = {...ledger.net};
    final event = {
      'id': uid(),
      'day': '2026-11-17',
      'op': 'void',
      'base': id,
      'target': id,
    };
    expect(() => ledger.apply(event, b), throwsFormatException);
    expect(
      () => ledger.apply({...event, 'base': uid()}, a),
      throwsFormatException,
    );
    expect(ledger.net, before);
    ledger.apply(event, a);
    expect(ledger.net, {a: 0, b: 0});
  });
  test('rejects secret keys and unexpected origins', () {
    expect(
      SupabaseRelay.valid(
        'https://localexample.supabase.co',
        'sb_publishable_examplelocaltest',
      ),
      isTrue,
    );
    expect(
      SupabaseRelay.valid(
        'https://localexample.supabase.co',
        'sb_secret_examplelocaltest',
      ),
      isFalse,
    );
    expect(
      SupabaseRelay.valid(
        'https://localexample.supabase.co.attacker.test',
        'sb_publishable_examplelocaltest',
      ),
      isFalse,
    );
  });
  test('personal backups omit even the wrapped group snapshot', () async {
    final dir = await Directory.systemTemp.createTemp();
    addTearDown(() => dir.delete(recursive: true));
    final pass = uid();
    final vault = await Vault.open(
      File('${dir.path}/local'),
      pass,
      initial: {...newVault('Maya'), 'sync': 'device-bound'},
    );
    final raw = utf8.decode(await vault.personalExport());
    final file = File('${dir.path}/copy');
    await file.writeAsString(raw);
    final copy = await Vault.open(file, pass);
    expect(copy.state.containsKey('sync'), isFalse);
    expect(vault.state['sync'], 'device-bound');
  });
  testWidgets(
    'small screens can open sync without creating a remote identity',
    (tester) async {
      final dir = Directory.systemTemp.createTempSync();
      addTearDown(() => dir.deleteSync(recursive: true));
      final vault = await tester.runAsync(
        () => Vault.open(
          File('${dir.path}/test'),
          uid(),
          initial: newVault('Maya'),
        ),
      );
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(theme: ThemeData.dark(), home: SharedGroups(vault!, 'INR')),
      );
      await tester.tap(find.text('Set up sync'));
      await tester.pumpAndSettle();
      expect(find.text('Publishable key'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Publishable key'), findsNothing);
      expect(vault.state.containsKey('sync'), isFalse);
    },
  );
}
