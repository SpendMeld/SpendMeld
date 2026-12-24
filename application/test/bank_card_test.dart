import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/widgets/bank_card.dart';

void main() {
  const example = {
    'number': '00123456789',
    'confirm': '00123456789',
    'ifsc': 'test0001234',
    'holder': 'Test User',
    'bank': 'Test Bank',
    'type': 'Savings',
  };
  test('Preserves leading zeros and catches inconsistent bank details', () {
    final rows = bankDetails(example);
    expect(rows['Account number'], '00123456789');
    expect(rows['IFSC'], 'TEST0001234');
    expect(
      () => bankDetails({...example, 'confirm': '123456789'}),
      throwsFormatException,
    );
    expect(
      () => bankDetails({...example, 'ifsc': 'TESTX001234'}),
      throwsFormatException,
    );
  });
  testWidgets('Produces both bank card formats', (tester) async {
    await tester.runAsync(() async {
      final png = await transferPng(bankDetails(example));
      expect(png.take(4), [137, 80, 78, 71]);
      final pdf = await transferPdf(png);
      expect(String.fromCharCodes(pdf.take(4)), '%PDF');
    });
  });
}
