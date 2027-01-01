import 'package:material_ui/material_ui.dart';

import '../widgets/forms.dart';

enum AccountMode {
  createVault('Create your ledger', 'Create ledger', Icons.lock_outline),
  unlock('Welcome back', 'Unlock ledger', Icons.lock_open_outlined),
  restore('Restore your backup', 'Restore ledger', Icons.restore),
  register('Create your account', 'Create account', Icons.person_add_alt),
  login('Welcome back', 'Sign in', Icons.login),
  profile('Edit profile', 'Save changes', Icons.person_outline);

  final String title, action;
  final IconData icon;
  const AccountMode(this.title, this.action, this.icon);
}

Future<T?> openAccount<T>(
  BuildContext context,
  AccountMode mode, {
  required Future<T> Function(Map<String, String>) submit,
  String? server,
  String? name,
  String? email,
}) => Navigator.of(context).push<T>(
  MaterialPageRoute<T>(
    builder: (_) => AccountPage<T>(
      mode: mode,
      submit: submit,
      server: server,
      name: name,
      email: email,
    ),
  ),
);

/// Keep the user on the form if their server or vault rejects a submission.
class AccountPage<T> extends StatefulWidget {
  final AccountMode mode;
  final Future<T> Function(Map<String, String>) submit;
  final String? server, name, email;
  const AccountPage({
    super.key,
    required this.mode,
    required this.submit,
    this.server,
    this.name,
    this.email,
  });
  @override
  State<AccountPage<T>> createState() => _AccountPageState<T>();
}

