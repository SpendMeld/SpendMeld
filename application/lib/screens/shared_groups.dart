import 'dart:convert';

import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../data/group_key.dart';
import '../data/money.dart';
import '../data/vault.dart';
import '../sync/codec.dart';
import '../sync/engine.dart';
import '../sync/postgres.dart';
import '../widgets/forms.dart';
import '../widgets/payment_dialog.dart';

class SharedGroups extends StatefulWidget {
  final Vault vault;
  final String currency;
  const SharedGroups(this.vault, this.currency, {super.key});
  @override
  State<SharedGroups> createState() => _SharedState();
}

class _SharedState extends State<SharedGroups> {
  GroupSync? engine;
  RowData view = {'rooms': [], 'status': 'On this device'};
  bool busy = false;
  String? error;
  String get owner => widget.vault.state['user']['id'];
  @override
  void initState() {
    super.initState();
    if (widget.vault.state['sync'] != null) guard(() => setup(true));
  }

  @override
  void dispose() {
    engine?.close();
    super.dispose();
  }

  Future<void> guard(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await task();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FormatException && e.source == null ? e.message : 'Could not complete the action. Check access and sync before retrying.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> setup(bool resume) async {
    final stored = widget.vault.state['sync'];
    final String url, key;
    String? snapshot;
    String? device;
    if (resume) {
      device = await GroupKey.read(owner, existing: true);
      final saved = await unseal(device, 'vault/$owner', stored);
      url = saved['url'];
      key = saved['key'];
      snapshot = saved['snapshot'];
    } else {
      final config = await ask(
        context,
        'Set up sync',
        [
          const Field(
            'url',
            'Relay URL',
            max: 255,
            value: String.fromEnvironment(
              'SYNC_URL',
              defaultValue: String.fromEnvironment('SUPABASE_URL'),
            ),
          ),
          const Field(
            'key',
            'Publishable key',
            optional: true,
            max: 160,
            value: String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY'),
          ),
        ],
        hint: 'For Supabase enter the project URL and publishable key. For self-hosting enter only the HTTPS relay URL. Never enter a database password.',
        submit: 'Continue',
      );
      if (config == null) return;
      url = config['url']!.trim();
      key = config['key']!.trim();
    }
    final relay = groupRelay(url, key);
    if (!resume) device = await GroupKey.read(owner, existing: false);
    if (!mounted) {
      relay.close();
      return;
    }
    engine = GroupSync(
      url,
      relay,
      (next) async {
        final current = jsonDecode(next)['project'] as String;
        final encrypted = await seal(device!, 'vault/$owner', {
          'url': current,
          'key': current == url ? key : '',
          'snapshot': next,
        });
        if (!mounted) throw StateError('Locked');
        await widget.vault.save({...widget.vault.state, 'sync': encrypted});
      },
      (v) {
        if (mounted) setState(() => view = v);
      },
      snapshot,
    )..start();
  }

