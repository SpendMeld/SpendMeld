part of 'home.dart';

extension _Tools on _HomeState {
  List<Widget> tools() => [
    tile(
      Icons.manage_accounts_outlined,
      'Profile and settings',
      db.user['name'],
      openSettings,
    ),
    heading('Collect'),
    tile(
      Icons.qr_code,
      'Receive via UPI',
      'Generate a payment QR in INR',
      () => run(upi, refresh: false),
    ),
    tile(
      Icons.account_balance_outlined,
      'Bank transfer card',
      'Share account details as PNG or PDF',
      () => run(bankCard, refresh: false),
    ),
    heading('Personal finance'),
    tile(
      Icons.credit_card,
      'CC Manager',
      'Encrypted card locker · limits, bills and EMIs',
      () => run(cards, refresh: false),
    ),
    tile(
      Icons.auto_awesome_outlined,
      'Personal AI Finance Assistant',
      'Ask about your $c statement on this device',
      () => run(assistant, refresh: false),
    ),
    tile(
      Icons.flight_takeoff,
      'Travel Mode',
      'Trip budgets, conversion and shared bills',
      () => run(travel),
    ),
    heading('Accounts'),
    tile(
      Icons.add_card,
      'Add account',
      'Balances include all recorded dates',
      () => run(wallet),
    ),
    for (final w in wallets)
      tile(
        Icons.account_balance_wallet_outlined,
        w['name'],
        w['kind'],
        null,
        trailing: Text(cash(w['balance'])),
      ),
    if (wallets.length >= 2)
      tile(
        Icons.compare_arrows,
        'Transfer money',
        'Between accounts in this ledger',
        () => run(transfer),
      ),
    for (final t in transfers)
      tile(
        Icons.compare_arrows,
        '${t["sender"]} → ${t["receiver"]}',
        '${t["day"]} · ${cash(t["amount"])}',
        () => run(() => remove('/transfers/${t["id"]}', 'Remove transfer?')),
      ),
    heading('Spending limits'),
    tile(Icons.tune, 'Set monthly limit', month(focus), () => run(budget)),
    for (final b in budgets)
      tile(
        Icons.donut_large,
        '${b["category"]} · ${b["month"]}',
        '${cash(sum(entries.where((e) => e["category"] == b["category"] && e["kind"] == "expense" && e["day"].startsWith(b["month"]))))} of ${cash(b["amount"])}',
        null,
      ),
    heading('Templates and schedules'),
    if (templates.isEmpty && rules.isEmpty)
      const Text(
        'Tap a personal entry to save it as a template or create a monthly entry.',
      ),
    for (final t in templates)
      tile(
        Icons.copy,
        t['title'],
        cash(t['amount']),
        () => run(() => entry(template: t)),
        trailing: IconButton(
          tooltip: 'Remove template',
          icon: const Icon(Icons.clear),
          onPressed: () =>
              run(() => remove('/templates/${t["id"]}', 'Remove template?')),
        ),
      ),
    for (final r in rules)
      tile(
        Icons.event_repeat,
        r['title'],
        '${cash(r["amount"])} · Next ${r["due"]}',
        () => run(
          () => remove('/schedules/${r["source"]}', 'Stop monthly entries?'),
        ),
      ),
  ];
  Future<void> phone() async {
    final opts = await db.call('/options');
    final user = await db.call('/me');
    final linked = user['phone'] != null;
    if (!mounted) return;
    if (linked) {
      if (await ask(
            context,
            'Unlink ${user["phone"]}?',
            [],
            submit: 'Unlink',
          ) !=
          null) {
        await db.call('/account/phone', {}, 'DELETE');
      }
    } else {
      if (opts['phone'] == 'off') {
        throw const FormatException('Phone sign-in is disabled.');
      }
      if (await verifyPhone(
            context,
            db.api!,
            link: true,
            local: opts['phone'] == 'local',
          ) ==
          null) {
        return;
      }
    }
    if (mounted) message(context, 'Phone settings updated.');
  }