class _AccountPageState<T> extends State<AccountPage<T>> {
  final form = GlobalKey<FormState>();
  final password = TextEditingController();
  final data = <String, String>{};
  final visible = <String>{};
  late String display = widget.name ?? '';
  AccountMode get mode => widget.mode;
  bool get profile => mode == AccountMode.profile;
  bool get create =>
      mode == AccountMode.createVault || mode == AccountMode.register;
  bool get emailLogin =>
      mode == AccountMode.login || mode == AccountMode.register;
  String get credential => emailLogin ? 'Password' : 'Passphrase';
  bool saving = false;
  String? error;

  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    form.currentState!.save();
    setState(() {
      saving = true;
      error = null;
    });
    try {
      final result = await widget.submit(Map.of(data));
      if (mounted) Navigator.pop(context, result);
    } catch (e) {
      if (mounted) {
        setState(() {
          saving = false;
          error = problem(e);
        });
      }
    } finally {
      data.clear();
    }
  }

  Widget field(String key, String label, IconData icon, {bool last = false}) {
    final secret = key == 'password' || key == 'repeat';
    final email = key == 'email';
    final show = visible.contains(key);
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: TextFormField(
        key: ValueKey(key),
        controller: key == 'password' ? password : null,
        initialValue: key == 'name' ? widget.name : null,
        textCapitalization: key == 'name'
            ? TextCapitalization.words
            : TextCapitalization.none,
        keyboardType: email
            ? TextInputType.emailAddress
            : secret
            ? TextInputType.visiblePassword
            : TextInputType.name,
        textInputAction: last ? TextInputAction.done : TextInputAction.next,
        onFieldSubmitted: last ? (_) => save() : null,
        obscureText: secret && !show,
        autocorrect: false,
        enableSuggestions: !secret,
        enableIMEPersonalizedLearning: !secret,
        maxLength: secret
            ? 128
            : email
            ? 254
            : 40,
        onChanged: profile
            ? (text) => setState(() => display = text.trim())
            : null,
        decoration: InputDecoration(
          prefixIcon: Icon(icon, size: 21),
          labelText: label,
          counterText: '',
          helperText: create && key == 'password' ? '12–128 characters' : null,
          errorMaxLines: 2,
          suffixIcon: secret
              ? IconButton(
                  tooltip: show ? 'Hide $label' : 'Show $label',
                  onPressed: () => setState(() {
                    if (show) {
                      visible.remove(key);
                    } else {
                      visible.add(key);
                    }
                  }),
                  icon: Icon(
                    show
                        ? Icons.visibility_off_outlined
                        : Icons.visibility_outlined,
                    size: 21,
                  ),
                )
              : null,
        ),
        validator: (v) {
          final text = v ?? '';
          if (text.trim().isEmpty) return 'Enter your ${label.toLowerCase()}.';
          if (email &&
              !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(text.trim())) {
            return 'Enter a valid email address.';
          }
          if (key == 'password' && text.length < 12) {
            return 'Use at least 12 characters.';
          }
          if (key == 'repeat' && text != password.text) {
            return 'The two entries must match.';
          }
          return null;
        },
        onSaved: (v) {
          if (key != 'repeat') data[key] = secret ? v! : v!.trim();
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = theme.colorScheme;
    final hint = switch (mode) {
      AccountMode.createVault => 'This ledger stays on your device. Keep your passphrase safe. It cannot be recovered.',
      AccountMode.unlock =>
        'Enter your passphrase to open your private ledger.',
      AccountMode.restore =>
        'Use the passphrase you had when you created the backup.',
      AccountMode.register => 'Use your email to join this shared workspace.',
      AccountMode.login =>
        'Sign in to your workspace with your email and password.',
      AccountMode.profile =>
        'This is the name people see on new shared bills and payment requests.',
    };
    return PopScope(
      canPop: !saving,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: theme.scaffoldBackgroundColor,
          title: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.asset('assets/mark.png', width: 30),
              ),
              const SizedBox(width: 10),
              const Flexible(
                child: Text(
                  'SpendMeld',
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
        ),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 448),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(24),
                        gradient: const LinearGradient(
                          colors: [Color(0xff322782), indigo],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                      ),
                      padding: const EdgeInsets.all(22),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              CircleAvatar(
                                radius: 22,
                                backgroundColor: mint,
                                foregroundColor: const Color(0xff241d63),
                                child: profile && display.isNotEmpty
                                    ? Text(
                                        display.characters.first.toUpperCase(),
                                        style: const TextStyle(
                                          fontWeight: FontWeight.bold,
                                        ),
                                      )
                                    : Icon(mode.icon),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text(
                                  widget.server ??
                                      'Private ledger · This device',
                                  style: const TextStyle(
                                    color: mint,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 18),
                          Text(
                            mode.title,
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                              fontSize: 26,
                              letterSpacing: -.6,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            hint,
                            style: const TextStyle(
                              color: Color(0xffefedff),
                              height: 1.4,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Card(
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(22),
                        side: BorderSide(color: color.outlineVariant),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(18, 24, 18, 18),
                        child: AbsorbPointer(
                          absorbing: saving,
                          child: Form(
                            key: form,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                if (profile || create)
                                  field(
                                    'name',
                                    profile ? 'Display name' : 'Your name',
                                    Icons.person_outline,
                                    last: profile,
                                  ),
                                if (profile && (widget.email ?? '').isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 18),
                                    child: Text(
                                      'Signed in as ${widget.email}',
                                      style: TextStyle(
                                        color: color.onSurfaceVariant,
                                      ),
                                    ),
                                  ),
                                if (emailLogin)
                                  field(
                                    'email',
                                    'Email',
                                    Icons.alternate_email,
                                  ),
                                if (!profile)
                                  field(
                                    'password',
                                    credential,
                                    Icons.lock_outline,
                                    last: !create,
                                  ),
                                if (create)
                                  field(
                                    'repeat',
                                    'Confirm ${credential.toLowerCase()}',
                                    Icons.lock_outline,
                                    last: true,
                                  ),
                                if (error != null)
                                  Semantics(
                                    liveRegion: true,
                                    child: Padding(
                                      padding: const EdgeInsets.only(
                                        bottom: 12,
                                      ),
                                      child: Text(
                                        error!,
                                        style: TextStyle(color: color.error),
                                      ),
                                    ),
                                  ),
                                FilledButton.icon(
                                  onPressed: saving ? null : save,
                                  icon: Icon(
                                    profile ? Icons.check : Icons.arrow_forward,
                                  ),
                                  label: Text(
                                    saving ? 'Please wait…' : mode.action,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
