/// Normalize the personal locker form. Never include field values in errors.
Map<String, String> cardRecord(Map<String, String> form, {required bool full}) {
  final number = (form['number'] ?? '').replaceAll(RegExp('[ -]'), '');
  if (full) {
    if (!RegExp(r'^\d{12,19}$').hasMatch(number) ||
        RegExp(r'^(.)\1+$').hasMatch(number)) {
      throw const FormatException('Check the card number.');
    }
    var total = 0;
    for (var i = 0; i < number.length; i++) {
      var n = int.parse(number[number.length - 1 - i]);
      if (i.isOdd) n *= 2;
      total += n > 9 ? n - 9 : n;
    }
    if (total % 10 != 0) throw const FormatException('Check the card number.');
    if ((form['holder'] ?? '').trim().isEmpty ||
        !RegExp(r'^(0[1-9]|1[0-2])/\d{2}$').hasMatch(form['expiry'] ?? '') ||
        !RegExp(r'^\d{3,4}$').hasMatch(form['cvv'] ?? '')) {
      throw const FormatException(
        'Check the cardholder, MM/YY expiry and 3 or 4 digit CVV.',
      );
    }
  }
  final digits = full
      ? number.substring(number.length - 4)
      : form['digits'] ?? '';
  if (!RegExp(r'^\d{4}$').hasMatch(digits) ||
      RegExp(r'\d').hasMatch(form['bank']!)) {
    throw const FormatException('Check the issuer name and last four digits.');
  }
  return {
    'bank': form['bank']!,
    'network': form['network']!,
    'digits': digits,
    if (full) ...{
      'number': number,
      'holder': form['holder']!,
      'expiry': form['expiry']!,
      'cvv': form['cvv']!,
    },
  };
}
