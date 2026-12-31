import 'dart:async';
import 'dart:typed_data';

import '../data/group_key.dart';
import 'shared_groups.dart';

import 'dart:convert';
import 'dart:io' show Platform;

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart' show MethodChannel;
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/card_details.dart';
import '../data/finance.dart';
import '../data/ledger.dart';
import '../data/money.dart';
import '../data/sms.dart';
import '../data/reports.dart';
import '../data/upi.dart';
import '../data/vault.dart';
import '../widgets/forms.dart';
import '../widgets/payment_dialog.dart';
import '../widgets/bank_card.dart';
import 'welcome.dart';
part 'finance_tools.dart';
part 'groups.dart';
part 'tools.dart';
part 'settings.dart';
part 'sms_review.dart';
part 'entries.dart';

class Home extends StatefulWidget {
  final Ledger ledger;
  final VoidCallback lock;
  final ValueChanged<bool> theme;
  const Home(this.ledger, this.lock, this.theme, {super.key});
  @override
  State<Home> createState() => _HomeState();
}

const _tabs = ['Overview', 'Calendar', 'Split bills', 'Reports', 'More'];

class _HomeState extends State<Home> {
  Ledger get db => widget.ledger;
  String get c => db.currency;
  int tab = 0;
  bool busy = false, annual = false;
  String? error;
  DateTime focus = DateTime.now();
  String get period => annual ? '${focus.year}' : month(focus);
  String? selected;
  String search = '';
  RowData? statement;
  List<RowData> groups = [],
      wallets = [],
      templates = [],
      rules = [],
      inbox = [];
  List<RowData> get entries => rows(statement!['entries']);
  List<RowData> get budgets => rows(statement!['budgets']);
  List<RowData> get transfers => rows(statement!['transfers']);
  String cash(int n) => money(n, c);
  @override
  void initState() {
    super.initState();
    lifecycle = AppLifecycleListener(onResume: checkSms);
    reload().then((_) => checkSms());
  }

  late final AppLifecycleListener lifecycle;
  late final sms = SmsQueue('${db.api?.origin ?? "offline"}|${db.me}');
  bool reviewing = false;

  @override
  void dispose() {
    lifecycle.dispose();
    super.dispose();
  }

