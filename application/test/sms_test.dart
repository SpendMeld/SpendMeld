import 'dart:convert';

import 'package:spendmeld/data/api.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:spendmeld/data/ledger.dart';
import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/data/sms.dart';
import 'package:spendmeld/data/vault.dart';
import 'package:spendmeld/screens/home.dart';

const alert =
    'HDFC A/c XX1234 debited by Rs.450.00 at ZOMATO via UPI. Ref 123456789012. Available balance Rs.12,350.';

class _Book extends Fake implements Ledger {
  final state = newVault('Test');
  @override
  bool get online => false;
  @override
  Api? get api => null;
  @override
  String get me => state['user']['id'];
  @override
  RowData get user => state['user'];
  @override
  Vault? get vault => null;
  @override
  String currency = 'INR';
  @override
  Future<dynamic> call(String path, [RowData? data, String? method]) async =>
      data == null
      ? readBook(state, path)
      : writeBook(state, path, data, 'POST');
}

void main() {
  final now = DateTime(2026, 12, 31);
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  test(
    'uses transaction amount and ignores balance, OTPs and ambiguous alerts',
    () {
      final d = parseAlert(alert, now)!;
      expect(d['amount'], 45000);
      expect(d['category'], 'Food');
      expect(d['title'], 'ZOMATO');
      expect(d['suffix'], '1234');
      expect(d.toString(), isNot(contains('123456789012')));
      expect(
        parseAlert('Salary INR 1,20,000 credited', now)!['amount'],
        12000000,
      );
      for (final text in [
        'OTP 123456 for INR 100 paid',
        'INR 22 paid failed',
        '₹540 payment due',
        'INR 200 debited and INR 5 fee',
        'Rs 100 debited then reversed',
        'Your account debited. Balance INR 123',
        'INR 0 withdrawn',
      ]) {
        expect(parseAlert(text, now), isNull, reason: text);
      }
    },
  );
  testWidgets(
    'removes legacy inbox settings without losing drafts or duplicate checks',
    (tester) async {
      final q = SmsQueue('test');
      final draft = parseAlert(alert, now)!;
      await SmsQueue.storage.write(
        key: q.key,
        value: jsonEncode({
          'since': 1,
          'drafts': [draft],
          'seen': <String, int>{},
        }),
      );
      await q.load();
      expect(q.drafts.single['requestId'], draft['requestId']);
      final stored = await SmsQueue.storage.read(key: q.key);
      expect(jsonDecode(stored!), isNot(contains('since')));
      expect(q.add(alert, now), isFalse);
      final other = SmsQueue('other');
      await other.load();
      expect(other.drafts, isEmpty);
      await q.resolve(q.drafts.single);
      await q.load();
      expect(q.drafts, isEmpty);
      expect(q.add(alert, now), isFalse);
    },
  );
  testWidgets(
    'unlock shows pending, edit stays pending, approve posts once and reject discards',
    (tester) async {
      final book = _Book();
      final q = SmsQueue('offline|${book.me}')
        ..add(alert, now)
        ..add('INR 99 spent at Shop', now);
      await q.save();
      await tester.pumpWidget(MaterialApp(home: Home(book, () {}, (_) {})));
      await tester.pumpAndSettle();
      expect(find.byType(SmsReview), findsOneWidget);
      Future<void> tap(String label) async {
        final target = find.text(label).first;
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      expect(find.text('Sync bank SMS'), findsNothing);
      expect(find.text('Scan now'), findsNothing);
      await tap('Reject');
      await q.load();
      expect(q.drafts.length, 1);
      await tap('Edit');
      await tester.enterText(find.byType(TextFormField).first, 'Dinner');
      await tap('Update draft');
      expect(book.state['entries'], isEmpty);
      await tap('Approve');
      expect(rows(book.state['entries']).single['title'], 'Dinner');
      await q.load();
      expect(q.drafts, isEmpty);
      await tap('Paste SMS');
      await tester.enterText(
        find.byType(TextFormField).first,
        'INR 150 spent at Swiggy',
      );
      await tap('Create draft');
      await q.load();
      expect(q.drafts.single['amount'], 15000);
      expect(rows(book.state['entries']), hasLength(1));
    },
  );
}
