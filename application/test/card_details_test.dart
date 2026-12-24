import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/card_details.dart';
import 'package:spendmeld/data/vault.dart';

void main() {
  const form = {
    'bank': 'Test Bank',
    'network': 'Visa',
    'digits': '4321',
    'number': '4111 1111 1111 1111',
    'expiry': '07/32',
    'cvv': '012',
    'holder': 'Test User',
  };
  test(
    'Reference mode drops sensitive fields and full mode validates inputs',
    () {
      expect(cardRecord(form, full: false), {
        'bank': 'Test Bank',
        'network': 'Visa',
        'digits': '4321',
      });
      for (final field in [
        {'number': '4111111111111112'},
        {'expiry': '13/30'},
        {'cvv': '12'},
        {'holder': ''},
      ]) {
        expect(
          () => cardRecord({...form, ...field}, full: true),
          throwsFormatException,
        );
      }
    },
  );
  test('Legacy and full records round-trip through a separate encrypted card vault', () async {
    final dir = await Directory.systemTemp.createTemp();
    addTearDown(() => dir.delete(recursive: true));
    final file = File('${dir.path}/cards.bin');
    const pass = 'test-only-passphrase';
    final record = cardRecord(form, full: true);
    expect(record['digits'], '1111');
    final records = [cardRecord(form, full: false), record];
    await Vault.open(
      file,
      pass,
      format: 'cards-1',
      initial: {'cards': records},
    );
    final raw = await file.readAsString();
    expect(raw, isNot(contains(record['number']!)));
    expect(raw, isNot(contains('Test User')));
    final reopened = await Vault.open(file, pass, format: 'cards-1');
    expect(reopened.state['cards'], records);
    await expectLater(
      Vault.open(file, 'another-passphrase', format: 'cards-1'),
      throwsFormatException,
    );
    const next = 'test-replacement-passphrase';
    await expectLater(
      Vault.changePassword(file, 'bad-passphrase', next, format: 'cards-1'),
      throwsFormatException,
    );
    expect(await file.readAsString(), raw);
    await Vault.changePassword(file, pass, next, format: 'cards-1');
    await expectLater(
      Vault.open(file, pass, format: 'cards-1'),
      throwsFormatException,
    );
    expect(
      (await Vault.open(file, next, format: 'cards-1')).state['cards'],
      records,
    );
  });
}
