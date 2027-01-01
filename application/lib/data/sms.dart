import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'money.dart';

String _digest(String input) => sha256.convert(utf8.encode(input)).toString();

RowData? parseAlert(String body, DateTime received) {
  if (body.length > 800) return null;
  final text = body.trim().replaceAll(RegExp(r'\s+'), ' ');
  bool matches(String pattern) =>
      RegExp(pattern, caseSensitive: false).hasMatch(text);
  if (matches(
    r'\b(otp|password|passcode|pin|verification|cvv|one.time|failed|declined|unsuccessful|reversed|refund\w*|pending|due|scheduled|requested|will be|not|limit|reward\w*)\b',
  )) {
    return null;
  }
  final debit = matches(r'\b(debited|spent|paid|withdrawn)\b');
  final credit = matches(r'\bcredited\b');
  if (debit == credit) return null;
  final transaction = text
      .split(RegExp(r'\b(?:avl|available|balance|bal)\b', caseSensitive: false))
      .first;
  final amounts = RegExp(
    r'(?:₹|\bINR|\bRs\.?)\s*((?:[0-9]{1,3}(?:,[0-9]{2,3})*,[0-9]{3}|[0-9]+)(?:\.[0-9]{1,2})?)(?!\d|[.,]\d)',
    caseSensitive: false,
  ).allMatches(transaction);
  if (amounts.length != 1) return null;
  int amount;
  try {
    amount = minor(amounts.first[1]!.replaceAll(',', ''), 'INR');
  } on FormatException {
    return null;
  }
  final merchant = RegExp(
    r'\b(?:at|to|from|towards)\s+([a-z][\w &.-]{1,44}?)(?=\s+(?:via|on|ref|upi|using|for|txn|avl|at)\b|[.,;:/]|\s*$)',
    caseSensitive: false,
  ).firstMatch(transaction)?[1]?.trim();
  final category = switch (text.toLowerCase()) {
    String s when s.contains('salary') && credit => 'Salary',
    String s when s.contains('zomato') || s.contains('swiggy') => 'Food',
    String s when s.contains('uber') || s.contains('ola cabs') => 'Transport',
    String s when s.contains('amazon') || s.contains('flipkart') => 'Shopping',
    _ => 'Other',
  };
  final ref = RegExp(
    r'\b(?:utr|ref(?:erence)?|txn)\s*(?:no\.?|id)?\s*[:#-]?\s*([0-9]{8,22})\b',
    caseSensitive: false,
  ).firstMatch(text)?[1];
  final suffix = RegExp(
    r'(?:x|\*){2,}(\d{4})\b',
    caseSensitive: false,
  ).firstMatch(text)?[1];
  return {
    'fingerprint': _digest(
      ref == null ? day(received) + text.toLowerCase() : '$ref|$amount|$debit',
    ),
    'requestId': uid(),
    'day': day(received),
    'kind': debit ? 'expense' : 'income',
    'title': merchant ?? (credit ? 'Bank credit' : 'Bank debit'),
    'category': category,
    'amount': amount,
    'suffix': ?suffix,
  };
}

// Device-only state. Never serialize the SMS body, sender or transaction reference.
class SmsQueue {
  static const storage = FlutterSecureStorage();
  static const channel = MethodChannel('com.spendmeld.app/bank-alerts');
  bool supported = false;
  int? _cursor;
  bool get enabled => supported && _cursor != null;

  Future<void> enable(int days) async {
    if (!supported || ![0, 7, 30].contains(days)) return;
    final start = DateTime.now().subtract(Duration(days: days));
    if (await channel.invokeMethod<bool>('authorize') != true) {
      throw const FormatException(
        'SMS access unavailable. You can paste a message instead.',
      );
    }
    _cursor = start.millisecondsSinceEpoch;
    await save();
    await sync();
  }

  Future<void> disable() async {
    _cursor = null;
    await save();
  }

  Future<void> sync() async {
    if (!enabled) return;
    final from = _cursor!;
    final until = DateTime.now().millisecondsSinceEpoch;
    if (from >= until) return;
    try {
      final alerts = await channel.invokeListMethod<dynamic>('read', {
        'from': from,
        'until': until,
      });
      if (alerts == null) {
        throw const FormatException('No response from the inbox. Try again.');
      }
      if (_cursor != from) return;
      for (final m in alerts) {
        add(m['text'], DateTime.fromMillisecondsSinceEpoch(m['at']));
      }
      _cursor = until;
      await save();
    } on PlatformException catch (error) {
      if (error.code == 'denied') {
        await disable();
        throw const FormatException(
          'SMS access was revoked. Automatic import is off.',
        );
      }
      throw const FormatException(
        'Could not read bank alerts. Try again or paste one message.',
      );
    }
  }

  final String key;
  SmsQueue(String workspace) : key = 'sms_${_digest(workspace)}';
  List<RowData> drafts = [];
  Map<String, int> seen = {};

  Future<void> load() async {
    final state = jsonDecode(await storage.read(key: key) ?? '{}') as RowData;
    try {
      supported = await channel.invokeMethod<bool>('supported') ?? false;
    } on MissingPluginException {
      supported = false;
    }
    // Old 'since' cursors never constitute consent for this version.
    _cursor = supported ? state['bankImportFrom'] as int? : null;
    drafts = rows(state['drafts'] ?? []).toList();
    seen = Map<String, int>.from(state['seen'] ?? {});
    final cutoff = DateTime.now()
        .subtract(const Duration(days: 31))
        .millisecondsSinceEpoch;
    seen.removeWhere((_, time) => time < cutoff);
    if (state.containsKey('since') ||
        (!supported && state.containsKey('bankImportFrom'))) {
      await _write();
    }
  }

  Future<void> _write() => storage.write(
    key: key,
    value: jsonEncode({
      'drafts': drafts,
      'seen': seen,
      'bankImportFrom': ?_cursor,
    }),
  );

  Future<void> save() async {
    try {
      await _write();
    } catch (_) {
      await load();
      rethrow;
    }
  }

  bool add(String body, DateTime at) {
    final draft = parseAlert(body, at);
    if (draft == null) return false;
    final String id = draft['fingerprint'];
    if (seen.containsKey(id) || drafts.any((e) => e['fingerprint'] == id)) {
      return false;
    }
    drafts.insert(0, draft);
    return true;
  }

  Future<void> resolve(RowData draft) async {
    seen[draft['fingerprint']] = DateTime.now().millisecondsSinceEpoch;
    drafts.remove(draft);
    await save();
  }
}