  Future<void> command(
    String op, {
    RowData? room,
    RowData? bill,
    RowData? person,
  }) async {
    final create = op == 'create', join = op == 'join';
    final fields = [
      if (create || join)
        Field(
          'name',
          'Your display name',
          max: 40,
          value: widget.vault.state['user']['name'],
        ),
      if (create) const Field('title', 'Group name', max: 64),
      if (join) const Field('code', 'Paste invitation', max: 280),
      if (op == 'bill' || op == 'edit')
        Field('title', 'Expense', max: 80, value: bill?['title'] ?? ''),
      if (['bill', 'edit', 'pay'].contains(op))
        Field(
          'amount',
          'Amount · ${room!["currency"]}',
          numeric: true,
          value: bill?['decimal'] ?? '',
        ),
    ];
    final labels = {
      'create': 'Create group',
      'join': 'Join group',
      'edit': 'Edit expense',
      'bill': 'Add expense',
      'pay': 'Record repayment',
      'approve': 'Approve member',
      'remove': 'Remove member',
      'void': 'Void expense',
      'accept': 'Confirm receipt',
      'reject': 'Decline repayment',
    };
    final hints = {
      'create':
          'Uses ${widget.currency}. Only this encrypted group will be shared.',
      'join': 'Scan with your camera and paste the code. Verify the comparison code with your friend.',
      'approve':
          'Confirm that ${person?["name"]} sees ${room?["check"]}. They will see all group history.',
      'remove':
          'Settle first. ${person?["name"]} keeps past copies and loses access to future updates.',
      'pay':
          'Record only money you already sent to ${person?["name"]}. They must confirm receipt.',
      'accept': 'Confirm only if you received ${bill?["cash"]}.',
      'bill': 'Paid by you, divided equally between all active members.',
      'void': 'A correction will remain in the history.',
    };
    Map<String, String>? input;
    if (fields.isNotEmpty) {
      input = await ask(
        context,
        labels[op]!,
        fields,
        hint: hints[op],
        submit: labels[op]!,
      );
      if (input == null) return;
    } else if (labels.containsKey(op)) {
      final yes = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(labels[op]!),
          content: Text(hints[op] ?? 'Confirm this action?'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(labels[op]!),
            ),
          ],
        ),
      );
      if (yes != true) return;
    }
    if (!mounted) return;
    await engine!.run({
      'op': op,
      'gid': room?['gid'],
      'currency': widget.currency,
      'member': person?['uid'],
      'check': room?['check'],
      'to': person?['uid'],
      'target': bill?['id'],
      'base': bill?['version'],
      ...?input,
    });
  }

  Widget action(
    String label,
    Future<void> Function() fn, {
    bool primary = false,
  }) => primary
      ? FilledButton(
          onPressed: busy ? null : () => guard(fn),
          child: Text(label),
        )
      : OutlinedButton(
          onPressed: busy ? null : () => guard(fn),
          child: Text(label),
        );
  Widget group(RowData room) {
    if (room['status'] != 'active') {
      return Card(
        child: ListTile(
          leading: const Icon(Icons.lock_outline),
          title: Text(
            room['status'] == 'waiting'
                ? 'Waiting for approval'
                : 'Access ended',
          ),
          subtitle: Text(
            room['status'] == 'waiting'
                ? 'Compare ${room["check"]} with the owner.'
                : 'Ask for a new invitation.',
          ),
        ),
      );
    }
    final people = rows(room['members']);
    final current = people.firstWhere((m) => m['uid'] == view['me']);
    String who(String id) => people.firstWhere((m) => m['uid'] == id)['name'];
    final others = people.where((m) => m['active'] && m['uid'] != view['me']);
    final String? code = room['invite'];
    final request = room['candidate'];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(room['title'], style: Theme.of(context).textTheme.titleLarge),
            Text(
              '${people.where((m) => m["active"]).length} members · ${room["pending"]} pending',
            ),
            if (room['conflicts'] > 0)
              Text(
                '${room["conflicts"]} ignored changes. Compare your activity.',
              ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (others.isNotEmpty)
                  action(
                    'Add expense',
                    () => command('bill', room: room),
                    primary: true,
                  ),
                if (room['admin'] && code == null)
                  action('Invite', () => command('invite', room: room)),
                if (code != null)
                  action('Cancel invite', () => command('cancel', room: room)),
              ],
            ),
            if (request != null) ...[
              Text(
                '${request["name"]} wants to join. Verify ${room["check"]} directly.',
              ),
              action(
                'Codes match · Approve',
                () => command('approve', room: room, person: request),
              ),
            ] else if (code != null) ...[
              const Text('Private invitation · Single use · 24 hours'),
              Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 240),
                  child: AspectRatio(
                    aspectRatio: 1,
                    child: ColoredBox(
                      color: Colors.white,
                      child: CustomPaint(painter: PaymentPainter(code)),
                    ),
                  ),
                ),
              ),
              Wrap(
                spacing: 8,
                children: [
                  action('Copy invite', () async {
                    await Clipboard.setData(ClipboardData(text: code));
                    if (mounted) message(context, 'Invitation copied');
                  }),
                  action('Share', () async {
                    final box = context.findRenderObject() as RenderBox;
                    await SharePlus.instance.share(
                      ShareParams(
                        text: code,
                        sharePositionOrigin:
                            box.localToGlobal(Offset.zero) & box.size,
                      ),
                    );
                  }),
                ],
              ),
            ],
            const Divider(),
            for (final m in people) ...[
              Text(
                '${m["name"]}${m["uid"] == view["me"] ? " (you)" : ""}${m["active"] ? "" : " · left"}',
              ),
              Text(
                m['net'] == 0
                    ? 'Settled'
                    : '${m["net"] > 0 ? "Gets back" : "Owes"} ${m["balance"]}',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              if (m['uid'] != view['me'] && m['active'])
                Wrap(
                  spacing: 8,
                  children: [
                    if (m['net'] > 0 && current['net'] < 0)
                      action(
                        'Record repayment',
                        () => command('pay', room: room, person: m),
                      ),
                    if (room['admin'])
                      action(
                        'Remove',
                        () => command('remove', room: room, person: m),
                      ),
                  ],
                ),
              const SizedBox(height: 8),
            ],
            for (final b in rows(room['entries'])) ...[
              const Divider(),
              Text(
                '${b["title"]} · ${b["cash"]}',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              Text(
                '${b["day"]} · ${who(b["actor"])}${b["to"] == null ? "" : " → ${who(b["to"])}"} · ${b["status"]}',
              ),
              Wrap(
                spacing: 8,
                children: [
                  if (b['actor'] == view['me'] && b['status'] == 'posted') ...[
                    action('Edit', () => command('edit', room: room, bill: b)),
                    action('Void', () => command('void', room: room, bill: b)),
                  ],
                  if (b['to'] == view['me'] && b['status'] == 'pending') ...[
                    action(
                      'Confirm receipt',
                      () => command('accept', room: room, bill: b),
                    ),
                    action(
                      'Decline',
                      () => command('reject', room: room, bill: b),
                    ),
                  ],
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Encrypted groups')),
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 650),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                'Share a bill, keep your own book',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 8),
              const Text(
                'Preview · Use test data. Only paired groups sync with your chosen relay. Keep this panel open for live updates. Personal exports exclude group keys and history.',
              ),
              if (busy && ModalRoute.isCurrentOf(context) == true)
                const LinearProgressIndicator(),
              if (error != null)
                Text(
                  error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              const SizedBox(height: 12),
              if (engine == null)
                action(
                  widget.vault.state['sync'] == null
                      ? 'Set up sync'
                      : 'Unlock groups',
                  () => setup(widget.vault.state['sync'] != null),
                  primary: true,
                )
              else ...[
                Text('${view['provider']} · ${view['status']}'),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    action(
                      'Create group',
                      () => command('create'),
                      primary: true,
                    ),
                    action('Join group', () => command('join')),
                    action('Sync now', () => command('refresh')),
                  ],
                ),
                for (final room in rows(view['rooms'])) group(room),
                if (view['canPrepare'] == true)
                  ExpansionTile(
                    title: const Text('Move to a self-hosted relay'),
                    subtitle: Text(
                      view['destination'] ??
                          'Only when your group operator is migrating',
                    ),
                    children: [
                      action('Prepare this device', () async {
                        final result = await ask(
                          context,
                          'Prepare this device',
                          [
                            Field(
                              'url',
                              'New HTTPS relay URL',
                              max: 255,
                              value: view['destination'] ?? '',
                            ),
                          ],
                          hint: 'Use the exact address given by your operator. This prepares all your encrypted groups. Keep this vault.',
                          submit: 'Prepare',
                        );
                        if (result != null) {
                          await engine!.run({'op': 'prepare', ...result});
                        }
                      }),
                      if (view['destination'] != null)
                        action('Switch relay', () async {
                          final ok = await ask(
                            context,
                            'Switch relay',
                            [],
                            hint:
                                'Switch all paired groups to ${view['destination']}? Continue only after the operator confirms the copy.',
                            submit: 'Switch',
                          );
                          if (ok != null) await engine!.run({'op': 'activate'});
                        }),
                    ],
                  ),
              ],
            ],
          ),
        ),
      ),
    ),
  );
}
