part of 'home.dart';

extension _Entries on _HomeState {
  Field account(
    String name,
    String label, {
    bool optional = false,
    String? value,
  }) {
    final ids = [if (optional) '', for (final w in wallets) w['id'] as String];
    return Field(
      name,
      label,
      value: ids.contains(value) ? value! : ids.first,
      choices: ids,
      labels: [
        if (optional) 'Unassigned',
        for (final w in wallets) w['name'] as String,
      ],
    );
  }

  Future<void> entry({
    RowData? template,
    RowData? group,
    List<RowData>? members,
  }) async {
    final today = DateTime.now();
    final start =
        selected ??
        (month(today) == month(focus)
            ? day(today)
            : day(DateTime(focus.year, focus.month)));
    final active = members?.where((m) => m['removed'] != true).toList() ?? [];
    final d = await ask(
      context,
      group == null ? 'Add entry' : 'Split a bill',
      [
        Field('title', 'Description', value: template?['title'] ?? ''),
        Field(
          'amount',
          'Amount ($c)',
          value: template == null ? '' : decimal(template['amount'], c),
        ),
        Field('day', 'Date', value: start, date: true),
        Field(
          'category',
          'Category',
          choices: categories,
          value: template?['category'] ?? 'Food',
        ),
        if (group == null) ...[
          Field(
            'kind',
            'Type',
            choices: const ['expense', 'income'],
            value: template?['kind'] ?? 'expense',
          ),
          account(
            'wallet',
            'Account',
            optional: true,
            value: template?['wallet'],
          ),
          const Field(
            'repeat',
            'Repeat',
            value: 'Once',
            choices: ['Once', 'Monthly'],
          ),
          Field(
            'subcategory',
            'Subcategory',
            value: template?['subcategory'] ?? '',
            optional: true,
            max: 40,
          ),
          Field(
            'tags',
            'Tags',
            value: template?['tags'] ?? '',
            optional: true,
            max: 100,
          ),
          Field(
            'note',
            'Note',
            value: template?['note'] ?? '',
            optional: true,
            max: 240,
          ),
        ] else ...[
          Field(
            'method',
            'Split method',
            value: group['default_method'] ?? 'equal',
            choices: methods,
          ),
          Field(
            'payer',
            'Paid by',
            value: db.me,
            choices: [
              if (db.online)
                db.me
              else
                for (final m in active) m['uid'] as String,
              'multiple',
            ],
            labels: [
              if (db.online)
                'You'
              else
                for (final m in active) m['name'] as String,
              'Multiple people',
            ],
          ),
        ],
      ],
      hint: 'You can add or subtract amounts, for example 120 + 40 - 5.',
      submit: group == null ? 'Save' : 'Choose shares',
    );
    if (d == null) return;
    final amount = calculate(d['amount']!, c);
    final data = <String, dynamic>{
      'requestId': uid(),
      'title': d['title'],
      'amount': amount,
      'day': d['day'],
      'category': d['category'],
      'kind': d['kind'] ?? 'expense',
    };
    if (group == null) {
      if (d['repeat'] == 'Monthly' &&
          d['day']!.substring(0, 7).compareTo(month(today)) < 0) {
        throw const FormatException(
          'Start monthly entries this month or later.',
        );
      }
      data.addAll({
        'monthly': d['repeat'] == 'Monthly',
        if (d['wallet'] != '') 'wallet': d['wallet'],
        'tags': d['tags'],
        'note': d['note'],
        'subcategory': d['subcategory'],
      });
    } else {
      final method = d['method']!;
      final multi = d['payer'] == 'multiple';
      if (!mounted) return;
      final values = await ask(
        context,
        '${cash(amount)} · $method',
        [
          for (final m in active) ...[
            if (method == 'equal')
              Field(
                m['uid'],
                m['name'],
                choices: const ['Include', 'Skip'],
                value: 'Include',
              )
            else
              Field(
                m['uid'],
                '${m['name']} · $method',
                optional: true,
                numeric: true,
                value: method == 'shares'
                    ? '1'
                    : method == 'adjustment'
                    ? '0'
                    : '',
              ),
            if (multi)
              Field(
                'paid${m["uid"]}',
                '${m["name"]} paid',
                optional: true,
                numeric: true,
              ),
          ],
        ],
        hint: 'Leave a share blank to exclude a person. For adjustment, enter extras. The rest is split equally.',
      );
      if (values == null) return;
      final shares = <RowData>[], paid = <RowData>[];
      for (final m in active) {
        final id = m['uid'];
        final v = values[id]!;
        if (v != '' && v != 'Skip') {
          shares.add({
            'uid': id,
            'value': method == 'equal'
                ? 1
                : minor(
                    v,
                    method == 'percent'
                        ? 'INR'
                        : method == 'shares'
                        ? 'JPY'
                        : c,
                    zero: true,
                  ),
          });
        }
        final pay = values['paid$id'] ?? '';
        if (pay != '' && minor(pay, c, zero: true) > 0) {
          paid.add({'uid': id, 'amount': minor(pay, c)});
        }
      }
      allocate(amount, method, shares);
      if (multi &&
          (paid.length < 2 ||
              sum(paid) != amount ||
              db.online && !paid.any((p) => p['uid'] == db.me))) {
        throw const FormatException(
          'Enter at least two payments covering the bill. Online recorders must contribute.',
        );
      }
      data.addAll({
        'group': group['id'],
        'split': {'method': method, 'parts': shares},
        if (multi) 'contributions': paid,
        if (!db.online) 'payer': multi ? paid.first['uid'] : d['payer'],
      });
    }
    await db.call('/entries', data);
    if (mounted) message(context, 'Entry saved for ${data["day"]}.');
  }

