part of 'home.dart';

class SmsReview extends StatefulWidget {
  final SmsQueue queue;
  final Ledger db;
  final Field Function(String, String, {bool optional, String? value}) account;
  final String? warning;
  const SmsReview(this.queue, this.db, this.account, this.warning, {super.key});
  @override
  State<SmsReview> createState() => _SmsReviewState();
}

class _SmsReviewState extends State<SmsReview> {
  SmsQueue get queue => widget.queue;
  bool working = false;
  late String? notice = widget.warning;

  Future<void> perform(Future<void> Function() action) async {
    if (working) return;
    setState(() {
      working = true;
      notice = null;
    });
    try {
      await action();
    } on FormatException catch (e) {
      notice = e.message;
    } catch (_) {
      notice = 'Could not finish. Check permissions and your ledger before retrying.';
    } finally {
      if (mounted) setState(() => working = false);
    }
  }

  Future<void> toggle() async {
    if (queue.enabled) {
      queue.since = null;
      await queue.save();
      return;
    }
    final choice = await ask(
      context,
      'Allow SMS import?',
      [
        const Field(
          'history',
          'Import alerts',
          choices: ['From now', 'Last 7 days', 'Last 30 days'],
          value: 'From now',
        ),
      ],
      hint: 'Android grants access to your whole SMS inbox. SpendMeld checks for INR transactions on this phone when you unlock or return. Only drafts and duplicate checks are kept locally. Approved entries go to your current ledger. You can paste instead.',
      submit: 'Continue',
    );
    if (choice == null || !mounted) return;
    if (await SmsQueue.channel.invokeMethod<bool>('authorize') != true) {
      notice =
          'SMS access denied. Paste an alert or allow SMS in Android settings.';
      return;
    }
    if (!mounted) return;
    final days = switch (choice['history']) {
      'Last 7 days' => 7,
      'Last 30 days' => 30,
      _ => 0,
    };
    queue.since = DateTime.now()
        .subtract(Duration(days: days))
        .millisecondsSinceEpoch;
    await queue.save();
    if (days > 0 && mounted) await queue.scan();
  }

  Future<void> paste() async {
    final data = await ask(
      context,
      'Paste a bank alert',
      [const Field('body', 'Transaction SMS', max: 800, secret: true)],
      hint: 'Only paste a completed INR transaction. Never paste a password or OTP. Check the date before approving.',
      submit: 'Create draft',
    );
    if (data == null || !mounted) return;
    if (!queue.add(data['body']!, DateTime.now())) {
      notice = 'Already reviewed or no clear INR payment found.';
      return;
    }
    await queue.save();
  }

  Future<void> edit(RowData d) async {
    final data = await ask(context, 'Edit draft', [
      Field('title', 'Description', value: d['title']),
      Field(
        'amount',
        'Amount (INR)',
        value: decimal(d['amount'], 'INR'),
        numeric: true,
      ),
      Field('day', 'Date', value: d['day'], date: true),
      Field(
        'kind',
        'Type',
        choices: const ['expense', 'income'],
        value: d['kind'],
      ),
      Field('category', 'Category', choices: categories, value: d['category']),
      widget.account('wallet', 'Account', optional: true, value: d['wallet']),
    ], submit: 'Update draft');
    if (data == null || !mounted) return;
    final amount = minor(data['amount']!, 'INR');
    d.addAll({...data, 'amount': amount});
    await queue.save();
  }

  Future<void> approve(RowData d) async {
    if (widget.db.currency != 'INR') return;
    final entry = <String, dynamic>{
      for (final key in [
        'requestId',
        'title',
        'amount',
        'category',
        'kind',
        'day',
      ])
        key: d[key],
      if ((d['wallet'] ?? '') != '') 'wallet': d['wallet'],
      'monthly': false,
      'note': '',
      'tags': '',
      'subcategory': '',
    };
    final existing = widget.db.vault?.state['entries'] as List?;
    if (existing?.any((e) => e['requestId'] == d['requestId']) != true) {
      await widget.db.call('/entries', entry);
    }
    await queue.resolve(d);
    notice = 'Entry saved.';
  }

  Widget card(RowData d) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(d['title'], style: Theme.of(context).textTheme.titleMedium),
          Text(
            money(d['amount'], 'INR'),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          Text(
            [
              d['kind'],
              d['category'],
              d['day'],
              if (d['suffix'] != null) '••${d["suffix"]}',
            ].join(' · '),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            children: [
              FilledButton(
                onPressed: () => perform(() => approve(d)),
                child: const Text('Approve'),
              ),
              TextButton(
                onPressed: () => perform(() async {
                  await queue.resolve(d);
                  notice = 'Rejected. No entry added.';
                }),
                child: const Text('Reject'),
              ),
              OutlinedButton(
                onPressed: () => perform(() => edit(d)),
                child: const Text('Edit'),
              ),
            ],
          ),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !working,
    child: Scaffold(
      appBar: AppBar(title: const Text('Pending approvals')),
      body: SafeArea(
        child: AbsorbPointer(
          absorbing: working,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (Platform.isAndroid)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Sync bank SMS'),
                  subtitle: const Text(
                    'Check on unlock and return. Turning off sync keeps existing drafts.',
                  ),
                  value: queue.enabled,
                  onChanged: (_) => perform(toggle),
                ),
              Wrap(
                spacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: () => perform(paste),
                    child: const Text('Paste SMS'),
                  ),
                  if (queue.enabled && Platform.isAndroid)
                    TextButton(
                      onPressed: () => perform(queue.scan),
                      child: const Text('Scan now'),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                widget.db.online
                    ? 'Approve to save to your connected ledger.'
                    : 'Approve to save to your offline ledger.',
              ),
              const Text(
                'Verify each payment with your bank. Dates default to receipt or paste time.',
              ),
              if (working) const Text('Please wait…'),
              if (notice != null)
                Text(
                  notice!,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
              const SizedBox(height: 12),
              if (queue.drafts.isEmpty)
                const Center(child: Text('No pending entries')),
              for (final d in queue.drafts) card(d),
            ],
          ),
        ),
      ),
    ),
  );
}
