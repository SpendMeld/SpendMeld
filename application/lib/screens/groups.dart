part of 'home.dart';

extension _Groups on _HomeState {
  Future<void> openShared() async {
    await Navigator.push(
      context,
      MaterialPageRoute<void>(builder: (_) => SharedGroups(db.vault!, c)),
    );
  }

  List<Widget> groupList() => [
    heading('Split bills'),
    Text(
      db.online ? 'Invite signed-in members. Pull down to refresh.' : 'New groups stay on this device. Choose Encrypted groups to share bills with friends.',
    ),
    Wrap(
      spacing: 10,
      children: [
        FilledButton(
          onPressed: () => run(newGroup),
          child: const Text('New group'),
        ),
        if (!db.online)
          OutlinedButton.icon(
            onPressed: () => run(openShared, refresh: false),
            icon: const Icon(Icons.lock_outline),
            label: const Text('Encrypted groups'),
          ),
        if (!db.online)
          OutlinedButton(
            onPressed: widget.lock,
            child: const Text('Switch workspace'),
          ),
        if (db.online)
          OutlinedButton(
            onPressed: () => run(join),
            child: const Text('Join by code'),
          ),
      ],
    ),
    for (final i in inbox)
      tile(
        Icons.mail_outline,
        i['name'],
        '${i["sender"]} · ${i["currency"]}',
        () => run(() async {
          final d = await ask(context, 'Reply to invitation', [
            const Field(
              'reply',
              'Decision',
              choices: ['Accept', 'Decline'],
              value: 'Accept',
            ),
          ]);
          if (d != null) {
            await db.call('/groups/${i["id"]}/reply', {
              'accept': d['reply'] == 'Accept',
            });
          }
        }),
      ),
    for (final g in groups)
      tile(
        Icons.group_outlined,
        g['name'],
        '${g["size"]} members · ${g["archived"] == true ? "Archived" : cash(g["net"])}',
        () => run(() => openGroup(g)),
      ),
  ];
  Future<void> newGroup() async {
    final d = await ask(context, 'New group', [
      const Field('name', 'Group name'),
      const Field('method', 'Default split', value: 'equal', choices: methods),
    ]);
    if (d != null) await db.call('/groups', d);
  }

  Future<void> join() async {
    final d = await ask(context, 'Join group', [
      const Field('code', 'Single-use code', secret: true),
    ]);
    if (d != null) await db.call('/groups/join', d);
  }