  Future<void> backup() async {
    final status = await db.call('/backups');
    if (!mounted) return;
    const days = [
      'Daily',
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];
    final d = await ask(
      context,
      'Database backups',
      [
        Field(
          'action',
          'Action',
          choices: const ['Enable', 'Disable', 'Back up now'],
          value: status['enabled'] ? 'Enable' : 'Disable',
        ),
        Field(
          'time',
          'Local time (HH:mm)',
          value: status['time'].substring(0, 5),
        ),
        Field('tz', 'Time zone', value: status['timezone']),
        Field(
          'day',
          'Frequency',
          value: days[(status['weekday'] ?? -1) + 1],
          choices: days,
        ),
      ],
      hint: [
        'Worker ${status["online"] ? "online" : "offline"} · ${status["enabled"] ? "enabled" : "disabled"}',
        'Last success ${status["lastSuccess"] ?? "none"}',
        for (final r in rows(status['history']).take(3))
          '${r["status"]} · ${r["started"]}',
      ].join('\n'),
    );
    if (d == null) return;
    if (d['action'] == 'Back up now') {
      await db.call('/backups/run', {});
    } else {
      await db.call('/backups', {
        'enabled': d['action'] == 'Enable',
        'time': d['time'],
        'timezone': d['tz'],
        'weekday': d['day'] == 'Daily' ? null : days.indexOf(d['day']!) - 1,
      }, 'PUT');
    }
    if (mounted) {
      message(
        context,
        d['action'] == 'Back up now'
            ? 'Queued. Check history for completion.'
            : 'Schedule saved.',
      );
    }
  }

  String get cardName =>
      'cards-${sha256.convert(utf8.encode("${db.api?.origin ?? 'offline'}:${db.me}"))}.bin';
  Future<void> erase() async {
    final d = await ask(
      context,
      db.online ? 'Delete account?' : 'Erase this vault?',
      [
        Field(
          'password',
          db.online ? 'Password or DELETE' : 'Ledger passphrase',
          secret: true,
          max: 128,
        ),
      ],
      hint: db.online
          ? 'Shared records may remain anonymized. For a social account, sign in again and type DELETE within five minutes.'
          : 'Group keys and pending changes cannot be restored from a backup. Erasing does not delete hosted history.',
      submit: 'Delete permanently',
    );
    if (d == null) return;
    final locker = await privateFile(cardName);
    if (db.online) {
      await db.call('/account', d, 'DELETE');
    } else {
      final f = db.vault!.file;
      await Vault.open(f, d['password']!);
      await f.delete();
      if (db.vault!.state.containsKey('sync')) {
        try {
          await GroupKey.erase(db.me);
        } catch (_) {
          /* The encrypted state has already been erased. */
        }
      }
    }
    try {
      if (await locker.exists()) await locker.delete();
      await SmsQueue.storage.delete(key: sms.key);
    } finally {
      if (mounted) widget.lock();
    }
  }

  Future<void> cards() async {
    final file = await privateFile(cardName);
    final existing = await file.exists();
    if (!mounted) return;
    final d = await ask(
      context,
      existing ? 'Unlock cards' : 'Create card locker',
      [
        pass,
        if (!existing)
          const Field('confirm', 'Repeat passphrase', secret: true, max: 128),
      ],
      hint: 'Use a separate passphrase of at least 12 characters. This locker stays on this device.',
    );
    if (d == null) return;
    if (!existing && d['confirm'] != d['password']) {
      throw const FormatException('Passphrases do not match.');
    }
    final locker = await Vault.open(
      file,
      d['password']!,
      format: 'cards-1',
      initial: existing ? null : {'cards': []},
    );
    if (!mounted ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return;
    }
    const privacy = MethodChannel('com.spendmeld.app/locker');
    if (Platform.isAndroid) await privacy.invokeMethod<void>('secure', true);
    try {
      if (!mounted ||
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
        return;
      }
      await showDialog<void>(
        context: context,
        builder: (_) => _Cards(locker, c),
      );
    } finally {
      if (Platform.isAndroid) await privacy.invokeMethod<void>('secure', false);
    }
  }

