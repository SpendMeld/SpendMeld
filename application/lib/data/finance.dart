import 'dart:math';

import 'money.dart';

// Fixed-point rate expressed as base units per foreign unit. Round once.
int convertTrip(int amount, String from, String to, String rate) {
  if (from == to) return amount;
  if (!RegExp(r'^\d{1,8}(\.\d{1,8})?$').hasMatch(rate)) {
    throw const FormatException(
      'Use a positive rate with up to eight decimal places.',
    );
  }
  final parts = rate.split('.');
  final scale =
      BigInt.from(10).pow(parts.length == 1 ? 0 : parts.last.length) *
      BigInt.from(whole(from) ? 1 : 100);
  final numerator =
      BigInt.from(amount) *
      BigInt.parse(parts.join()) *
      BigInt.from(whole(to) ? 1 : 100);
  final result = (numerator + scale ~/ BigInt.two) ~/ scale;
  if (result <= BigInt.zero || result > BigInt.from(99999999999)) {
    throw const FormatException('Check the rate and converted amount.');
  }
  return result.toInt();
}

int? tripLimit(String name, String currency) {
  if (!name.startsWith('Trip · ') || !name.endsWith(' $currency')) return null;
  try {
    return minor(name.split(' · ').last.split(' ').first, currency);
  } on FormatException {
    return null;
  }
}

String cardSummary(RowData plan, DateTime now) {
  final String c = plan['currency'];
  final int used = plan['balance'], limit = plan['limit'];
  final due = plan['due'] as String;
  final status = used == 0
      ? 'Paid'
      : due.compareTo(day(now)) < 0
      ? 'Overdue since $due'
      : 'Due $due';
  final int count = plan['count'];
  return 'Outstanding ${money(used, c)} of ${money(limit, c)} · ${(100 * used / limit).toStringAsFixed(1)}% used\nStatement ${plan["statement"]} · $status'
      '${count == 0 ? "" : "\n$count monthly EMIs of ${money(plan["emi"], c)} remaining"}';
}

// Nearest-example intent classification with cosine similarity on token sets.
// Only the inferred intent selects a calculation. Amounts never come from a model.
const _examples = {
  'income': ['income', 'earn earned earnings', 'salary', 'money received'],
  'net': ['balance', 'net', 'save saved savings', 'left over', 'cash flow'],
  'top': [
    'biggest category',
    'most spending',
    'top expenses',
    'highest spend',
    'largest category',
    'where money go',
  ],
  'count': ['count', 'many transactions', 'number purchases'],
  'spend': ['spent', 'spending', 'expenses', 'spend', 'cost', 'paid', 'total'],
};
Set<String> _tokens(String s) =>
    RegExp('[a-z]+').allMatches(s.toLowerCase()).map((m) => m[0]!).toSet();
String? _intent(Set<String> words) {
  double best = 0;
  String? result;
  for (final item in _examples.entries) {
    for (final phrase in item.value) {
      final sample = _tokens(phrase);
      final score =
          sample.intersection(words).length /
          sqrt(sample.length * max(1, words.length));
      if (score > best) {
        best = score;
        result = item.key;
      }
    }
  }
  return result;
}

String financeAnswer(String query, List<RowData> items, String c) {
  final words = _tokens(query);
  final matches = categories
      .where((cat) => words.contains(cat.toLowerCase()))
      .toList();
  final category = matches.firstOrNull;
  final data = items.where(
    (e) => category == null || e['category'] == category,
  );
  final expenses = data.where((e) => e['kind'] == 'expense');
  final income = total(data, 'income');
  final spend = sum(expenses);
  final label = category ?? 'All categories';
  if (matches.length > 1) return 'Ask about one category at a time.';
  switch (_intent(words) ?? (category == null ? null : 'spend')) {
    case 'count':
      return '$label · ${data.length} entries';
    case 'income':
      return '$label · Income ${money(income, c)}';
    case 'net':
      return '$label · Income minus expenses ${money(income - spend, c)}';
    case 'spend':
      return '$label · Spent ${money(spend, c)}';
    case 'top':
      final totals = <String, int>{};
      for (final e in expenses) {
        totals.update(
          e['category'],
          (n) => n + (e['amount'] as int),
          ifAbsent: () => e['amount'],
        );
      }
      if (totals.isEmpty) return 'No matching expenses.';
      final top = totals.entries.reduce((a, b) => a.value >= b.value ? a : b);
      return 'Largest spending category · ${top.key} · ${money(top.value, c)}';
    default:
      return 'Try “Food spending”, “Income”, “Savings” or “Top expenses”.';
  }
}