  Future<void> inspect(RowData e) async {
    final own = e['gid'] == null;
    final actions = own ? ['Reuse', 'Save template', 'Void'] : ['Close'];
    final d = await ask(
      context,
      e['title'],
      [Field('action', 'Action', choices: actions, value: actions.first)],
      hint: [
        cash(e['amount']),
        e['day'],
        e['category'],
        e['circle'] ?? e['account'],
        e['subcategory'],
        e['tags'],
        e['note'],
        if (!own) 'Your share. Manage the bill under Groups.',
      ].where((v) => v != null && v != '').join('\n'),
      submit: 'Continue',
    );
    if (d == null || !mounted) return;
    switch (d['action']) {
      case 'Reuse':
        await entry(template: e);
      case 'Save template':
        await db.call('/templates', {'source': e['id']});
      case 'Void':
        await remove('/entries/${e["id"]}', 'Void this entry?');
    }
  }

  Future<void> remove(String path, String title) async {
    if (await ask(context, title, [], submit: 'Confirm') != null) {
      await db.call(path, {}, 'DELETE');
    }
  }

  Future<void> budget() async {
    final d = await ask(context, 'Limits · ${month(focus)}', [
      const Field('category', 'Category', choices: categories, value: 'Food'),
      Field('amount', 'Limit ($c)', numeric: true),
    ], hint: 'Set zero to remove the limit.');
    if (d != null) {
      await db.call('/budgets', {
        'category': d['category'],
        'amount': minor(d['amount']!, c, zero: true),
        'month': month(focus),
      }, 'PUT');
    }
  }

  Future<void> wallet() async {
    final d = await ask(context, 'New account', [
      const Field('name', 'Name', max: 40),
      const Field(
        'kind',
        'Type',
        choices: ['Bank', 'Cash', 'Savings', 'Card', 'Other'],
        value: 'Bank',
      ),
      Field('opening', 'Opening balance ($c)', numeric: true, value: '0'),
    ]);
    if (d == null) return;
    final n = d['opening']!;
    await db.call('/wallets', {
      ...d,
      'opening':
          minor(n.replaceFirst(RegExp('^-'), ''), c, zero: true) *
          (n.startsWith('-') ? -1 : 1),
    });
  }

  Future<void> transfer() async {
    final d = await ask(context, 'Transfer', [
      account('src', 'From'),
      account('dst', 'To', value: wallets[1]['id']),
      Field('amount', 'Amount ($c)', numeric: true),
      Field('day', 'Date', date: true, value: day(DateTime.now())),
    ]);
    if (d != null) {
      await db.call('/transfers', {
        ...d,
        'amount': minor(d['amount']!, c),
        'requestId': uid(),
      });
    }
  }
}
