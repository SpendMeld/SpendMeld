import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:spendmeld/data/upi.dart';
import 'package:spendmeld/widgets/payment_dialog.dart';

void main() {
  const data = {
    'pa': 'demo@testing',
    'pn': 'Maya Shah',
    'amount': '120.45',
    'tn': 'Tea & snacks',
    'linked': '',
  };
  test('UPI values round trip and reject malformed requests', () {
    final uri = paymentUri(data);
    expect(uri.host, 'pay');
    expect(uri.scheme, 'upi');
    expect(uri.queryParameters, {
      'pa': 'demo@testing',
      'pn': 'Maya Shah',
      'cu': 'INR',
      'am': '120.45',
      'tn': 'Tea & snacks',
    });
    for (final bad in [
      {'pa': 'bad'},
      {'pa': '1234567890'},
      {'amount': '0'},
      {'pa': 'x@y&pa=z'},
    ]) {
      expect(() => paymentUri({...data, ...bad}), throwsFormatException);
    }
  });
  for (final size in [
    const Size(320, 568),
    const Size(844, 390),
    const Size(1024, 1024),
  ]) {
    for (final brightness in Brightness.values) {
      testWidgets('Payment dialog $size $brightness', (tester) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(brightness: brightness),
            home: Scaffold(body: PaymentDialog(paymentUri(data))),
          ),
        );
        expect(tester.takeException(), isNull);
        expect(find.text('Maya Shah'), findsOneWidget);
        for (final label in [
          'Download QR',
          'Share QR',
          'Copy UPI ID',
          'Close',
        ]) {
          expect(find.text(label), findsOneWidget);
        }
      });
    }
  }
}
