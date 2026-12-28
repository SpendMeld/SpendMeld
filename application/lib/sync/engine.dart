import 'dart:async';
import 'dart:convert';

import '../data/money.dart';
import 'codec.dart';
import 'ledger.dart';
import 'relay.dart';
import 'postgres.dart';

RowData _copy(RowData value) => jsonDecode(jsonEncode(value));

class GroupSync {
  String project;
  Relay relay;
  final Future<void> Function(String) persist;
  final void Function(RowData) update;
  final RowData data;
  String get me => data['me'];
  List<RowData> get rooms => rows(data['rooms']);
  GroupSync(
    this.project,
    this.relay,
    this.persist,
    this.update,
    String? snapshot,
  ) : data = snapshot == null
          ? {'project': project, 'seed': secret(), 'rooms': []}
          : jsonDecode(snapshot) {
    if (_awaitingMove &&
        (data['move']?['url'] != project || relay is! PostgresRelay)) {
      throw const FormatException('Reopen the original sync project.');
    }
  }
  bool get _awaitingMove => data['project'] != project;
  bool _closed = false, _connected = false, _queued = false, _again = false;
  Timer? _poll;
  Future<void> _tail = Future.value();
  String status = 'On this device';
  String? _saved;
  void close() {
    _closed = true;
    _poll?.cancel();
    relay.close();
  }

  void start() {
    _emit();
    _poll = Timer.periodic(const Duration(minutes: 1), (_) => wake());
    if (data['session'] != null && !_awaitingMove) wake();
  }

  Future<void> _save() async {
    if (_closed) throw StateError('Locked');
    final snapshot = jsonEncode(data);
    if (snapshot == _saved) return;
    await persist(snapshot);
    _saved = snapshot;
  }

  void _emit() {
    if (!_closed) update(view());
  }

  void wake() {
    if (_closed) return;
    if (_queued) {
      _again = true;
      return;
    }
    _queued = true;
    unawaited(
      run({'op': 'refresh'})
          .catchError((Object _) {
            status = 'Sync paused · Retry when connected';
            _emit();
          })
          .whenComplete(() {
            _queued = false;
            if (_again) {
              _again = false;
              wake();
            }
          }),
    );
  }

  // Serialize mutations with disk commits and network responses.
  Future<void> run(RowData command) {
    final task = _tail.then((_) async {
      if (_closed) throw StateError('Locked');
      await _execute(command);
      await _save();
      _emit();
    });
    _tail = task.catchError((Object _) {});
    return task;
  }

  Future<void> _connect() async {
    if (_connected) return;
    final current = relay;
    final id = await current
        .connect(data['session'], (session) {
          if (_closed || current != relay || session == data['session']) return;
          data['session'] = session;
          if (_connected) wake();
        }, wake)
        .timeout(const Duration(seconds: 16));
    if (data['me'] != null && data['me'] != id) {
      throw const FormatException('Device identity changed.');
    }
    data['me'] = id;
    await _save();
    _connected = true;
  }

  Future<void> _execute(RowData cmd) async {
    final op = cmd['op'];
    if (op == 'activate') return _activate();
    if (_awaitingMove) {
      throw const FormatException('Confirm the prepared relay first.');
    }
    if (op == 'prepare') return _prepare((cmd['url'] as String).trim());
    if (op == 'refresh') {
      if (data['session'] == null) return;
      await _connect();
      var ok = true;
      for (final room in rooms) {
        if (room['status'] == 'unavailable') continue;
        try {
          await _exchange(room);
        } catch (_) {
          ok = false;
        }
      }
      status = ok ? 'Up to date' : 'Sync paused · Retry when connected';
      return;
    }
    if (op == 'create' || op == 'join') {
      await _connect();
      await _enrol(cmd);
    } else {
      final room = rooms.firstWhere((r) => r['gid'] == cmd['gid']);
      if (room['status'] != 'active' || room['ring'] == null) {
        throw const FormatException('Check your membership.');
      }
      if (['invite', 'cancel', 'approve', 'remove'].contains(op)) {
        await _connect();
        await _manage(room, cmd);
      } else {
        final ring = room['ring'];
        final event = <String, dynamic>{
          'id': uid(),
          'op': op,
          'day': day(DateTime.now()),
          if (['bill', 'edit', 'pay'].contains(op))
            'amount': minor(cmd['amount'], ring['currency']),
          if (op == 'bill' || op == 'edit')
            'title': (cmd['title'] as String).trim(),
          if (op == 'bill')
            'people': [
              for (final m in rows(ring['members']))
                if (m['active']) m['uid'],
            ],
          if (op == 'pay') 'to': cmd['to'],
          if (cmd['target'] != null) 'target': cmd['target'],
          if (cmd['base'] != null) 'base': cmd['base'],
        };
        SharedLedger.replay(room).apply(event, me);
        room['outbox'].add(event);
        try {
          await _save();
        } catch (_) {
          room['outbox'].removeLast();
          rethrow;
        }
        status = 'Saved on device · Pending sync';
      }
    }
    wake();
  }