  Future<void> bankCard() async {
    final d = await ask(
      context,
      'Bank transfer card',
      [
        Field('holder', 'Account holder', value: db.user['name'], max: 60),
        const Field('bank', 'Bank name', max: 60),
        const Field('number', 'Account number', max: 30),
        const Field('confirm', 'Repeat account number', max: 30),
        const Field('ifsc', 'IFSC', max: 11),
        const Field(
          'type',
          'Account type',
          choices: ['Savings', 'Current', 'Other'],
          value: 'Savings',
        ),
      ],
      hint: 'India • Details stay on this device until shared. Never enter your PIN or CVV.',
      submit: 'Preview card',
    );
    if (d == null) return;
    final png = await transferPng(bankDetails(d));
    if (!mounted) return;
    final format = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Check account details'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Image.memory(png, width: 320),
              ),
              const SizedBox(height: 12),
              const Text(
                'Check the full account number and IFSC. Only share privately.',
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
          for (final f in ['PNG', 'PDF'])
            FilledButton(
              onPressed: () => Navigator.pop(ctx, f),
              child: Text('Share $f'),
            ),
        ],
      ),
    );
    if (format == null) return;
    final bytes = format == 'PNG' ? png : await transferPdf(png);
    if (mounted) {
      await shareBytes(
        context,
        bytes,
        'SpendMeld-bank.${format.toLowerCase()}',
        format == 'PNG' ? 'image/png' : 'application/pdf',
      );
    }
  }

  Future<void> upi() async {
    final d = await ask(
      context,
      'Receive via UPI',
      [
        const Field('pa', 'UPI ID or UPI number', max: 192),
        const Field(
          'linked',
          'Linked UPI ID for a number',
          optional: true,
          max: 192,
        ),
        Field('pn', 'Payee name', value: db.user['name'], max: 50),
        const Field('amount', 'Amount (INR)', numeric: true, optional: true),
        const Field('tn', 'Note', optional: true, max: 50),
      ],
      hint: 'Use a registered UPI address. Check the resolved payee in the payment app and verify receipt with your bank.',
    );
    if (d == null) return;
    final payment = paymentUri(d);
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (_) => PaymentDialog(payment),
    );
  }
}

class _Cards extends StatefulWidget {
  final Vault vault;
  final String currency;
  const _Cards(this.vault, this.currency);
  @override
  State<_Cards> createState() => _CardsState();
}

