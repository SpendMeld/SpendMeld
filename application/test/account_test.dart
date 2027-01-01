import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:spendmeld/screens/account.dart';

void main() {
  for (final mode in AccountMode.values) {
    testWidgets('compact account form: ${mode.name}', (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      Map<String, String>? sent;
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(
            brightness: mode == AccountMode.login
                ? Brightness.dark
                : Brightness.light,
          ),
          home: AccountPage<bool>(
            mode: mode,
            name: mode == AccountMode.profile ? 'Maya' : null,
            submit: (data) async {
              sent = data;
              throw const FormatException('Retry here');
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> submit() async {
        final button = find.text(mode.action).last;
        await tester.ensureVisible(button);
        await tester.pumpAndSettle();
        await tester.tap(button);
        await tester.pumpAndSettle();
      }

      Future<void> fill(String key, String value) async {
        final input = find.byKey(ValueKey(key));
        if (input.evaluate().isEmpty) return;
        await tester.ensureVisible(input);
        await tester.enterText(input, value);
      }

      if (mode != AccountMode.profile) {
        await submit();
        expect(sent, isNull);
      }
      await fill('name', '  Mira  ');
      await fill('email', 'mira@example.org');
      await fill('password', 'long test secret');
      if (mode == AccountMode.register || mode == AccountMode.createVault) {
        await fill('repeat', 'different value');
        await submit();
        expect(find.text('The two entries must match.'), findsOneWidget);
        expect(sent, isNull);
        await fill('repeat', 'long test secret');
      }
      await submit();
      expect(sent, isNotNull);
      expect(sent!.containsKey('repeat'), isFalse);
      if (mode == AccountMode.profile) expect(sent, {'name': 'Mira'});
      expect(find.text('Retry here'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
