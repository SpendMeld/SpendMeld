import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/api.dart';
import '../data/vault.dart';
import '../data/ledger.dart';
import '../data/money.dart';
import '../widgets/forms.dart';
import 'account.dart';

const pass = Field('password', 'Passphrase', secret: true, max: 128);
Future<RowData?> verifyPhone(
  BuildContext context,
  Api api, {
  bool link = false,
  bool local = false,
}) async {
  final p = await ask(
    context,
    link ? 'Link phone' : 'Continue with phone',
    [
      Field(
        'phone',
        'International number',
        value: local ? '+12025550123' : '+91',
      ),
    ],
    submit: 'Send code',
    hint: local
        ? 'Use a fictional +120255501xx number. Open localhost:8025 on the computer.'
        : 'By continuing you request one verification SMS via Twilio. Carrier charges may apply.',
  );
  if (p == null) return null;
  final path = link ? '/account/phone' : '/phone';
  final ticket = await api.call('$path/start', data: p);
  if (!context.mounted) return null;
  final answer = await ask(
    context,
    'Verify number',
    [
      const Field('code', '6-digit code', max: 6, numeric: true),
      if (!link)
        const Field('name', 'Name for new account', optional: true, max: 40),
    ],
    submit: 'Verify',
    hint: local
        ? 'Read the test code at http://localhost:8025'
        : 'Enter the code you received.',
  );
  if (answer == null) return null;
  if (answer['name'] == '') answer.remove('name');
  return await api.call(
    '$path/verify',
    data: {...answer, 'challenge': ticket['challenge']},
  );
}

class Welcome extends StatefulWidget {
  final ValueChanged<Ledger> enter;
  const Welcome({required this.enter, super.key});
  @override
  State<Welcome> createState() => _WelcomeState();
}

class _WelcomeState extends State<Welcome> {
  bool online = false, busy = false;
  Api? server;
  RowData? options;
  final url = TextEditingController(
    text: const String.fromEnvironment('API_URL', defaultValue: '').isNotEmpty
        ? const String.fromEnvironment('API_URL')
        : kDebugMode
        ? (Platform.isAndroid
              ? 'http://10.0.2.2:8080'
              : 'http://localhost:8080')
        : '',
  );
  @override
  void dispose() {
    url.dispose();
    server?.close();
    super.dispose();
  }