  Future<void> openGroup(RowData g, [int offset = 0]) async {
    final path = '/groups/${g["id"]}';
    final info = await db.call(offset == 0 ? path : '$path?offset=$offset');
    final limit = tripLimit(g['name'], c);
    int spent = 0;
    if (limit != null) {
      var page = offset == 0 ? info : await db.call(path);
      var skip = 0;
      while (true) {
        spent += total(
          rows(page['entries']).where((e) => e['state'] == 'posted'),
          'expense',
        );
        if (page['more'] != true) break;
        skip += 50;
        page = await db.call('$path?offset=$skip');
      }
    }
    final members = rows(info['members']);
    final archived = g['archived'] == true, owner = g['owner'] == db.me;
    String label(String id) =>
        id == db.me ? 'You' : members.firstWhere((m) => m['uid'] == id)['name'];
    if (!mounted) return;
    final action = await showModalBottomSheet<Future<void> Function()>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheet) {
        void choose(Future<void> Function() task) => Navigator.pop(sheet, task);
        return FractionallySizedBox(
          heightFactor: .9,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 40),
            children: [
              heading(g['name']),
              if (limit != null) ...[
                LinearProgressIndicator(value: (spent / limit).clamp(0.0, 1.0)),
                Text(
                  'Group spent ${cash(spent)} · ${cash((limit - spent).abs())} ${spent > limit ? "over budget" : "left"}',
                ),
                if (!archived)
                  OutlinedButton.icon(
                    icon: const Icon(Icons.currency_exchange),
                    label: const Text('Convert and split'),
                    onPressed: () => choose(() => foreignBill(g, members)),
                  ),
              ],
              Wrap(
                spacing: 8,
                children: [
                  if (!archived)
                    FilledButton(
                      onPressed: () =>
                          choose(() => entry(group: g, members: members)),
                      child: const Text('Add bill'),
                    ),
                  if (!archived && owner)
                    OutlinedButton(
                      onPressed: () => choose(() => invite(path, g['name'])),
                      child: Text(db.online ? 'Invite' : 'Add person'),
                    ),
                  if (db.online && owner)
                    TextButton(
                      onPressed: () => choose(() async {
                        await db.call('$path/archive', {'archived': !archived});
                      }),
                      child: Text(archived ? 'Reopen' : 'Archive'),
                    ),
                  TextButton(
                    onPressed: () => choose(
                      () => shareBytes(
                        context,
                        utf8.encode(
                          csv([
                            ['Member', 'ID', 'Balance', 'Currency'],
                            for (final m in members)
                              [m['name'], m['uid'], decimal(m['net'], c), c],
                          ]),
                        ),
                        'SpendMeld-balances.csv',
                        'text/csv',
                      ),
                    ),
                    child: const Text('Share CSV'),
                  ),
                ],
              ),
              for (final m in members)
                ListTile(
                  title: Text(
                    '${label(m["uid"])} · ${m["uid"].substring(0, 6)}',
                  ),
                  trailing: Text(cash(m['net'])),
                ),
              heading('Suggested payments'),
              if (rows(info['transfers']).isEmpty)
                const Text('No payments due.'),
              for (final t in rows(info['transfers']))
                tile(
                  Icons.payments_outlined,
                  '${label(t["from"])} → ${label(t["to"])}',
                  cash(t['amount']),
                  db.online && t['from'] != db.me
                      ? null
                      : () => choose(() async {
                          final d = await ask(
                            context,
                            'Record repayment',
                            [
                              Field(
                                'amount',
                                'Paid ($c)',
                                numeric: true,
                                value: decimal(t['amount'], c),
                              ),
                            ],
                            hint: db.online
                                ? 'Record only after paying externally. The recipient must confirm.'
                                : 'This updates the balance immediately.',
                          );
                          if (d != null) {
                            await db.call('$path/pay', {
                              'requestId': uid(),
                              'to': t['to'],
                              'amount': minor(d['amount']!, c),
                              if (!db.online) 'from': t['from'],
                            });
                          }
                        }),
                ),
              heading('Activity'),
              for (final e in rows(info['entries']))
                ExpansionTile(
                  title: Text(e['title']),
                  subtitle: Text(
                    '${e["day"]} · ${cash(e["amount"])} · ${e["state"]}',
                  ),
                  children: [
                    for (final p in rows(
                      e['contributions'] ??
                          [
                            {'uid': e['payer'], 'amount': e['amount']},
                          ],
                    ))
                      Text('${label(p['uid'])} paid ${cash(p['amount'])}'),
                    for (final p in rows(e['parts'] ?? []))
                      Text('${label(p['uid'])} · ${cash(p['amount'])}'),
                    if (!archived &&
                        e['state'] == 'posted' &&
                        e['kind'] != 'settlement' &&
                        (!db.online || e['payer'] == db.me))
                      TextButton(
                        onPressed: () => choose(
                          () => remove(
                            '/entries/${e["id"]}',
                            'Void this shared bill?',
                          ),
                        ),
                        child: const Text('Void bill'),
                      ),
                    if (e['state'] == 'pending' &&
                        (e['payer'] == db.me || e['parts'][0]['uid'] == db.me))
                      for (final accept in [
                        false,
                        if (e['payer'] != db.me) true,
                      ])
                        TextButton(
                          onPressed: () => choose(() async {
                            if (await ask(
                                  context,
                                  accept
                                      ? 'Money received?'
                                      : 'Cancel this payment?',
                                  [],
                                  submit: 'Confirm',
                                ) !=
                                null) {
                              await db.call('$path/decision', {
                                'entry': e['id'],
                                'accept': accept,
                              });
                            }
                          }),
                          child: Text(
                            accept
                                ? 'Confirm receipt'
                                : e['payer'] == db.me
                                ? 'Cancel'
                                : 'Reject',
                          ),
                        ),
                  ],
                ),
              if (info['more'] == true)
                TextButton(
                  onPressed: () => choose(() => openGroup(g, offset + 50)),
                  child: const Text('Older activity'),
                ),
            ],
          ),
        );
      },
    );
    if (mounted && action != null) await action();
  }

  Future<void> invite(String path, String name) async {
    if (!db.online) {
      final d = await ask(context, 'Add participant', [
        const Field('name', 'Name', max: 40),
      ]);
      if (d != null) await db.call('$path/member', d);
      return;
    }
    final mode = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Invite a friend'),
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(24, 0, 24, 12),
            child: Text(
              'New members can see the full group history. A fresh code replaces the last one.',
            ),
          ),
          for (final (action, icon) in [
            ('Share via WhatsApp or Messages', Icons.share_outlined),
            ('Email', Icons.mail_outline),
            ('Phone', Icons.phone_outlined),
            ('Revoke code', Icons.block),
          ])
            SimpleDialogOption(
              onPressed: () => Navigator.pop(ctx, action),
              child: Row(
                children: [
                  Icon(icon),
                  const SizedBox(width: 12),
                  Expanded(child: Text(action)),
                ],
              ),
            ),
        ],
      ),
    );
    if (mode == null || !mounted) return;
    switch (mode) {
      case 'Share via WhatsApp or Messages':
        final result = await db.call('$path/invite', {});
        if (!mounted) return;
        final invitation =
            'Join “$name” on SpendMeld. Sign in at ${db.api!.origin.origin}, choose $c, open Split bills → Join and enter ${result["code"]}. Valid once for 24 hours.';
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Share privately'),
            content: SingleChildScrollView(child: SelectableText(invitation)),

            actions: [
              FilledButton.icon(
                icon: const Icon(Icons.share_outlined),
                label: const Text('Share invite'),
                onPressed: () => shareInvite(ctx, invitation),
              ),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Close'),
              ),
            ],
          ),
        );
      case 'Revoke code':
        await db.call('$path/invite', {}, 'DELETE');
      default:
        final d = await ask(
          context,
          'Invite by $mode',
          [
            Field(
              'to',
              mode == 'Email' ? 'Registered email' : 'Phone with country code',
              max: 254,
            ),
          ],
          hint: 'Your friend receives an invitation in SpendMeld.',
          submit: 'Invite',
        );
        if (d == null) return;
        await db.call('$path/ask', {mode.toLowerCase(): d['to']});
        if (mounted) {
          message(
            context,
            'An invitation will appear if this member is registered.',
          );
        }
    }
  }
}
