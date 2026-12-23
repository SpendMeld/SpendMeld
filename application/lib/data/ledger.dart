import 'dart:convert';

import 'api.dart';
import 'money.dart';
import 'vault.dart';

RowData book(RowData user) => {
  'user': user,
  for (final name in [
    'entries',
    'wallets',
    'groups',
    'transfers',
    'budgets',
    'templates',
    'rules',
  ])
    name: <dynamic>[],
};
RowData newVault(String name) => {
  ...book({'id': uid(), 'name': name, 'email': ''}),
  'ledgers': <String, dynamic>{},
};

class Ledger {
  final Vault? vault;
  final Api? api;
  final RowData user;
  String currency = 'INR';
  bool _saving = false;
  Ledger.offline(Vault open)
    : vault = open,
      user = open.state['user'],
      api = null;
  Ledger.connected(Api server, this.user) : vault = null, api = server;
  bool get online => api != null;
  String get me => user['id'];
  Future<dynamic> call(String path, [RowData? data, String? method]) async {
    if (online) {
      return api!.call(path, currency: currency, data: data, method: method);
    }
    if (_saving) {
      throw const FormatException('A save is in progress. Retry in a moment.');
    }
    final source = vault!.state;
    final existing = currency == 'INR'
        ? source
        : source['ledgers'][currency] ?? book(user);
    final due = rows(existing['rules'])
        .any((r) => (r['due'] as String).compareTo(day(DateTime.now())) <= 0);
    if (data == null && !due) return readBook(existing, path);
    _saving = true;
    try {
      final b = jsonDecode(jsonEncode(existing)) as RowData;
      if (due) postMonthly(b, day(DateTime.now()));
      final result = data == null
          ? readBook(b, path)
          : writeBook(b, path, data, method ?? 'POST');
      await vault!.save(
        currency == 'INR'
            ? b
            : {
                ...source,
                'ledgers': {...source['ledgers'], currency: b},
              },
      );
      return result;
    } finally {
      _saving = false;
    }
  }
}

void postMonthly(RowData b, String today) {
  final entries = rows(b['entries']);
  for (final r in rows(b['rules'])) {
    final original = entries.firstWhere((e) => e['id'] == r['source']);
    int limit = 0;
    while ((r['due'] as String).compareTo(today) <= 0) {
      if (++limit > 2400) {
        throw const FormatException('Check the recurrence start date.');
      }
      entries.insert(0, {
        ...original,
        'id': uid(),
        'requestId': uid(),
        'state': 'posted',
        'day': r['due'],
      });
      r['due'] = nextDue(r['due'], original['day']);
    }
  }
}

RowData detail(RowData b, RowData g) {
  final entries = rows(b['entries'])
      .where((e) => e['group'] == g['id'])
      .toList();
  final net = {for (final m in rows(g['members'])) m['uid']: 0};
  for (final e in entries.where((e) => e['state'] == 'posted')) {
    for (final p in rows(
      e['contributions'] ??
          [
            {'uid': e['payer'], 'amount': e['amount']},
          ],
    )) {
      net[p['uid']] = net[p['uid']]! + (p['amount'] as int);
    }
    for (final p in rows(e['parts'])) {
      net[p['uid']] = net[p['uid']]! - (p['amount'] as int);
    }
  }
  final members = rows(g['members'])
      .map<RowData>((m) => {...m, 'net': net[m['uid']]})
      .toList();
  return {
    'members': members,
    'entries': entries,
    'transfers': simplify(members),
  };
}

dynamic readBook(RowData b, String path) {
  final me = b['user']['id'];
  final wallets = rows(b['wallets']);
  final groups = rows(b['groups']);
  final entries = rows(b['entries']);
  final transfers = rows(b['transfers']);
  final posted = entries.where(
    (e) => e['state'] == 'posted' && e['kind'] != 'settlement',
  );
  final names = {for (final w in wallets) w['id']: w['name']};
  if (path == '/groups') {
    return groups
        .map(
          (g) => {
            ...g,
            'size': g['members'].length,
            'owner': me,
            'net': rows(detail(b, g)['members'])
                .firstWhere((m) => m['uid'] == me)['net'],
          },
        )
        .toList();
  }
  if (path.startsWith('/groups/')) {
    return detail(b, groups.firstWhere((g) => g['id'] == path.split('/')[2]));
  }
  if (path == '/templates') {
    return posted.where((e) => b['templates'].contains(e['id'])).toList();
  }
  if (path == '/schedules') {
    return rows(b['rules'])
        .map(
          (r) => {...entries.firstWhere((e) => e['id'] == r['source']), ...r},
        )
        .toList();
  }
  if (path == '/wallets') {
    return wallets.map((w) {
      final moves = posted.where((e) => e['wallet'] == w['id']);
      return {
        ...w,
        'balance':
            w['opening'] +
            total(moves, 'income') -
            total(moves, 'expense') +
            sum(transfers.where((m) => m['dst'] == w['id'])) -
            sum(transfers.where((m) => m['src'] == w['id'])),
      };
    }).toList();
  }
  if (!path.startsWith('/statement?')) {
    throw const FormatException('Requires a connected workspace.');
  }
  final period = Uri.parse(path).queryParameters['period']!;
  final items = <RowData>[];
  for (final e in posted.where((e) => e['day'].startsWith(period))) {
    final g = e['group'];
    final amount = g == null
        ? e['amount']
        : sum(rows(e['parts']).where((p) => p['uid'] == me));
    if (amount > 0) {
      items.add({
        ...e,
        'amount': amount,
        'gid': g,
        'circle': g == null
            ? null
            : groups.firstWhere((m) => m['id'] == g)['name'],
        'account': names[e['wallet']],
      });
    }
  }
  items.sort((a, b) => b['day'].compareTo(a['day']));
  return {
    'entries': items,
    'budgets': rows(b['budgets'])
        .where((e) => e['month'].startsWith(period))
        .toList(),
    'transfers': transfers
        .where((e) => e['day'].startsWith(period))
        .map(
          (e) => {...e, 'sender': names[e['src']], 'receiver': names[e['dst']]},
        )
        .toList(),
  };
}