  Future<void> run(Future<void> Function() fn) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await fn();
    } catch (e) {
      if (mounted) message(context, problem(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> local(bool restore) async {
    final file = await privateFile('ledger.bin');
    final exists = await file.exists();
    String? imported;
    if (restore) {
      if (exists) {
        throw const FormatException(
          'A vault exists here. Restore on an empty installation.',
        );
      }
      final source = await openFile();
      if (source == null) return;
      if (await source.length() > 52 * 1024 * 1024) {
        throw const FormatException('File too large.');
      }
      imported = await source.readAsString();
    }
    final create = !exists && !restore;
    if (!mounted) return;
    final vault = await openAccount<Vault>(
      context,
      create
          ? AccountMode.createVault
          : restore
          ? AccountMode.restore
          : AccountMode.unlock,
      submit: (data) async {
        final v = await Vault.open(
          file,
          data['password']!,
          initial: create ? newVault(data['name']!) : null,
          restore: imported,
        );
        if (restore) await v.save(v.state);
        return v;
      },
    );
    if (mounted && vault != null) widget.enter(Ledger.offline(vault));
  }

  Future<void> login(String kind) async {
    final api = server!;
    RowData? user;
    if (kind == 'phone') {
      user = await verifyPhone(
        context,
        api,
        local: options!['phone'] == 'local',
      );
    } else if (kind == 'google') {
      final verifier = randomBytes(32)
          .map((v) => v.toRadixString(16).padLeft(2, '0'))
          .join();
      final challenge = sha256.convert(utf8.encode(verifier));
      if (!await launchUrl(
        api.origin.resolve('/api/google/start?device=$challenge'),
        mode: LaunchMode.externalApplication,
      )) {
        throw const FormatException('Cannot open browser.');
      }
      if (!mounted) return;
      final d = await ask(
        context,
        'Finish Google login',
        [const Field('code', 'One-time browser code', max: 43, secret: true)],
        hint: 'Paste the code from your browser within two minutes.',
        submit: 'Sign in',
      );
      if (d != null) {
        user = await api.call(
          '/google/mobile',
          data: {...d, 'verifier': verifier},
        );
      }
    } else {
      final register = kind == 'register';
      user = await openAccount<RowData>(
        context,
        register ? AccountMode.register : AccountMode.login,
        server: api.origin.origin,
        submit: (data) async => await api.call('/$kind', data: data) as RowData,
      );
    }
    if (mounted && user != null) {
      server = null;
      widget.enter(Ledger.connected(api, user));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(26),
                    gradient: const LinearGradient(
                      colors: [Color(0xff302783), indigo],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                  ),
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.asset('assets/mark.png', width: 42),
                          ),
                          const SizedBox(width: 12),
                          const Flexible(
                            child: Text(
                              'SpendMeld',
                              style: TextStyle(
                                fontSize: 23,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 32),
                      Text(
                        online
                            ? 'Your shared workspace'
                            : 'Your private ledger',
                        style: const TextStyle(
                          fontSize: 26,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                          letterSpacing: -.6,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        online
                            ? 'Use the same workspace as your friends to share expenses and settle up.'
                            : 'Track spending in a private, encrypted ledger on this phone.',
                        style: const TextStyle(
                          color: Colors.white,
                          height: 1.5,
                        ),
                      ),
                      const SizedBox(height: 18),
                      Row(
                        children: [
                          Icon(
                            online ? Icons.people_outline : Icons.lock_outline,
                            color: mint,
                            size: 19,
                          ),
                          const SizedBox(width: 8),
                          Flexible(
                            child: Text(
                              online ? 'Shared workspace' : 'Works offline',
                              style: const TextStyle(
                                color: mint,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                Card(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: SwitchListTile(
                    secondary: Icon(
                      online ? Icons.cloud_done_outlined : Icons.cloud_outlined,
                    ),
                    title: const Text(
                      'Use remote database',
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      online
                          ? 'Connected mode • Internet required'
                          : 'Turn on to join friends and split bills',
                    ),
                    value: online,
                    onChanged: busy
                        ? null
                        : (v) => setState(() {
                            online = v;
                            options = null;
                            server?.close();
                            server = null;
                          }),
                  ),
                ),
                const SizedBox(height: 16),
                if (busy)
                  const LinearProgressIndicator()
                else if (!online) ...[
                  FilledButton(
                    onPressed: () => run(() => local(false)),
                    child: const Text('Continue offline'),
                  ),
                  TextButton(
                    onPressed: () => run(() => local(true)),
                    child: const Text('Restore encrypted backup'),
                  ),
                ] else if (options == null) ...[
                  TextField(
                    controller: url,
                    keyboardType: TextInputType.url,
                    autocorrect: false,
                    decoration: const InputDecoration(
                      labelText: 'SpendMeld server',
                      hintText: 'https://money.example.com',
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: () => run(() async {
                      server?.close();
                      server = Api(url.text);
                      final data = await server!.call('/options');
                      if (data is! RowData || data['workspace'] == null) {
                        throw const FormatException('Check server URL.');
                      }
                      options = data;
                    }),
                    child: const Text('Connect'),
                  ),
                ] else ...[
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.dns_outlined),
                      title: Text(server!.origin.origin),
                      subtitle: const Text('Connected workspace'),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (options!['google'] == true)
                    FilledButton(
                      onPressed: () => run(() => login('google')),
                      child: const Text('Continue with Google'),
                    ),
                  if (options!['phone'] != 'off')
                    FilledButton(
                      onPressed: () => run(() => login('phone')),
                      child: const Text('Continue with phone'),
                    ),
                  if (options!['passwords'] == true)
                    FilledButton.icon(
                      icon: const Icon(Icons.alternate_email),
                      onPressed: () => run(() => login('login')),
                      label: const Text('Sign in with email'),
                    ),
                  if (options!['registration'] == true)
                    Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.person_add_alt),
                        onPressed: () => run(() => login('register')),
                        label: const Text('Create account'),
                      ),
                    ),
                  if (options!['google'] != true &&
                      options!['phone'] == 'off' &&
                      options!['passwords'] != true)
                    const Text('The server has no login provider configured.'),
                  TextButton(
                    onPressed: () => setState(() => options = null),
                    child: const Text('Change server'),
                  ),
                ],
                const SizedBox(height: 16),
                const Text(
                  'Switching workspaces never moves or merges your data.',
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