  Future<void> checkSms({bool settings = false}) async {
    if (!mounted ||
        reviewing ||
        busy ||
        ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    if (c != 'INR') {
      if (settings) {
        message(context, 'Switch to the INR ledger to review bank SMS.');
      }
      return;
    }
    reviewing = true;
    try {
      await sms.load();
      String? warning;
      if (!settings && sms.enabled && Platform.isAndroid && mounted) {
        try {
          await sms.scan();
        } catch (_) {
          warning =
              'Scan unavailable. Check SMS permission or paste a message.';
        }
      }
      if (!mounted ||
          c != 'INR' ||
          busy ||
          ModalRoute.of(context)?.isCurrent != true) {
        return;
      }
      setState(() {});
      if (!settings && sms.drafts.isEmpty) {
        if (warning != null) message(context, warning);
        return;
      }
      await Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => SmsReview(sms, db, account, warning),
        ),
      );
      if (mounted) await reload();
    } catch (_) {
      if (mounted && settings) {
        message(
          context,
          'Secure SMS storage unavailable. Unlock your device and retry.',
        );
      }
    } finally {
      reviewing = false;
    }
  }

  Future<void> reload() async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      // Local reads are serialized because the first may post a due recurrence.
      final paths = [
        '/statement?period=$period',
        '/groups',
        '/wallets',
        '/templates',
        '/schedules',
        if (db.online) '/groups/inbox',
      ];
      final data = db.online
          ? await Future.wait(paths.map((path) => db.call(path)))
          : [for (final path in paths) await db.call(path)];
      if (!mounted) return;
      statement = data[0];
      groups = rows(data[1]);
      wallets = rows(data[2]);
      templates = rows(data[3]);
      rules = rows(data[4]);
      inbox = db.online ? rows(data[5]) : [];
    } catch (e) {
      error = problem(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> run(Future<void> Function() fn, {bool refresh = true}) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await fn();
    } catch (e) {
      if (mounted) message(context, problem(e));
    } finally {
      if (mounted) {
        setState(() => busy = false);
        if (refresh) await reload();
      }
    }
  }

  void update(VoidCallback fn) {
    if (busy) return;
    setState(() {
      fn();
      selected = null;
      statement = null;
      search = '';
    });
    reload();
  }

  int previousTab = 0;
  void openSettings() => setState(() {
    previousTab = tab;
    tab = 5;
  });
  void closeSettings() => setState(() => tab = previousTab);

  void move(int delta) {
    final next = annual
        ? DateTime(focus.year + delta)
        : DateTime(focus.year, focus.month + delta);
    if (next.year >= 1900 && next.year <= 2200) update(() => focus = next);
  }

  Future<void> chooseCurrency() async {
    final d = await ask(context, 'Choose ledger', [
      Field('currency', 'Currency', value: c, choices: currencies),
    ], hint: 'Separate ledgers. Recorded amounts are never converted.');
    if (mounted && d != null) update(() => db.currency = d['currency']!);
  }

  Widget navigation() => Row(
    children: [
      IconButton(
        tooltip: 'Previous',
        onPressed: () => move(-1),
        icon: const Icon(Icons.chevron_left),
      ),
      Expanded(
        child: Text(
          annual
              ? period
              : MaterialLocalizations.of(context).formatMonthYear(focus),
          textAlign: TextAlign.center,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
      ),
      IconButton(
        tooltip: 'Next',
        onPressed: () => move(1),
        icon: const Icon(Icons.chevron_right),
      ),
      TextButton(
        onPressed: () => update(() => annual = !annual),
        child: Text(annual ? 'Monthly' : 'Yearly'),
      ),
    ],
  );
  Widget summary() {
    final income = total(entries, 'income'), spent = total(entries, 'expense');
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xff362d91), indigo],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(24),
      ),
      child: DefaultTextStyle(
        style: const TextStyle(color: Colors.white),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'NET SAVINGS   /   $period',
              style: const TextStyle(
                color: mint,
                fontSize: 12,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              cash(income - spent),
              style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(child: Text('Income\n${cash(income)}')),
                Expanded(child: Text('Spent\n${cash(spent)}')),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget item(RowData e) => tile(
    e['kind'] == 'income' ? Icons.south_west : Icons.north_east,
    e['title'],
    '${e["day"]} · ${e["circle"] ?? e["category"]}',
    () => run(() => inspect(e)),
    trailing: Text(
      '${e["kind"] == "income" ? "+" : "−"}${decimal(e["amount"], c)}',
      style: const TextStyle(fontWeight: FontWeight.w700),
    ),
  );
  List<Widget> overview() {
    final expense = total(entries, 'expense');
    final totals = {for (final name in categories) name: 0};
    for (final e in entries.where((e) => e['kind'] == 'expense')) {
      totals[e['category']] = totals[e['category']]! + (e['amount'] as int);
    }
    final filtered = entries
        .where(
          (e) =>
              [
                'title',
                'tags',
                'note',
                'subcategory',
                'category',
                'circle',
                'account',
                'kind',
              ].any(
                (k) => '${e[k] ?? ""}'.toLowerCase().contains(
                  search.toLowerCase(),
                ),
              ),
        )
        .toList();
    return [
      summary(),
      if (c == 'INR' && sms.drafts.isNotEmpty)
        tile(
          Icons.inbox_outlined,
          'Pending approvals',
          '${sms.drafts.length} bank alerts to review',
          () => checkSms(settings: true),
        ),
      if (expense > 0) heading('Spending by category'),
      for (final t in totals.entries.where((e) => e.value > 0))
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(child: Text(t.key)),
                  Text(cash(t.value)),
                ],
              ),
              const SizedBox(height: 5),
              TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: t.value / expense),
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 350),
                builder: (_, v, _) => LinearProgressIndicator(
                  value: v,
                  borderRadius: BorderRadius.circular(6),
                  minHeight: 7,
                ),
              ),
            ],
          ),
        ),
      heading('Transactions'),
      TextFormField(
        key: ValueKey('$period$c'),
        initialValue: search,
        onChanged: (v) => setState(() => search = v),
        decoration: const InputDecoration(
          prefixIcon: Icon(Icons.search),
          hintText: 'Search descriptions, tags or accounts',
        ),
      ),
      if (filtered.isEmpty)
        const Padding(
          padding: EdgeInsets.all(24),
          child: Text('No matching transactions.'),
        ),
      ...filtered.take(50).map(item),
      if (filtered.length > 50)
        TextButton(
          onPressed: () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => Scaffold(
                appBar: AppBar(title: const Text('All transactions')),
                body: ListView.builder(
                  itemCount: filtered.length,
                  itemBuilder: (_, i) {
                    final e = filtered[i];
                    return ListTile(
                      title: Text(e['title']),
                      subtitle: Text(e['day']),
                      trailing: Text(cash(e['amount'])),
                    );
                  },
                ),
              ),
            ),
          ),
          child: Text('See all ${filtered.length} entries'),
        ),
    ];
  }

  List<Widget> calendar() {
    final days = DateTime(focus.year, focus.month + 1, 0).day;
    final n = annual ? 12 : days;
    final offset = annual ? 0 : DateTime(focus.year, focus.month).weekday - 1;
    final buckets = <String, List<RowData>>{};
    for (final e in entries) {
      final label = e['day'].substring(0, annual ? 7 : 10);
      (buckets[label] ??= []).add(e);
    }
    final chosen = buckets[selected] ?? [];
    return [
      if (!annual)
        Row(
          children: [
            for (final name in ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
              Expanded(child: Center(child: Text(name))),
          ],
        ),
      GridView.count(
        physics: const NeverScrollableScrollPhysics(),
        shrinkWrap: true,
        crossAxisCount: annual ? 3 : 7,
        mainAxisSpacing: 4,
        crossAxisSpacing: 4,
        childAspectRatio: annual ? 1.18 : 0.82,
        children: [
          for (int i = 0; i < offset; i++) const SizedBox(),
          for (int i = 1; i <= n; i++)
            Builder(
              builder: (context) {
                final label = '$period-${i.toString().padLeft(2, "0")}';
                final data = buckets[label] ?? [];
                final net = total(data, 'income') - total(data, 'expense');
                return Material(
                  color: selected == label
                      ? Theme.of(context).colorScheme.primaryContainer
                      : Theme.of(context).colorScheme.surfaceContainerLowest,
                  borderRadius: BorderRadius.circular(12),
                  child: InkWell(
                    onTap: () {
                      if (annual) {
                        update(() {
                          focus = DateTime(focus.year, i);
                          annual = false;
                        });
                      } else {
                        setState(() => selected = label);
                      }
                    },
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          annual
                              ? const [
                                  'Jan',
                                  'Feb',
                                  'Mar',
                                  'Apr',
                                  'May',
                                  'Jun',
                                  'Jul',
                                  'Aug',
                                  'Sep',
                                  'Oct',
                                  'Nov',
                                  'Dec',
                                ][i - 1]
                              : '$i',
                        ),
                        if (data.isNotEmpty)
                          annual
                              ? FittedBox(child: Text(cash(net)))
                              : Icon(
                                  Icons.circle,
                                  size: 8,
                                  color: net < 0
                                      ? Colors.deepOrange
                                      : Colors.teal,
                                ),
                      ],
                    ),
                  ),
                );
              },
            ),
        ],
      ),
      if (!annual) ...[
        heading(selected ?? 'Choose a day'),
        if (selected != null)
          Text(
            'In ${cash(total(chosen, "income"))}  •  Out ${cash(total(chosen, "expense"))}',
          ),
        ...chosen.map(item),
      ],
    ];
  }

  List<Widget> reports() => [
    summary(),
    heading('Download a statement'),
    const Text(
      'Reports contain private financial information. Save or share them carefully.',
    ),
    for (final format in ['PDF', 'XLSX', 'CSV'])
      tile(
        Icons.ios_share,
        'Share $format',
        '$period · $c',
        () => run(() async {
          final file = await report(
            format,
            statement!,
            period,
            c,
            db.user['name'],
          );
          if (mounted) {
            await shareBytes(
              context,
              file,
              'SpendMeld-$period-$c.${format.toLowerCase()}',
              reportMime[format]!,
            );
          }
        }, refresh: false),
      ),
  ];
  @override
  Widget build(BuildContext context) {
    final body = tab == 5
        ? settings()
        : error != null
        ? <Widget>[
            Text(error!),
            FilledButton(onPressed: reload, child: const Text('Retry')),
          ]
        : statement == null
        ? <Widget>[]
        : switch (tab) {
            0 => overview(),
            1 => calendar(),
            2 => groupList(),
            3 => reports(),
            _ => tools(),
          };
    return PopScope(
      canPop: tab != 5,
      onPopInvokedWithResult: (popped, result) {
        if (!popped && tab == 5 && !busy) closeSettings();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: tab == 5
              ? BackButton(onPressed: busy ? null : closeSettings)
              : null,
          title: Text(
            tab == 5 ? 'Settings' : 'SpendMeld',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              letterSpacing: -1,
            ),
          ),
          actions: [
            if (tab != 5)
              TextButton(
                onPressed: busy ? null : chooseCurrency,
                child: Text(c),
              ),
            if (tab != 5)
              IconButton(
                tooltip: 'Profile and settings',
                onPressed: busy ? null : openSettings,
                icon: const Icon(Icons.account_circle_outlined),
              ),
            IconButton(
              tooltip: 'Lock',
              onPressed: widget.lock,
              icon: const Icon(Icons.lock_outline),
            ),
          ],
        ),
        body: SafeArea(
          child: Column(
            children: [
              if (busy) const LinearProgressIndicator(),
              Expanded(
                child: AbsorbPointer(
                  absorbing: busy,
                  child: RefreshIndicator(
                    onRefresh: reload,
                    child: ListView(
                      key: ValueKey(tab),
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.fromLTRB(16, 6, 16, 104),
                      children: [
                        if ([0, 1, 3].contains(tab)) navigation(),
                        ...body,
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        floatingActionButton: tab < 2 && statement != null
            ? FloatingActionButton.extended(
                onPressed: busy ? null : () => run(() => entry()),
                icon: const Icon(Icons.add),
                label: const Text('Add entry'),
              )
            : null,
        bottomNavigationBar: NavigationBar(
          selectedIndex: tab == 5 ? 4 : tab,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          onDestinationSelected: (i) {
            if (!busy) {
              setState(() {
                tab = i;
                search = '';
              });
            }
          },
          destinations: [
            for (final (i, icon) in [
              Icons.home_outlined,
              Icons.calendar_month,
              Icons.group_outlined,
              Icons.insert_chart_outlined,
              Icons.grid_view,
            ].indexed)
              NavigationDestination(icon: Icon(icon), label: _tabs[i]),
          ],
        ),
      ),
    );
  }
}
