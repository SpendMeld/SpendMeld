import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:flutter/services.dart' show MethodChannel;
import 'package:path_provider/path_provider.dart';

import 'money.dart';

List<int> randomBytes(int size) {
  final rng = Random.secure();
  return List.generate(size, (_) => rng.nextInt(256));
}

Future<File> privateFile(String name) async =>
    File('${(await getApplicationSupportDirectory()).path}/$name');
Future<List<int>> derive(String password, List<int> salt) async {
  if (password.length < 12 || password.length > 128) {
    throw const FormatException('Use a passphrase of 12–128 characters.');
  }
  return Isolate.run(() async {
    final key = await Pbkdf2(
      macAlgorithm: Hmac.sha256(),
      iterations: 600000,
      bits: 256,
    ).deriveKey(secretKey: SecretKey(utf8.encode(password)), nonce: salt);
    return key.extractBytes();
  });
}

// The earlier Web Crypto export placed the GCM tag after the ciphertext.
class Vault {
  final File file;
  final List<int> _salt;
  final SecretKey _key;
  final String format;
  RowData state;
  Vault._(this.file, this._salt, this._key, this.format, this.state);
  static Future<Vault> open(
    File file,
    String pass, {
    RowData? initial,
    String? restore,
    String format = 'outlay-2',
  }) async {
    final exists = await file.exists();
    if (exists && (restore != null || initial != null)) {
      throw const FormatException('A vault already exists. Unlock it first.');
    }
    if (initial != null) {
      final salt = randomBytes(16);
      final v = Vault._(
        file,
        salt,
        SecretKey(await derive(pass, salt)),
        format,
        initial,
      );
      await v.save(initial);
      return v;
    }
    final raw = restore ?? await file.readAsString();
    if (raw.length > 52 * 1024 * 1024) {
      throw const FormatException('File too large.');
    }
    try {
      final box = jsonDecode(raw);
      final salt = base64Decode(box['salt']),
          iv = base64Decode(box['iv']),
          data = base64Decode(box['body']);
      if (box['format'] != format ||
          salt.length != 16 ||
          iv.length != 12 ||
          data.length < 16) {
        throw const FormatException();
      }
      final key = SecretKey(await derive(pass, salt));
      final bytes = await AesGcm.with256bits().decrypt(
        SecretBox(
          data.sublist(0, data.length - 16),
          nonce: iv,
          mac: Mac(data.sublist(data.length - 16)),
        ),
        secretKey: key,
      );
      final value = jsonDecode(utf8.decode(bytes)) as RowData;
      if (format == 'outlay-2') {
        if (restore != null) value.remove('sync');
        value['ledgers'] ??= <String, dynamic>{};
        for (final b in [value, ...(value['ledgers'] as Map).values]) {
          if (b['user']['id'] != value['user']['id'] ||
              b['user']['name'] is! String) {
            throw const FormatException();
          }
          for (final field in [
            'entries',
            'wallets',
            'transfers',
            'groups',
            'budgets',
            'rules',
            'templates',
          ]) {
            if (b[field] is! List) throw const FormatException();
          }
          for (final e in rows(b['entries'])) {
            if (e['amount'] is! int ||
                e['amount'] <= 0 ||
                e['amount'] > 99999999999 ||
                day(DateTime.parse(e['day'])) != e['day']) {
              throw const FormatException();
            }
          }
        }
      }
      return Vault._(file, salt, key, format, value);
    } catch (_) {
      throw const FormatException('Check the passphrase and encrypted file.');
    }
  }

  // Re-open the on-disk snapshot so a failed password check never writes.
  // Discard this session after replacement. Old exports retain their own keys.
  static Future<void> changePassword(
    File file,
    String current,
    String next, {
    String format = 'outlay-2',
  }) async {
    if (current == next) {
      throw const FormatException('Choose a different passphrase.');
    }
    final original = await file.readAsString();
    final opened = await open(file, current, format: format);
    final salt = randomBytes(16);
    final replacement = Vault._(
      file,
      salt,
      SecretKey(await derive(next, salt)),
      format,
      opened.state,
    );
    if (await file.readAsString() != original) {
      throw const FormatException('Data changed. Unlock again and retry.');
    }
    await replacement.save(opened.state);
  }

  // Personal exports never carry the anonymous session, keys or group queue.
  Future<List<int>> personalExport() async {
    if (!state.containsKey('sync')) return file.readAsBytes();
    final personal = {...state}..remove('sync');
    return utf8.encode(await _encode(personal));
  }

  Future<String> _encode(RowData next) async {
    final box = await AesGcm.with256bits().encrypt(
      utf8.encode(jsonEncode(next)),
      secretKey: _key,
      nonce: randomBytes(12),
    );
    final encoded = jsonEncode({
      'format': format,
      'salt': base64Encode(_salt),
      'iv': base64Encode(box.nonce),
      'body': base64Encode([...box.cipherText, ...box.mac.bytes]),
    });
    if (encoded.length > 52 * 1024 * 1024) {
      throw const FormatException('Vault is full. Export a backup.');
    }
    return encoded;
  }

  Future<void> save(RowData next) async {
    final encoded = await _encode(next);
    final temp = File('${file.path}.tmp');
    await temp.writeAsString(encoded, flush: true);
    if (Platform.isIOS && format == 'cards-1') {
      try {
        await const MethodChannel('com.spendmeld.app/locker')
            .invokeMethod<void>('protect', temp.uri.pathSegments.last);
      } catch (_) {
        await temp.delete();
        rethrow;
      }
    }
    await temp.rename(file.path);
    state = next;
  }
}
