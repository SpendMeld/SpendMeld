import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/api.dart';
import 'package:spendmeld/data/ledger.dart';
import 'package:spendmeld/data/money.dart';

void main() {
  test('local OTP issues a native session with an isolated budget', () async {
    final api = Api('http://127.0.0.1:8080');
    final inbox = HttpClient();
    addTearDown(api.close);
    addTearDown(() => inbox.close(force: true));
    expect((await api.call('/options'))['phone'], 'local');
    const phone = '+12025550190';
    final pending = await api.call('/phone/start', data: {'phone': phone});
    final req = await inbox.getUrl(Uri.parse('http://127.0.0.1:8025/'));
    final text = await utf8.decoder.bind(await req.close()).join();
    final match = RegExp(r'\+12025550190\s+(\d{6})').firstMatch(text);
    final user = await api.call(
      '/phone/verify',
      data: {
        'code': match!.group(1),
        'challenge': pending['challenge'],
        'name': 'Phone tester',
      },
    );
    final ledger = Ledger.connected(api, user);
    final monthKey = month(DateTime.now());
    await ledger.call('/budgets', {
      'month': monthKey,
      'category': 'Food',
      'amount': 300,
    }, 'PUT');
    expect(
      (await ledger.call(
        '/statement?period=$monthKey',
      ))['budgets'].single['amount'],
      300,
    );
    ledger.currency = 'USD';
    expect(
      (await ledger.call('/statement?period=$monthKey'))['budgets'],
      isEmpty,
    );
    await ledger.call('/logout', {});
  }, skip: !const bool.fromEnvironment('LIVE_TEST'));

  test('native sessions share a bill and confirm a settlement', () async {
    final a = Api('http://127.0.0.1:8080'), b = Api('http://127.0.0.1:8080');
    addTearDown(a.close);
    addTearDown(b.close);
    expect((await a.call('/options'))['phone'], 'local');
    Future<Ledger> register(Api api, String name) async => Ledger.connected(
      api,
      await api.call(
        '/register',
        data: {
          'name': name,
          'email': '${uid()}@example.org',
          'password': uid(),
        },
      ),
    );
    final me = await register(a, 'Kai'), friend = await register(b, 'Kay');
    final id = (await me.call('/groups', {
      'name': 'Test trip',
      'method': 'equal',
    }))['id'];
    final path = '/groups/$id';
    final invite = await me.call('$path/invite', {});
    await friend.call('/groups/join', {'code': invite['code']});
    final today = DateTime.now();
    await me.call('/entries', {
      'requestId': uid(),
      'group': id,
      'amount': 500,
      'kind': 'expense',
      'day': day(today),
      'title': 'Lunch',
      'category': 'Food',
      'split': {
        'method': 'equal',
        'parts': [
          for (final user in [me, friend]) {'uid': user.me, 'value': 1},
        ],
      },
    });
    final payment = rows((await friend.call(path))['transfers']).single;
    expect(payment['amount'], 250);
    expect(payment['to'], me.me);
    await friend.call('$path/pay', {
      'requestId': uid(),
      'to': me.me,
      'amount': 250,
    });
    final pending = rows((await me.call(path))['entries'])
        .firstWhere((e) => e['state'] == 'pending');
    await me.call('$path/decision', {'entry': pending['id'], 'accept': true});
    expect((await me.call(path))['transfers'], isEmpty);
    expect(
      rows((await me.call('/statement?period=${month(today)}'))['entries'])
          .single['amount'],
      250,
    );
    for (final user in [friend, me]) {
      await user.call('/logout', {'all': true});
    }
  }, skip: !const bool.fromEnvironment('LIVE_TEST'));
}
