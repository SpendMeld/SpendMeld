part of 'home.dart';

class SmsReview extends StatefulWidget {
  final SmsQueue queue;
  final Ledger db;
  final Field Function(String, String, {bool optional, String? value}) account;
  const SmsReview(this.queue, this.db, this.account, {super.key});
  @override
  State<SmsReview> createState() => _SmsReviewState();
}

class _SmsReviewState extends State<SmsReview> {
  SmsQueue get queue => widget.queue;
  bool working = false;
  String? notice;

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
      notice = 'Could not finish. Check your ledger before retrying.';
    } finally {
      if (mounted) setState(() => working = false);
    }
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
              const Text(
                'Copy a completed INR transaction from your bank message and paste it here. SpendMeld cannot read your inbox.',
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: working ? null : () => perform(paste),
                icon: const Icon(Icons.content_paste),
                label: const Text('Paste SMS'),
              ),
              const SizedBox(height: 12),
              Text(
                widget.db.online
                    ? 'Approve to save to your connected ledger.'
                    : 'Approve to save to your offline ledger.',
              ),
              const Text(
                'Verify the amount and date. New drafts use today’s date until you edit them.',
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
