import '../data/money.dart';

// Rebuild balances deterministically in relay order. Never trust client totals.
class SharedLedger {
  final List<RowData> members;
  final Map<String, int> net = {};
  final Map<String, RowData> bills = {};
  int conflicts = 0;
  SharedLedger(this.members) {
    for (final m in members) {
      net[m['uid']] = 0;
    }
  }
  factory SharedLedger.replay(RowData room) {
    final view = SharedLedger(rows(room['ring']['members']));
    for (final record in [
      ...rows(room['history']),
      for (final e in rows(room['outbox'])) {'event': e, 'actor': room['me']},
    ]) {
      try {
        view.apply(record['event'], record['actor']);
      } catch (_) {
        view.conflicts++;
      }
    }
    return view;
  }
  void _check(bool ok) {
    if (!ok) {
      throw const FormatException(
        'Check the amount, participants and latest balances.',
      );
    }
  }

  void _post(RowData b, int sign) {
    final who = b['actor'] as String;
    final int amount = b['amount'];
    final parts = allocate(amount, 'equal', [
      for (final p in b['people']) {'uid': p, 'value': 1},
    ]);
    net[who] = net[who]! + sign * amount;
    for (final p in parts) {
      net[p['uid']] = net[p['uid']]! - sign * (p['amount'] as int);
    }
  }

  void apply(RowData change, String who) {
    final op = change['op'], id = change['id'], target = change['target'];
    _check(
      net.containsKey(who) &&
          id is String &&
          id.length == 36 &&
          !bills.containsKey(id),
    );
    final date = change['day'] as String;
    _check(day(DateTime.parse(date)) == date);
    final old = bills[target];
    if (op == 'edit' || op == 'void' || op == 'accept' || op == 'reject') {
      _check(old != null && old['version'] == change['base']);
    }
    if (op == 'accept' || op == 'reject') {
      _check(old!['to'] == who && old['status'] == 'pending');
      if (op == 'accept') {
        final int value = old['amount'];
        _check(net[who]! >= value && net[old['actor']]! <= -value);
        net[who] = net[who]! - value;
        net[old['actor']] = net[old['actor']]! + value;
      }
      old['status'] = op == 'accept' ? 'confirmed' : 'declined';
      old['version'] = id;
      return;
    }
    if (op == 'edit' || op == 'void') {
      _check(old!['status'] == 'posted' && old['actor'] == who);
      if (op == 'void') {
        _post(old, -1);
        old['status'] = 'void';
        old['version'] = id;
        return;
      }
    }
    final amount = change['amount'];
    _check(amount is int && amount > 0 && amount <= 99999999999);
    final entry = <String, dynamic>{
      'id': id,
      'day': date,
      'actor': who,
      'amount': amount,
      'version': id,
    };
    if (op == 'pay') {
      final to = change['to'];
      _check(
        to is String &&
            net[who]! <= -amount &&
            net.containsKey(to) &&
            net[to]! >= amount,
      );
      bills[id] = {
        ...entry,
        'to': to,
        'title': 'Repayment',
        'status': 'pending',
      };
      return;
    }
    _check(op == 'bill' || op == 'edit');
    final title = change['title'] as String;
    final people = (op == 'edit' ? old!['people'] : change['people']) as List;
    _check(
      title.trim().isNotEmpty &&
          title.length <= 80 &&
          people.length >= 2 &&
          people.length <= 32 &&
          people.contains(who) &&
          people.toSet().length == people.length &&
          people.every((p) => net.containsKey(p)),
    );
    entry.addAll({'title': title, 'people': people, 'status': 'posted'});
    if (op == 'edit') {
      _post(old!, -1);
      entry['day'] = old['day'];
      entry['id'] = target;
    }
    _post(entry, 1);
    bills[entry['id']] = entry;
  }
}
