import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';

import '../data/money.dart';

final _secure = Random.secure();
String secret() => base64Encode(List.generate(32, (_) => _secure.nextInt(256)));
final _sign = Ed25519();
final _dh = X25519();
final _aes = AesGcm.with256bits();

Future<String> deviceKey(String seed) async {
  final pair = await _sign.newKeyPairFromSeed(base64Decode(seed));
  return base64Encode((await pair.extractPublicKey()).bytes);
}

Future<String> invitePublic(String seed) async {
  final pair = await _dh.newKeyPairFromSeed(base64Decode(seed));
  return base64Encode((await pair.extractPublicKey()).bytes);
}

Future<String> memberKey(
  String seed,
  String other,
  String group,
  String member,
) async {
  final bytes = base64Decode(other);
  if (bytes.length != 32) throw const FormatException('Invalid invitation.');
  final shared = await _dh.sharedSecretKey(
    keyPair: await _dh.newKeyPairFromSeed(base64Decode(seed)),
    remotePublicKey: SimplePublicKey(bytes, type: KeyPairType.x25519),
  );
  if ((await shared.extractBytes()).every((b) => b == 0)) {
    throw const FormatException('Invalid invitation.');
  }
  final key = await Hkdf(hmac: Hmac.sha256(), outputLength: 32).deriveKey(
    secretKey: shared,
    nonce: utf8.encode('SpendMeld/1/$group'),
    info: utf8.encode('member/$member'),
  );
  return base64Encode(await key.extractBytes());
}

Future<String> verificationCode(String key, String signer) async {
  final mac = await Hmac.sha256().calculateMac(
    utf8.encode('verify/$signer'),
    secretKey: SecretKey(base64Decode(key)),
  );
  return mac.bytes
      .take(5)
      .map((b) => b.toRadixString(16).padLeft(2, '0'))
      .join()
      .toUpperCase();
}

Future<String> seal(String key, String context, RowData data) async {
  final box = await _aes.encrypt(
    utf8.encode(jsonEncode(data)),
    secretKey: SecretKey(base64Decode(key)),
    aad: utf8.encode('SpendMeld/1/$context'),
  );
  return base64Encode(box.concatenation());
}

Future<RowData> unseal(String key, String context, String text) async {
  final box = SecretBox.fromConcatenation(
    base64Decode(text),
    nonceLength: 12,
    macLength: 16,
  );
  final clear = await _aes.decrypt(
    box,
    secretKey: SecretKey(base64Decode(key)),
    aad: utf8.encode('SpendMeld/1/$context'),
  );
  return jsonDecode(utf8.decode(clear)) as RowData;
}

Future<RowData> pack(
  String seed,
  String key,
  String gid,
  int epoch,
  String actor,
  RowData event,
) async {
  final context = 'event/$gid/$epoch/$actor/${event["id"]}';
  final body = await seal(key, context, event);
  final signature = await _sign.sign(
    utf8.encode('$context/$body'),
    keyPair: await _sign.newKeyPairFromSeed(base64Decode(seed)),
  );
  return {
    'id': event['id'],
    'payload': '${base64Encode(signature.bytes)}.$body',
  };
}

Future<RowData> unpack(
  String signer,
  String key,
  String gid,
  RowData record,
) async {
  final context =
      'event/$gid/${record["epoch"]}/${record["actor"]}/${record["eid"]}';
  final parts = (record['payload'] as String).split('.');
  if (parts.length != 2 ||
      !await _sign.verify(
        utf8.encode('$context/${parts.last}'),
        signature: Signature(
          base64Decode(parts.first),
          publicKey: SimplePublicKey(
            base64Decode(signer),
            type: KeyPairType.ed25519,
          ),
        ),
      )) {
    throw const FormatException('Invalid signature.');
  }
  final event = await unseal(key, context, parts.last);
  if (event['id'] != record['eid']) {
    throw const FormatException('Invalid record.');
  }
  return event;
}
