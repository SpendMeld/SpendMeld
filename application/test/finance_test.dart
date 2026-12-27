import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/finance.dart';
import 'package:spendmeld/data/money.dart';

void main() {
  test('Trip rates round once across currency precisions', () {
    expect(convertTrip(100, 'JPY', 'INR', '0.555'), 5550);
    expect(convertTrip(150, 'USD', 'JPY', '101'), 152);
    expect(convertTrip(101, 'USD', 'INR', '83.25'), 8408);
    for (final rate in ['0', '-1', 'NaN', '0.000000001']) {
      expect(() => convertTrip(1, 'USD', 'INR', rate), throwsFormatException);
    }
    expect(tripLimit('Trip · Goa · 10.50 INR', 'INR'), 1050);
    expect(tripLimit('Trip · Goa · 10.50 INR', 'USD'), isNull);
    expect(tripLimit('Goa', 'INR'), isNull);
  });
  test('Local model uses personal statement amounts', () {
    final items = <RowData>[
      {'category': 'Food', 'amount': 1200, 'kind': 'expense'},
      {'category': 'Food', 'amount': 500, 'kind': 'expense'},
      {'category': 'Bills', 'amount': 1400, 'kind': 'expense'},
      {'category': 'Salary', 'amount': 5000, 'kind': 'income'},
    ];
    String answer(String q) => financeAnswer(q, items, 'INR');
    expect(
      answer('How much did I spend on food last month?'),
      contains('17.00'),
    );
    expect(answer('Top expenses'), contains('Food'));
    expect(answer('Savings'), contains('19.00'));
    expect(answer('Income'), contains('50.00'));
    expect(answer('stock tips'), startsWith('Try'));
  });
  test('Card summary flags overdue balances and paid statements', () {
    final plan = <String, dynamic>{
      'currency': 'INR',
      'limit': 10000,
      'balance': 2500,
      'statement': '2026-01-01',
      'due': '2026-01-21',
      'count': 2,
      'emi': 1000,
    };
    final date = DateTime(2026, 1, 22);
    expect(cardSummary(plan, date), contains('25.0%'));
    expect(cardSummary(plan, date), contains('Overdue'));
    expect(cardSummary({...plan, 'balance': 0}, date), contains('Paid'));
  });
}