  // Register a digest through the original authenticated connection. The
  // independent destination credential never goes through the old provider.
  Future<void> _prepare(String url) async {
    final active = rooms.where((r) => r['status'] == 'active');
    if (relay is! SupabaseRelay || !validGateway(url) || active.isEmpty) {
      throw const FormatException('Enter the HTTPS origin of your new relay.');
    }
    if (rooms.any(
      (r) =>
          r['status'] == 'waiting' ||
          r['invite'] != null ||
          r['staged'] != null ||
          r['outbox'].isNotEmpty,
    )) {
      throw const FormatException(
        'Sync pending bills and finish or cancel invitations first.',
      );
    }
    await _connect();
    final token = data['move']?['url'] == url
        ? data['move']['token'] as String
        : transferSecret();
    final reply = await relay.call('sm_groups', {
      'gid': active.first['gid'],
      'op': 'prepare',
      'destination': url,
      'digest': transferDigest(token),
    });
    if (reply['prepared'] != true) {
      throw const FormatException('Check the source migration schema.');
    }
    data['move'] = {'url': url, 'token': token};
    status = 'Device prepared · Keep using this vault';
  }

  Future<void> _activate() async {
    final move = data['move'];
    if (move == null || (_awaitingMove && project != move['url'])) {
      throw const FormatException('Prepare this device before switching.');
    }
    final target = PostgresRelay(move['url']);
    try {
      final id = await target.connect(move['token'], (_) {}, wake);
      if (id != me) throw const FormatException('Device identity changed.');
      // Never replace a working vault on an empty, stale or unrelated server.
      for (final room in rooms) {
        if (room['status'] == 'unavailable') continue;
        final check = await target.call('sm_sync', {
          'gid': room['gid'],
          'revision': room['revision'],
          'cursor': room['cursor'],
          'push': [],
        });
        if (room['status'] != 'active' ||
            check['status'] != 'active' ||
            check['owner'] != room['owner'] ||
            check['revision'] < room['revision'] ||
            check['head'] < room['cursor'] ||
            room['staged'] != null ||
            room['invite'] != null) {
          throw const FormatException(
            'Check the migration and existing memberships.',
          );
        }
      }
      if (_closed) throw StateError('Locked');
      final next = _copy(data)
        ..remove('move')
        ..['project'] = target.url
        ..['session'] = move['token'];
      final snapshot = jsonEncode(next);
      await persist(snapshot);
      if (_closed) throw StateError('Locked');
      relay.close();
      relay = target;
      project = target.url;
      data
        ..clear()
        ..addAll(next);
      _saved = snapshot;
      _connected = true;
      status = 'Connected to self-hosted relay';
      wake();
    } catch (_) {
      target.close();
      rethrow;
    }
  }

