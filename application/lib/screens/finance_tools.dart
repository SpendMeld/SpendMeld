part of 'home.dart';

extension _FinanceTools on _HomeState {
  Future<void> assistant() async {
    final now = DateTime.now();
    final previous = month(DateTime(now.year, now.month - 1));
    final periods = {period, month(now), previous, '${now.year}'}.toList();
    var selectedPeriod = period;
    String? answer;
    while (true) {
      if (!mounted) return;
      final d = await ask(
        context,
        'Personal AI Finance Assistant',
        [
          Field(
            'period',
            'Statement period',
            choices: periods,
            value: selectedPeriod,
          ),
          const Field('question', 'Ask about this period', max: 160),
        ],
        hint: answer ?? 'On-device English intent model. Try “Top expenses”, “Food spending”, “Income” or “Savings”. Choose dates in the selector. Only posted personal shares count.',
        submit: 'Ask',
      );
      if (d == null || !mounted) return;
      final question = d['question']!.toLowerCase();
      selectedPeriod = d['period']!;
      if (question.contains('last month')) selectedPeriod = previous;
      if (question.contains('this month')) selectedPeriod = month(now);
      if (question.contains('this year')) selectedPeriod = '${now.year}';
      final data = selectedPeriod == period
          ? entries
          : rows(
              (await db.call('/statement?period=$selectedPeriod'))['entries'],
            );
      answer =
          '$selectedPeriod · ${financeAnswer(question, data, c)}\n\nAsk another question or close to finish.';
    }
  }

  Future<void> travel() async {
    final trips = groups.where((g) => tripLimit(g['name'], c) != null);
    final action = await showModalBottomSheet<Future<void> Function()>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      builder: (sheet) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 36),
        children: [
          heading('Travel Mode'),
          Text(
            'Each trip is a Split bills group. Everyone sees its budget in $c. Record foreign bills at your own exchange rate.',
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: () => Navigator.pop(sheet, createTrip),
            icon: const Icon(Icons.add),
            label: const Text('New trip'),
          ),
          if (trips.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 18),
              child: Text('No trips yet in this currency.'),
            ),
          for (final g in trips)
            tile(
              Icons.flight_takeoff,
              g['name'],
              '${g["size"]} members · ${g["archived"] == true ? "Archived" : "View budget and settle"}',
              () => Navigator.pop(sheet, () => openGroup(g)),
            ),
        ],
      ),
    );
    if (mounted && action != null) await action();
  }

  Future<void> createTrip() async {
    final d = await ask(
      context,
      'New trip',
      [
        const Field('name', 'Destination or trip name', max: 32),
        Field('budget', 'Group budget ($c)'),
      ],
      hint: 'The budget is part of the shared group name. Add members from the trip screen.',
    );
    if (d == null) return;
    final limit = minor(d['budget']!, c);
    await db.call('/groups', {
      'name': 'Trip · ${d["name"]} · ${decimal(limit, c)} $c',
      'method': 'equal',
    });
  }

  Future<void> foreignBill(RowData group, List<RowData> members) async {
    final other = currencies.where((v) => v != c).toList();
    final d = await ask(
      context,
      'Convert and split',
      [
        Field(
          'currency',
          'Original currency',
          choices: other,
          value: other.contains('USD') ? 'USD' : other.first,
        ),
        const Field('amount', 'Original amount'),
        Field('rate', '$c per foreign unit'),
      ],
      hint: 'Use your actual exchange rate. Review the converted bill before choosing shares.',
      submit: 'Preview',
    );
    if (d == null || !mounted) return;
    final from = d['currency']!;
    final amount = minor(d['amount']!, from);
    final converted = convertTrip(amount, from, c, d['rate']!);
    await entry(
      group: group,
      members: members,
      template: {
        'title': '${money(amount, from)} @ ${d["rate"]}',
        'amount': converted,
        'category': 'Travel',
      },
    );
  }
}
