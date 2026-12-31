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
    r'\b(otp|password|pin|verification|cvv|one.time|failed|declined|unsuccessful|reversed|refund\w*|pending|due|scheduled|requested|will be|not|limit|reward\w*)\b',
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
  static const channel = MethodChannel('com.spendmeld.app/sms');
  final String key;
  SmsQueue(String workspace) : key = 'sms_${_digest(workspace)}';
  int? since;
  List<RowData> drafts = [];
  Map<String, int> seen = {};
  bool get enabled => since != null;

  Future<void> load() async {
    final state = jsonDecode(await storage.read(key: key) ?? '{}') as RowData;
    since = state['since'];
    drafts = rows(state['drafts'] ?? []).toList();
    seen = Map<String, int>.from(state['seen'] ?? {});
  }

  Future<void> save() async {
    try {
      await storage.write(
        key: key,
        value: jsonEncode({'since': since, 'drafts': drafts, 'seen': seen}),
      );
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

  Future<void> scan() async {
    if (!enabled) return;
    final now = DateTime.now();
    final cutoff = now
        .subtract(const Duration(days: 31))
        .millisecondsSinceEpoch;
    final messages = await channel.invokeListMethod<dynamic>('scan', since);
    for (final m in messages ?? []) {
      add(m['text'], DateTime.fromMillisecondsSinceEpoch(m['time']));
    }
    since = now.millisecondsSinceEpoch;
    seen.removeWhere((_, time) => time < cutoff);
    await save();
  }
}