  Future<void> _enrol(RowData cmd) async {
    final name = (cmd['name'] as String).trim();
    if (name.isEmpty || name.length > 40) {
      throw const FormatException('Enter a display name.');
    }
    final person = {
      'uid': me,
      'name': name,
      'active': true,
      'key': await deviceKey(data['seed']),
    };
    final room = <String, dynamic>{
      'me': me,
      'history': [],
      'outbox': [],
      'cursor': 0,
      'rejected': 0,
    };
    if (cmd['op'] == 'create') {
      final gid = uid();
      final title = (cmd['title'] as String).trim();
      if (title.isEmpty ||
          title.length > 64 ||
          !currencies.contains(cmd['currency'])) {
        throw const FormatException('Check the group name and currency.');
      }
      room.addAll({
        'gid': gid,
        'owner': me,
        'revision': 1,
        'status': 'active',
        'wraps': <String, dynamic>{},
        'ring': {
          'title': title,
          'currency': cmd['currency'],
          'members': [person],
          'keys': [secret()],
        },
      });
      await relay.call('sm_groups', {'op': 'create', 'gid': gid});
      data['rooms'].add(room);
      return;
    }
    final fields = (cmd['code'] as String).trim().split('.');
    if (fields.length != 5 ||
        fields[0] != 'SM1' ||
        fields[1] != invitationScope(project) ||
        fields[3].length != 44 ||
        fields[4].length != 44) {
      throw const FormatException('Check the invite and sync project.');
    }
    final gid = fields[2];
    if (rooms.any((r) => r['gid'] == gid && r['status'] != 'unavailable')) {
      throw const FormatException('Already joined or pending.');
    }
    final seed = secret();
    final wrapping = await memberKey(seed, fields[4], gid, me);
    final public = await invitePublic(seed);
    final proof = await seal(wrapping, 'join/$gid/$me', person);
    room.addAll({
      'gid': gid,
      'status': 'waiting',
      'check': await verificationCode(wrapping, person['key'] as String),
      'wrap': wrapping,
      'revision': 0,
    });
    data['rooms'].removeWhere((r) => r['gid'] == gid);
    data['rooms'].add(room);
    await _save();
    try {
      await relay.call('sm_groups', {
        'op': 'join',
        'gid': gid,
        'token': fields[3],
        'proof': '$public.$proof',
      });
    } finally {
      wake();
    }
  }

  Future<void> _manage(RowData room, RowData cmd) async {
    if (room['staged'] != null) {
      throw const FormatException('Refresh membership before trying again.');
    }
    if (room['owner'] != me) {
      throw const FormatException('Only the owner can manage the group.');
    }
    final String gid = room['gid'], op = cmd['op'];
    final request = <String, dynamic>{
      'op': op,
      'gid': gid,
      'revision': room['revision'],
    };
    if (op == 'invite' || op == 'cancel') {
      final token = secret(), seed = secret();
      final key = await invitePublic(seed);
      await relay.call('sm_groups', {
        ...request,
        if (op == 'invite') 'token': token,
      });
      _clearInvite(room);
      if (op == 'invite') {
        room['inviteSeed'] = seed;
        room['invite'] = 'SM1.${invitationScope(project)}.$gid.$token.$key';
      }
      return;
    }
    final String target = cmd['member'];
    final ring = _copy(room['ring']), wraps = _copy(room['wraps']);
    final members = rows(ring['members']);
    if (op == 'approve') {
      if (room['candidate']?['uid'] != target ||
          room['check'] != cmd['check']) {
        throw const FormatException('Check the request again.');
      }
      final prior = members.where((m) => m['uid'] == target).firstOrNull;
      if (prior != null && prior['key'] != room['candidate']['key']) {
        throw const FormatException('Device key mismatch.');
      }
      members.removeWhere((m) => m['uid'] == target);
      members.add(room['candidate']);
      wraps[target] = room['candidateKey'];
    } else {
      members.firstWhere((m) => m['uid'] == target)['active'] = false;
      wraps.remove(target);
      ring['keys'].add(secret());
    }
    final int next = room['revision'] + 1;
    final boxes = <String, String>{};
    for (final member in wraps.keys) {
      boxes[member] = await seal(
        wraps[member],
        'keys/$gid/$member/$next',
        ring,
      );
    }
    // Keep a journal for retries if a successful response gets lost.
    room['staged'] = {'ring': ring, 'wraps': wraps, 'revision': next};
    await _save();
    try {
      await relay.call('sm_groups', {
        ...request,
        'member': target,
        'boxes': boxes,
      });
    } finally {
      wake();
    }
    _finish(room, next);
  }

  void _clearInvite(RowData r) {
    for (final field in [
      'candidate',
      'candidateKey',
      'invite',
      'inviteSeed',
      'check',
    ]) {
      r.remove(field);
    }
  }

  void _finish(RowData room, int revision) {
    if (room['staged']?['revision'] == revision) {
      room.addAll(room.remove('staged'));
      _clearInvite(room);
    }
  }