class _CardsState extends State<_Cards> with WidgetsBindingObserver {
  late final Timer timer;
  bool saving = false;
  int? visible;
  Timer? hideTimer;
  List<RowData> get cards => rows(widget.vault.state['cards']);
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    timer = Timer(const Duration(seconds: 60), lock);
  }

  void lock() {
    if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused) {
      lock();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    timer.cancel();
    hideTimer?.cancel();
    super.dispose();
  }

  Future<void> manage(int index) async {
    final RowData? plan = cards[index]['plan'];
    final String currency = plan?['currency'] ?? widget.currency;
    String value(String key) =>
        plan == null ? '' : decimal(plan[key], currency);
    final now = DateTime.now();
    final d = await ask(
      context,
      'Statement tracker',
      [
        Field('limit', 'Credit limit ($currency)', value: value('limit')),
        Field('balance', 'Outstanding ($currency)', value: value('balance')),
        Field(
          'statement',
          'Statement date',
          date: true,
          value: plan?['statement'] ?? day(now),
        ),
        Field(
          'due',
          'Payment due',
          date: true,
          value: plan?['due'] ?? day(now.add(const Duration(days: 20))),
        ),
        Field(
          'emi',
          'Monthly EMI ($currency)',
          optional: true,
          value: value('emi'),
        ),
        Field(
          'count',
          'EMIs remaining',
          optional: true,
          numeric: true,
          value: plan?['count']?.toString() ?? '',
        ),
      ],
      hint: 'Update manually after payments. Enter 0 for a cleared balance. No payments are sent.',
    );
    if (d == null || !mounted) return;
    try {
      final emi = minor(d['emi'] == '' ? '0' : d['emi']!, currency, zero: true);
      final count = int.tryParse(d['count'] == '' ? '0' : d['count']!) ?? -1;
      if (count < 0 || count > 600 || (count == 0) != (emi == 0)) {
        throw const FormatException(
          'Enter both EMI amount and remaining months, or set both to zero.',
        );
      }
      if (d['due']!.compareTo(d['statement']!) < 0) {
        throw const FormatException('Due date must follow the statement date.');
      }
      final next = [...cards];
      next[index] = {
        ...next[index],
        'plan': {
          'currency': currency,
          'limit': minor(d['limit']!, currency),
          'balance': minor(d['balance']!, currency, zero: true),
          'statement': d['statement'],
          'due': d['due'],
          'emi': emi,
          'count': count,
        },
      };
      setState(() => saving = true);
      await widget.vault.save({...widget.vault.state, 'cards': next});
    } catch (e) {
      if (mounted) message(context, problem(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> reveal(int index) async {
    hideTimer?.cancel();
    setState(() => visible = null);
    final input = await ask(context, 'Confirm locker passphrase', [
      pass,
    ], submit: 'Reveal for 15 seconds');
    if (input == null || !mounted) return;
    setState(() => saving = true);
    try {
      await Vault.open(
        widget.vault.file,
        input['password']!,
        format: 'cards-1',
      );
      if (!mounted || ModalRoute.of(context)?.isCurrent != true) return;
      setState(() => visible = index);
      hideTimer = Timer(const Duration(seconds: 15), () {
        if (mounted) setState(() => visible = null);
      });
    } catch (_) {
      if (mounted) message(context, 'Unable to unlock. Check your passphrase.');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> change([int? index, bool full = false]) async {
    hideTimer?.cancel();
    setState(() => visible = null);
    final d = await ask(
      context,
      index != null
          ? 'Remove card?'
          : full
          ? 'Save full card'
          : 'Add card reference',
      index == null
          ? [
              const Field('bank', 'Issuer name', max: 28),
              const Field(
                'network',
                'Network',
                value: 'Visa',
                choices: ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'],
              ),
              if (full) ...[
                const Field('holder', 'Cardholder name', max: 80),
                const Field(
                  'number',
                  'Card number',
                  secret: true,
                  numeric: true,
                  max: 23,
                ),
                const Field('expiry', 'Expiry (MM/YY)', max: 5),
                const Field('cvv', 'CVV', secret: true, numeric: true, max: 4),
              ] else
                const Field(
                  'digits',
                  'Last four digits',
                  numeric: true,
                  max: 4,
                ),
            ]
          : [],
      hint: full
          ? 'Your own card only. Saving a CVV with the number increases risk. Never enter a PIN.'
          : 'Only the last four digits are needed for a reference.',
    );
    if (d == null || !mounted) return;
    if (index == null && cards.length >= 60) {
      message(context, "You can keep up to 60 cards.");
      return;
    }
    final next = [...cards];
    if (index != null) {
      next.removeAt(index);
    } else {
      try {
        next.add(cardRecord(d, full: full));
      } on FormatException catch (e) {
        message(context, e.message);
        return;
      }
    }
    setState(() => saving = true);
    try {
      await widget.vault.save({'cards': next});
    } catch (e) {
      if (mounted) message(context, problem(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('CC Manager'),
    content: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Locks after one minute or when hidden.'),
          if (saving) const LinearProgressIndicator(),
          for (final (i, v) in cards.indexed)
            ListTile(
              title: Text(v['bank']),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${v["network"]} •••• ${v["digits"]}'),
                  if (v['plan'] != null)
                    Text(cardSummary(v['plan'], DateTime.now())),
                  TextButton(
                    onPressed: saving ? null : () => manage(i),
                    child: Text(
                      v['plan'] == null
                          ? 'Track statement'
                          : 'Update statement',
                    ),
                  ),
                  if (visible == i) ...[
                    Text(v['holder']),
                    Text(v['number']),
                    Text('Expires ${v["expiry"]} · CVV ${v["cvv"]}'),
                  ],
                  if (v['number'] != null)
                    TextButton(
                      onPressed: saving
                          ? null
                          : visible == i
                          ? () => setState(() => visible = null)
                          : () => reveal(i),
                      child: Text(
                        visible == i ? 'Hide details' : 'Show details',
                      ),
                    ),
                ],
              ),
              trailing: IconButton(
                icon: const Icon(Icons.delete_outline),
                onPressed: saving ? null : () => change(i),
              ),
            ),
        ],
      ),
    ),
    actions: [
      TextButton(onPressed: lock, child: const Text('Lock')),
      FilledButton(
        onPressed: saving ? null : () => change(),
        child: const Text('Last four only'),
      ),
      FilledButton(
        onPressed: saving ? null : () => change(null, true),
        child: const Text('Full card'),
      ),
    ],
  );
}
