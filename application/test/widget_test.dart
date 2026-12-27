import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/ledger.dart';
import 'package:spendmeld/data/api.dart';
import 'package:spendmeld/data/money.dart';
import 'package:spendmeld/main.dart';
import 'package:spendmeld/screens/home.dart';

class MemoryLedger extends Fake implements Ledger {
  final state = newVault('Local tester');
  @override
  bool get online => false;
  @override
  Api? get api => null;
  @override
  String currency = 'INR';
  @override
  RowData get user => state['user'];
  @override
  String get me => user['id'];
  @override
  Future<dynamic> call(String path, [RowData? data, String? method]) async =>
      data == null
      ? readBook(state, path)
      : writeBook(state, path, data, method ?? 'POST');
}

void main() {
  testWidgets('More opens finance tools and saves a trip group', (
    tester,
  ) async {
    final ledger = MemoryLedger();
    await tester.pumpWidget(MaterialApp(home: Home(ledger, () {}, (_) {})));
    await tester.pumpAndSettle();
    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    expect(find.text('CC Manager'), findsOneWidget);
    Future<void> tap(String label) async {
      final target = find.text(label).last;
      await tester.ensureVisible(target);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.tap(target);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
    }

    await tap('Personal AI Finance Assistant');
    await tester.enterText(find.byType(TextFormField), 'Food spending');
    await tap('Ask');
    expect(find.textContaining('Spent INR 0.00'), findsOneWidget);
    await tap('Cancel');
    await tap('Travel Mode');
    await tap('New trip');
    await tester.enterText(find.byType(TextFormField).first, 'Goa');
    await tester.enterText(find.byType(TextFormField).last, '500');
    await tap('Save');
    expect(ledger.state['groups'].single['name'], 'Trip · Goa · 500.00 INR');
  });

  testWidgets('opens offline with a separate connection switch', (
    tester,
  ) async {
    await tester.pumpWidget(const SpendMeld());
    await tester.pumpAndSettle();
    expect(find.text('Continue offline'), findsOneWidget);
    await tester.tap(find.text('Use remote database'));
    await tester.pumpAndSettle();
    expect(find.text('Connect'), findsOneWidget);
  });
  testWidgets('small phone navigates the ledger and adds an expense', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(375, 812);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final ledger = MemoryLedger();
    await tester.pumpWidget(MaterialApp(home: Home(ledger, () {}, (_) {})));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Description'),
      'Lunch',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Amount (INR)'),
      '95',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(ledger.state['entries'], hasLength(1));
    expect(find.text('INR -95.00'), findsOneWidget);
    for (final (icon, title) in [
      (Icons.calendar_month, 'Choose a day'),
      (Icons.group_outlined, 'New group'),
      (Icons.insert_chart_outlined, 'Download a statement'),
      (Icons.grid_view, 'Receive via UPI'),
    ]) {
      await tester.tap(find.byIcon(icon).last);
      await tester.pumpAndSettle();
      expect(find.text(title), findsOneWidget);
    }
    await tester.tap(find.byTooltip('Profile and settings'));
    await tester.pumpAndSettle();
    expect(find.text('Settings'), findsOneWidget);
    expect(find.text('Edit display name'), findsOneWidget);
    expect(find.text('Profile and preferences'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Change card password'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('Change vault passphrase'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Receive via UPI'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.home_outlined).last);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Profile and settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Add entry'), findsOneWidget);
  });
}