RowData writeBook(RowData b, String path, RowData d, String method) {
  final id = uid();
  final parts = path.split('/');
  final key = parts.length > 2 ? parts[2] : null;
  final me = b['user']['id'];
  final entries = rows(b['entries']);
  if (d['requestId'] != null &&
      [
        ...entries,
        ...rows(b['transfers']),
      ].any((e) => e['requestId'] == d['requestId'])) {
    throw const FormatException('Already recorded.');
  }
  if (method == 'DELETE') {
    switch (parts[1]) {
      case 'entries':
        entries.firstWhere(
          (e) => e['id'] == key && e['kind'] != 'settlement',
        )['state'] = 'void';
      case 'transfers':
        b['transfers'].removeWhere((e) => e['id'] == key);
      case 'schedules':
        b['rules'].removeWhere((e) => e['source'] == key);
      case 'templates':
        b['templates'].remove(key);
      default:
        throw const FormatException('Unknown record.');
    }
    return {'ok': true};
  }
  if (path == '/wallets') {
    b['wallets'].add({...d, 'id': id});
  } else if (path == '/transfers') {
    if (d['src'] == d['dst']) {
      throw const FormatException('Pick two different accounts.');
    }
    b['transfers'].insert(0, {...d, 'id': id});
  } else if (path == '/budgets') {
    b['budgets'].removeWhere(
      (e) => e['category'] == d['category'] && e['month'] == d['month'],
    );
    if (d['amount'] > 0) b['budgets'].add(d);
  } else if (path == '/groups') {
    b['groups'].add({
      'name': d['name'],
      'id': id,
      'default_method': d['method'],
      'members': [
        {'uid': me, 'name': b['user']['name']},
      ],
    });
  } else if (path.startsWith('/groups/')) {
    final g = rows(b['groups']).firstWhere((g) => g['id'] == key);
    if (parts.last == 'member') {
      if (g['members'].length >= 100 ||
          rows(g['members'])
              .any((m) => m['name'].toLowerCase() == d['name'].toLowerCase())) {
        throw const FormatException(
          'Choose a unique name. Maximum 100 members.',
        );
      }
      g['members'].add({'uid': uid(), 'name': d['name']});
    } else if (parts.last == 'pay') {
      final members = rows(detail(b, g)['members']);
      int balance(String id) =>
          members.firstWhere((e) => e['uid'] == id)['net'];
      if (d['amount'] <= 0 ||
          -balance(d['from']) < d['amount'] ||
          balance(d['to']) < d['amount']) {
        throw const FormatException('Payment exceeds the balance.');
      }
      entries.insert(0, {
        'id': id,
        'requestId': d['requestId'],
        'amount': d['amount'],
        'day': day(DateTime.now()),
        'state': 'posted',
        'kind': 'settlement',
        'category': 'Other',
        'method': 'exact',
        'title': 'Settlement',
        'payer': d['from'],
        'group': key,
        'parts': [
          {'uid': d['to'], 'amount': d['amount']},
        ],
        'tags': '',
        'note': '',
        'subcategory': '',
      });
    } else {
      throw const FormatException('Online action only.');
    }
  } else if (path == '/templates') {
    if (!b['templates'].contains(d['source'])) b['templates'].add(d['source']);
  } else if (path == '/entries') {
    final split = d['split'];
    if (d['amount'] <= 0) {
      throw const FormatException('Enter a positive amount.');
    }
    if (d['contributions'] != null &&
        sum(rows(d['contributions'])) != d['amount']) {
      throw const FormatException('Payers must cover the whole bill.');
    }
    final entry = <String, dynamic>{
      'tags': '',
      'subcategory': '',
      'note': '',
      ...d,
      'id': id,
      'payer': d['payer'] ?? me,
      'state': 'posted',
      'method': split?['method'] ?? 'exact',
      'parts': split == null
          ? []
          : allocate(d['amount'], split['method'], rows(split['parts'])),
    };
    entries.insert(0, entry);
    if (d['monthly'] == true) {
      b['rules'].add({'source': id, 'due': nextDue(d['day'], d['day'])});
    }
  } else {
    throw const FormatException('Online action only.');
  }
  return {'id': id};
}