  Future<void> _exchange(RowData room) async {
    final String gid = room['gid'];
    while (!_closed) {
      final int rev = room['revision'];
      final List keys = room['ring']?['keys'] ?? [];
      final push = [
        for (final e in rows(room['outbox']).take(16))
          await pack(data['seed'], keys.last, gid, keys.length, me, e),
      ];
      final reply = await relay.call('sm_sync', {
        'gid': gid,
        'cursor': room['cursor'],
        'revision': rev,
        'push': push,
      });
      if (reply['status'] != 'active') {
        room['status'] = reply['status'];
        if (room['status'] == 'unavailable') {
          room.remove('wrap');
          room.remove('ring');
          room.remove('history');
        }
        return;
      }
      final int revision = reply['revision'];
      if (revision < rev || reply['head'] < room['cursor']) {
        throw const FormatException('Stale ledger.');
      }
      if (room['owner'] == me) {
        _finish(room, revision);
        if (rev == revision) room.remove('staged');
        if (room['revision'] != revision) {
          throw const FormatException('Check owner keys.');
        }
        room.remove('candidate');
        final candidate = reply['candidate'];
        if (candidate != null && room['invite'] != null) {
          final proof = (reply['proof'] as String).split('.');
          final wrapping = await memberKey(
            room['inviteSeed'],
            proof.first,
            gid,
            candidate,
          );
          final person = await unseal(
            wrapping,
            'join/$gid/$candidate',
            proof.last,
          );
          if (person['uid'] != candidate ||
              person['name'] is! String ||
              person['name'].length > 40 ||
              person['active'] != true ||
              base64Decode(person['key']).length != 32) {
            throw const FormatException('Invalid request.');
          }
          room['candidate'] = {
            'uid': candidate,
            'name': person['name'],
            'key': person['key'],
            'active': true,
          };
          room['candidateKey'] = wrapping;
          room['check'] = await verificationCode(wrapping, person['key']);
        }
      } else if (revision != rev) {
        final ring = await unseal(
          room['wrap'],
          'keys/$gid/$me/$revision',
          reply['box'],
        );
        if (ring['keys'].length != reply['epoch'] ||
            !currencies.contains(ring['currency'])) {
          throw const FormatException('Invalid membership.');
        }
        room.addAll({
          'ring': ring,
          'revision': revision,
          'owner': reply['owner'],
        });
      }
      room['status'] = 'active';
      final ring = room['ring'];
      final members = rows(ring['members']);
      for (final record in rows(reply['events'])) {
        if (record['seq'] != room['cursor'] + 1) {
          throw const FormatException('Missing changes.');
        }
        try {
          final actor = record['actor'];
          final key = members.firstWhere((m) => m['uid'] == actor)['key'];
          final event = await unpack(
            key,
            ring['keys'][record['epoch'] - 1],
            gid,
            record,
          );
          room['history'].add({'actor': actor, 'event': event});
          if (actor == me) {
            room['outbox'].removeWhere((e) => e['id'] == record['eid']);
          }
        } catch (_) {
          room['rejected']++;
        }
        room['cursor'] = record['seq'];
      }
      await _save();
      if (room['cursor'] == reply['head']) {
        if (room['outbox'].isEmpty) break;
        if (rev == revision && reply['events'].isEmpty) {
          throw const FormatException('Awaiting confirmation.');
        }
      }
    }
  }

  RowData view() => {
    'provider': relay is PostgresRelay ? 'Self-hosted' : 'Supabase',
    'destination': data['move']?['url'],
    'awaitingMove': _awaitingMove,
    'canPrepare':
        relay is SupabaseRelay && rooms.any((r) => r['status'] == 'active'),
    'status': status,
    'me': data['me'],
    'rooms': [for (final r in rooms) _viewRoom(r)],
  };
  RowData _viewRoom(RowData r) {
    final base = {
      'gid': r['gid'],
      'status': r['status'],
      'pending': r['outbox'].length,
      'check': r['check'],
    };
    if (r['ring'] == null || r['status'] != 'active') return base;
    final ledger = SharedLedger.replay(r);
    final ring = r['ring'];
    return {
      ...base,
      'admin': r['owner'] == me,
      'invite': r['invite'],
      'candidate': r['candidate'],
      'currency': ring['currency'],
      'title': ring['title'],
      'conflicts': ledger.conflicts + r['rejected'],
      'members': [
        for (final m in ledger.members)
          {
            'uid': m['uid'],
            'name': m['name'],
            'active': m['active'],
            'net': ledger.net[m['uid']],
            'balance': money(ledger.net[m['uid']]!.abs(), ring['currency']),
          },
      ],
      'entries': [
        for (final b in ledger.bills.values.toList().reversed)
          {
            ...b,
            'cash': money(b['amount'], ring['currency']),
            'decimal': decimal(b['amount'], ring['currency']),
          },
      ],
    };
  }
}
