part of 'home.dart';

extension _Tools on _HomeState {
  List<Widget> tools() => [
    heading(db.user['name']),
    SelectableText('${db.api?.origin ?? "Encrypted offline ledger"}\n${db.me}'),
    SwitchListTile(
      title: const Text('Dark theme'),
      value: Theme.of(context).brightness == Brightness.dark,
      onChanged: widget.theme,
    ),
    tile(
      Icons.qr_code,
      'Receive via UPI',
      'Generate a payment QR in INR',
      () => run(upi, refresh: false),
    ),
    tile(
      Icons.credit_card,
      'Card locker',
      'Separate passphrase · last four digits only',
      () => run(cards, refresh: false),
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
    heading('Privacy and data'),
    if (!db.online)
      tile(
        Icons.enhanced_encryption_outlined,
        'Export encrypted ledger',
        'All currencies · excludes card locker',
        () => run(() async {
          final bytes = await db.vault!.file.readAsBytes();
          if (mounted) {
            await shareBytes(
              context,
              bytes,
              'SpendMeld-${day(DateTime.now())}.outlay',
              'application/octet-stream',
            );
          }
        }, refresh: false),
      )
    else ...[
      if (db.user['canManageBackups'] == true)
        tile(
          Icons.backup,
          'Database backups',
          'Worker status, schedule and manual run',
          () => run(backup, refresh: false),
        ),
      tile(
        Icons.phone_android,
        'Manage phone',
        'Link or remove a verified number',
        () => run(phone),
      ),
      tile(
        Icons.logout,
        'Sign out of this device',
        'Revoke the current session',
        () => run(() async {
          await db.call('/logout', {});
          if (mounted) widget.lock();
        }, refresh: false),
      ),
      tile(
        Icons.privacy_tip_outlined,
        'Server privacy information',
        db.api!.origin.host,
        () => run(() async {
          await launchUrl(
            db.api!.origin.resolve('/privacy'),
            mode: LaunchMode.externalApplication,
          );
        }, refresh: false),
      ),
      tile(
        Icons.logout,
        'Sign out everywhere',
        'Revoke all active sessions',
        () => run(() async {
          if (await ask(
                context,
                'Revoke all sessions?',
                [],
                submit: 'Sign out',
              ) !=
              null) {
            await db.call('/logout', {'all': true});
            if (mounted) widget.lock();
          }
        }, refresh: false),
      ),
    ],
    tile(
      Icons.delete_outline,
      db.online ? 'Delete account' : 'Erase offline data',
      'Permanent · includes this local card locker',
      () => run(erase, refresh: false),
    ),
    TextButton(
      onPressed: () => showLicensePage(
        context: context,
        applicationName: 'SpendMeld',
        applicationVersion: '0.5.0',
      ),
      child: const Text('Open-source licenses'),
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
          : 'Export your encrypted backup first. This cannot be undone.',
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
    }
    try {
      if (await locker.exists()) await locker.delete();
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
    if (!mounted) return;
    await showDialog<void>(context: context, builder: (_) => _Cards(locker));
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
    final address = RegExp(r'^\d{8,10}$').hasMatch(d['pa']!)
        ? d['linked']!
        : d['pa']!;
    if (!RegExp(
      r'^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$',
    ).hasMatch(address)) {
      throw const FormatException(
        'Enter the exact UPI ID including its @handle. For a number, add the linked UPI ID.',
      );
    }
    if (RegExp(
      r'[\p{Cc}\p{Cf}]',
      unicode: true,
    ).hasMatch(d['pn']! + d['tn']!)) {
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
    final key = GlobalKey();
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Scan to pay'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              RepaintBoundary(
                key: key,
                child: ColoredBox(
                  color: Colors.white,
                  child: QrImageView(
                    data: link,
                    backgroundColor: Colors.white,
                    padding: const EdgeInsets.all(18),
                    size: 224,
                  ),
                ),
              ),
              SelectableText(
                '${query["pn"]}\n$address\nINR ${query["am"] ?? "open amount"}',
                textAlign: TextAlign.center,
              ),
              const Text('A QR request does not confirm payment.'),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Clipboard.setData(ClipboardData(text: link)),
            child: const Text('Copy link'),
          ),
          TextButton(
            onPressed: () async {
              try {
                final box =
                    key.currentContext!.findRenderObject()
                        as RenderRepaintBoundary;
                final image = await box.toImage(pixelRatio: 4);
                final bytes = await image.toByteData(
                  format: ui.ImageByteFormat.png,
                );
                image.dispose();
                if (ctx.mounted) {
                  await shareBytes(
                    ctx,
                    bytes!.buffer.asUint8List(),
                    'SpendMeld-UPI.png',
                    'image/png',
                  );
                }
              } catch (_) {
                if (ctx.mounted) message(ctx, 'Cannot share the QR image.');
              }
            },
            child: const Text('Share QR'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }
}

class _Cards extends StatefulWidget {
  final Vault vault;
  const _Cards(this.vault);
  @override
  State<_Cards> createState() => _CardsState();
}

class _CardsState extends State<_Cards> with WidgetsBindingObserver {
  late final Timer timer;
  bool saving = false;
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
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused) {
      lock();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    timer.cancel();
    super.dispose();
  }

  Future<void> change([int? index]) async {
    final d = await ask(
      context,
      index == null ? 'Add card reference' : 'Remove card?',
      index == null
          ? [
              const Field('bank', 'Issuer name', max: 28),
              const Field(
                'network',
                'Network',
                value: 'Visa',
                choices: ['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'],
              ),
              const Field('digits', 'Last four digits', numeric: true, max: 4),
            ]
          : [],
      hint: 'Never enter a full card number, PIN or CVV.',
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
      if (!RegExp(r'^\d{4}$').hasMatch(d['digits']!) ||
          RegExp(r'\d').hasMatch(d['bank']!)) {
        message(
          context,
          'Use an issuer name without numbers and exactly four digits.',
        );
        return;
      }
      next.add(d);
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
    title: const Text('Card locker'),
    content: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Locks after one minute or when hidden.'),
          if (saving) const LinearProgressIndicator(),
          for (final (i, v) in cards.indexed)
            ListTile(
              title: Text(v['bank']),
              subtitle: Text('${v["network"]} •••• ${v["digits"]}'),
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
        child: const Text('Add card'),
      ),
    ],
  );
}
