import 'money.dart';

Uri paymentUri(Map<String, String> d) {
  final address = RegExp(r'^\d{8,10}$').hasMatch(d['pa']!)
      ? d['linked']!
      : d['pa']!;
  if (!RegExp(r'^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$')
      .hasMatch(address)) {
    throw const FormatException(
      'Enter the exact UPI ID including its @handle. For a number, add the linked UPI ID.',
    );
  }
  if (d['pn']!.trim().isEmpty ||
      RegExp(r'[\p{Cc}\p{Cf}]', unicode: true).hasMatch(d['pn']! + d['tn']!)) {
    throw const FormatException('Check the payee name and note.');
  }
  final query = {
    'pa': address,
    'pn': d['pn']!,
    'cu': 'INR',
    if (d['amount'] != '') 'am': decimal(minor(d['amount']!, 'INR'), 'INR'),
    if (d['tn'] != '') 'tn': d['tn']!,
  };
  final link =
      'upi://pay?${query.entries.map((e) => "${e.key}=${Uri.encodeComponent(e.value)}").join("&")}';
  return Uri.parse(link);
}
