import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'data/ledger.dart';
import 'screens/welcome.dart';
import 'screens/home.dart';
import 'widgets/forms.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    for (final file in ['GPL-3.0', 'Original-MIT', 'Noto-LICENSE']) {
      yield LicenseEntryWithLineBreaks([
        file == 'Noto-LICENSE' ? 'Noto' : 'SpendMeld',
      ], await rootBundle.loadString('assets/$file.txt'));
    }
  });
  runApp(const SpendMeld());
}

class SpendMeld extends StatefulWidget {
  const SpendMeld({super.key});
  @override
  State<SpendMeld> createState() => _SpendMeldState();
}

class _SpendMeldState extends State<SpendMeld> with WidgetsBindingObserver {
  Ledger? session;
  Timer? idle;
  DateTime? paused;
  var generation = 0;
  bool? dark;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  void reset() {
    idle?.cancel();
    if (session != null) idle = Timer(const Duration(minutes: 5), lock);
  }

  void lock() {
    if (!mounted || session == null) return;
    session?.api?.close();
    setState(() {
      session = null;
      generation++;
    });
    reset();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) paused = DateTime.now();
    if (state == AppLifecycleState.resumed && paused != null) {
      if (DateTime.now().difference(paused!).inSeconds >= 60) lock();
      paused = null;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    idle?.cancel();
    session?.api?.close();
    super.dispose();
  }

  ThemeData theme(Brightness brightness) {
    final colors = ColorScheme.fromSeed(
      seedColor: indigo,
      brightness: brightness,
    );
    return ThemeData(
      colorScheme: colors,
      useMaterial3: true,
      scaffoldBackgroundColor: brightness == Brightness.light
          ? const Color(0xfff6f6fc)
          : colors.surface,
      cardTheme: CardThemeData(
        margin: const EdgeInsets.symmetric(vertical: 4),
        color: colors.surfaceContainerLowest,
        elevation: 0,
      ),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(
          borderRadius: BorderRadius.all(Radius.circular(14)),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(minimumSize: const Size(72, 48)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => reset(),
    child: MaterialApp(
      key: ValueKey(generation),
      title: 'SpendMeld',
      debugShowCheckedModeBanner: false,
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      themeMode: dark == null
          ? ThemeMode.system
          : dark!
          ? ThemeMode.dark
          : ThemeMode.light,
      home: session == null
          ? Welcome(
              enter: (s) {
                setState(() {
                  session = s;
                  generation++;
                });
                s.api?.expired = lock;
                reset();
              },
            )
          : Home(session!, lock, (v) => setState(() => dark = v)),
    ),
  );
}
