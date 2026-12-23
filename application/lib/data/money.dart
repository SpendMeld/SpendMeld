import 'package:uuid/uuid.dart';

typedef RowData = Map<String, dynamic>;
List<RowData> rows(dynamic v) => (v as List).cast<RowData>();
String uid() => const Uuid().v4();
const currencies = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'KRW',
  'VND',
  'TWD',
  'AED',
  'CAD',
  'AUD',
  'NZD',
  'SGD',
  'CNY',
  'HKD',
  'CHF',
  'SAR',
  'QAR',
  'THB',
  'MYR',
  'PHP',
  'IDR',
  'PKR',
  'NPR',
  'LKR',
  'BDT',
  'SEK',
  'DKK',
  'NOK',
  'ZAR',
  'MXN',
  'BRL',
  'TRY',
  'PLN',
  'ILS',
  'EGP',
];
const categories = [
  'Food',
  'Housing',
  'Transport',
  'Shopping',
  'Health',
  'Travel',
  'Bills',
  'Entertainment',
  'Education',
  'Salary',
  'Investments',
  'Gifts',
  'Insurance',
  'Pets',
  'Other',
];
const methods = ['equal', 'exact', 'percent', 'shares', 'adjustment'];
String day(DateTime d) => d.toIso8601String().substring(0, 10);
String month(DateTime d) => day(d).substring(0, 7);
String nextDue(String last, String anchor) {
  final d = DateTime.parse(last);
  final end = DateTime(d.year, d.month + 2, 0).day;
  return day(
    DateTime(d.year, d.month + 1, DateTime.parse(anchor).day.clamp(1, end)),
  );
}

bool whole(String c) => const ['JPY', 'KRW', 'VND'].contains(c);
int minor(String text, String currency, {bool zero = false}) {
  final t = text.trim();
  if (!(whole(currency)
          ? RegExp(r'^\d{1,11}$')
          : RegExp(r'^\d{1,9}(\.\d{1,2})?$'))
      .hasMatch(t)) {
    throw FormatException('Enter a valid $currency amount.');
  }
  final parts = t.split('.');
  final n = whole(currency)
      ? int.parse(t)
      : int.parse(parts.first) * 100 +
            (parts.length == 2 ? int.parse(parts.last.padRight(2, '0')) : 0);
  if (!zero && n == 0) throw const FormatException('Amount must be positive.');
  return n;
}

String decimal(int value, String c) {
  final a = value.abs();
  final body = whole(c)
      ? '$a'
      : '${a ~/ 100}.${(a % 100).toString().padLeft(2, "0")}';
  return value < 0 ? '-$body' : body;
}

String money(int value, String c) => '$c ${decimal(value, c)}';
int sum(Iterable<RowData> items, [String key = 'amount']) =>
    items.fold<int>(0, (s, item) => s + (item[key] as int));
int total(Iterable<RowData> items, String kind) =>
    sum(items.where((e) => e['kind'] == kind));

// Match the API's integer allocation and UUID tie-break even for large products.
List<RowData> allocate(int amount, String method, List<RowData> input) {
  if (!methods.contains(method) ||
      amount <= 0 ||
      input.isEmpty ||
      input.length > 100 ||
      input.map((p) => p['uid']).toSet().length != input.length ||
      input.any(
        (e) => e['value'] is! int || e['value'] < 0 || e['value'] > 99999999999,
      )) {
    throw const FormatException('Choose valid participants and shares.');
  }
  final parts = [...input]
    ..sort((a, b) => (a['uid'] as String).compareTo(b['uid']));
  final weight = sum(parts, 'value');
  if (method == 'exact' && weight != amount) {
    throw const FormatException('Shares must equal the bill.');
  }
  if (method == 'percent' && weight != 10000) {
    throw const FormatException('Percentages must add up to 100.');
  }
  if (method == 'adjustment' && weight > amount) {
    throw const FormatException('Extras exceed the bill.');
  }
  final even = method == 'equal' || method == 'adjustment';
  final div = BigInt.from(even ? parts.length : weight);
  if (div == BigInt.zero) {
    throw const FormatException('Enter at least one positive share.');
  }
  final left = BigInt.from(method == 'adjustment' ? amount - weight : amount);
  final remainders = <String, BigInt>{};
  final out = <RowData>[];
  for (final p in parts) {
    final product = left * BigInt.from(even ? 1 : p['value']);
    remainders[p['uid']] = product % div;
    out.add({
      'uid': p['uid'],
      'amount':
          (product ~/ div).toInt() +
          (method == 'adjustment' ? p['value'] as int : 0),
    });
  }
  out.sort((a, b) {
    final d = remainders[b['uid']]!.compareTo(remainders[a['uid']]!);
    return d != 0 ? d : (a['uid'] as String).compareTo(b['uid']);
  });
  final diff = amount - sum(out);
  for (int i = 0; i < diff; i++) {
    out[i]['amount']++;
  }
  return out;
}

List<RowData> simplify(List<RowData> members) {
  final debt = members.where((m) => m['net'] < 0).map((m) => {...m}).toList()
    ..sort((a, b) => a['net'].compareTo(b['net']));
  final credit = members.where((m) => m['net'] > 0).map((m) => {...m}).toList()
    ..sort((a, b) => b['net'].compareTo(a['net']));
  final result = <RowData>[];
  for (final a in debt) {
    for (final b in credit) {
      final value = (-a['net'] as int).clamp(0, b['net']);
      if (value == 0) continue;
      result.add({'from': a['uid'], 'to': b['uid'], 'amount': value});
      a['net'] += value;
      b['net'] -= value;
    }
  }
  return result;
}

// Only addition and subtraction of currency amounts. No expression evaluation.
int calculate(String expression, String currency) {
  final text = expression.trim();
  if (!RegExp(r'^\d+(?:\.\d+)?(?:\s*[-+]\s*\d+(?:\.\d+)?)*$').hasMatch(text)) {
    throw const FormatException('Enter amounts separated by + or -.');
  }
  final parts = text.replaceAll(RegExp(r'\s+'), '');
  var result = 0;
  for (final m in RegExp(r'([+-]?)(\d+(?:\.\d+)?)').allMatches(parts)) {
    result += (m[1] == '-' ? -1 : 1) * minor(m[2]!, currency, zero: true);
  }
  if (result <= 0 || result > 99999999999) {
    throw const FormatException('Check the total amount.');
  }
  return result;
}
