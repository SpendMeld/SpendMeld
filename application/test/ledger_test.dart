import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/ledger.dart';
import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/data/vault.dart';
import 'package:spendmeld/data/api.dart';

void main() {
  // A synthetic Web Crypto fixture created with apps/web/src/vault.ts.
  test('opens the original outlay-2 Web Crypto envelope', () async {
    final raw = await File('test/fixtures/web-vault.json').readAsString();
    final temp = await Directory.systemTemp.createTemp();
    addTearDown(() => temp.delete(recursive: true));
    final file = File('${temp.path}/migrated');
    final v = await Vault.open(file, 'public example passphrase', restore: raw);
    expect(file.existsSync(), isFalse);
    expect(
      (await Ledger.offline(
        v,
      ).call('/statement?period=2025-05'))['entries'].single['amount'],
      1567,
    );
    await v.save(v.state);
    expect(file.existsSync(), isTrue);
  });

  test('calculator adds only valid, positive totals in minor units', () {
    expect(calculate('20 + 11.2 - 3.50', 'INR'), 2770);
    expect(() => calculate('20 - 30', 'INR'), throwsFormatException);
    expect(() => calculate('5 + 2.15', 'JPY'), throwsFormatException);
  });
  test('splits preserve the last minor unit and reject invalid totals', () {
    for (final method in methods) {
      final weights = switch (method) {
        'percent' => [3500, 6500],
        'exact' => [40, 61],
        _ => [1, 1],
      };
      final parts = allocate(101, method, [
        for (final (i, v) in weights.indexed) {'uid': '$i', 'value': v},
      ]);
      expect(sum(parts), 101);
      if (method == 'equal') expect(parts.first['amount'], 51);
    }
    expect(
      () => allocate(200, 'exact', [
        {'uid': '0', 'value': 90},
      ]),
      throwsFormatException,
    );
    expect(() => minor('0.5', 'JPY'), throwsFormatException);
    expect(minor('10.1', 'INR'), 1010);
  });
  test('calendar recurrence preserves the day of month', () {
    final b = newVault('Kay');
    writeBook(b, '/entries', {
      'amount': 50,
      'kind': 'income',
      'day': '2024-01-31',
      'monthly': true,
    }, 'POST');
    postMonthly(b, '2024-03-31');
    postMonthly(b, '2024-03-31');
    expect(rows(b['entries']).map((e) => e['day']), [
      '2024-03-31',
      '2024-02-29',
      '2024-01-31',
    ]);
  });
  test('split payment clears debt without double-counting settlement', () {
    final b = newVault('Me');
    final id = writeBook(b, '/groups', {
      'name': 'Trip',
      'method': 'equal',
    }, 'POST')['id'];
    writeBook(b, '/groups/$id/member', {'name': 'Friend'}, 'POST');
    RowData group() => readBook(b, '/groups/$id');
    final members = rows(group()['members']);
    writeBook(b, '/entries', {
      'amount': 500,
      'title': 'Lunch',
      'kind': 'expense',
      'group': id,
      'day': '2026-06-01',
      'split': {
        'method': 'equal',
        'parts': [
          for (final m in members) {'uid': m['uid'], 'value': 1},
        ],
      },
    }, 'POST');
    final t = rows(group()['transfers']).single;
    expect(t['amount'], 250);
    writeBook(b, '/groups/$id/pay', t, 'POST');
    expect(group()['transfers'], isEmpty);
    expect(
      rows(readBook(b, '/statement?period=2026-06')['entries'])
          .single['amount'],
      250,
    );
  });
  test('only trusted origins and debug loopback are accepted', () {
    expect(() => originFor('http://example.org'), throwsFormatException);
    expect(() => originFor('https://example.org/api'), throwsFormatException);
    expect(
      () => originFor('https://user:p@example.org'),
      throwsFormatException,
    );
    expect(originFor('https://example.org/').host, 'example.org');
  });
  test(
    'encrypted ledger survives writes, reopen and restore across currencies',
    () async {
      final temp = await Directory.systemTemp.createTemp();
      addTearDown(() => temp.delete(recursive: true));
      final f = File('${temp.path}/vault');
      final secret = uid();
      final vault = await Vault.open(
        f,
        secret,
        initial: newVault('Private Person'),
      );
      final db = Ledger.offline(vault)..currency = 'EUR';
      await db.call('/entries', {
        'amount': 150,
        'day': '2026-07-02',
        'title': 'Trip',
        'category': 'Other',
        'kind': 'expense',
      });
      final raw = await f.readAsString();
      expect(raw, isNot(contains('Private Person')));
      final v = await Vault.open(
        File('${temp.path}/restored'),
        secret,
        restore: raw,
      );
      await v.save(v.state);
      final after = Ledger.offline(await Vault.open(v.file, secret));
      expect((await after.call('/statement?period=2026'))['entries'], isEmpty);
      after.currency = 'EUR';
      expect(
        (await after.call('/statement?period=2026'))['entries'].single['title'],
        'Trip',
      );
      await expectLater(Vault.open(f, uid()), throwsFormatException);
    },
    timeout: const Timeout(Duration(minutes: 3)),
  );
}
