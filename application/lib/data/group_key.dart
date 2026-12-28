import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../sync/codec.dart';

class GroupKey {
  static const _storage = FlutterSecureStorage();
  static String _name(String uid) => 'spendmeld.sync.$uid';
  static Future<String> read(String uid, {required bool existing}) async {
    final name = _name(uid);
    final stored = await _storage.read(key: name);
    if (stored != null) return stored;
    if (existing) {
      throw const FormatException(
        'Device key unavailable. Unlock the original device.',
      );
    }
    final key = secret();
    await _storage.write(key: name, value: key);
    if (await _storage.read(key: name) != key) {
      throw const FormatException('Secure storage unavailable.');
    }
    return key;
  }

  static Future<void> erase(String uid) => _storage.delete(key: _name(uid));
}
