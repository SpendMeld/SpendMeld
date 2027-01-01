part of 'home.dart';

extension _Settings on _HomeState {
  Widget settingRow(
    IconData icon,
    String label,
    String hint,
    VoidCallback tap, {
    bool destructive = false,
  }) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      leading: settingIcon(icon, destructive: destructive),
      title: Text(
        label,
        style: TextStyle(
          fontWeight: FontWeight.w600,
          color: destructive ? scheme.error : null,
        ),
      ),
      subtitle: Text(hint),
      trailing: const Icon(Icons.chevron_right, size: 20),
      onTap: tap,
    );
  }

  Widget settingIcon(IconData icon, {bool destructive = false}) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: destructive ? scheme.errorContainer : scheme.primaryContainer,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Icon(
        icon,
        size: 20,
        color: destructive
            ? scheme.onErrorContainer
            : scheme.onPrimaryContainer,
      ),
    );
  }

  Widget settingGroup(List<Widget> children) => Card(
    clipBehavior: Clip.antiAlias,
    shape: RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(20),
      side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
    ),
    child: Column(
      children: [
        for (final (i, child) in children.indexed) ...[
          if (i > 0) const Divider(indent: 68, height: 1),
          child,
        ],
      ],
    ),
  );
  List<Widget> settings() => [
    Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(colors: [Color(0xff39328d), indigo]),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: mint,
            foregroundColor: Color(0xff24214e),
            child: Text(
              (db.user['name'] as String).characters.firstOrNull
                      ?.toUpperCase() ??
                  '?',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 21),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  db.user['name'],
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                    fontSize: 21,
                  ),
                ),
                if ((db.user['email'] ?? '') != '')
                  Text(
                    db.user['email'],
                    style: const TextStyle(color: Colors.white),
                  ),
                Text(
                  db.api?.origin.origin ?? 'Offline · This device',
                  style: const TextStyle(color: mint),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
    heading('Profile and preferences'),
    settingGroup([
      ExpansionTile(
        leading: settingIcon(Icons.badge_outlined),
        title: const Text('Account ID'),
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: SelectableText(db.me),
          ),
        ],
      ),

      settingRow(
        Icons.edit_outlined,
        'Edit display name',
        'Shown on your ledger and new payment requests',
        () => run(rename),
      ),
      settingRow(Icons.currency_exchange, 'Ledger currency', c, chooseCurrency),
      SwitchListTile(
        secondary: settingIcon(Icons.dark_mode_outlined),
        title: const Text('Dark theme'),
        value: Theme.of(context).brightness == Brightness.dark,
        onChanged: widget.theme,
      ),
      settingRow(
        Icons.swap_horiz,
        'Switch workspace',
        'Lock and choose offline or a shared server',
        widget.lock,
      ),
    ]),
    heading('Bank messages'),
    settingGroup([
      settingRow(
        Icons.sms_outlined,
        'SMS expense review',
        sms.supported
            ? 'Automatic import and pending INR entries'
            : 'Paste an INR bank alert and review pending entries',
        () => checkSms(settings: true),
      ),
    ]),
    heading('Security'),
    settingGroup([
      settingRow(
        Icons.password,
        db.online ? 'Change account password' : 'Change vault passphrase',
        db.online
            ? 'Email sign-in • ends other sessions'
            : 'Keep your existing entries and budgets',
        () => run(() => changePassword(false), refresh: false),
      ),
      settingRow(
        Icons.credit_card,
        'Change card password',
        'Protect CC Manager on this device',
        () => run(() => changePassword(true), refresh: false),
      ),
      settingRow(
        Icons.lock_outline,
        'Lock now',
        'Automatic after 5 minutes of inactivity',
        widget.lock,
      ),
    ]),
    heading('Privacy and data'),
    if (!db.online)
      settingGroup([
        settingRow(
          Icons.group_outlined,
          'Encrypted groups',
          'Optional sync for shared bills',
          () => run(openShared, refresh: false),
        ),
      ]),
    settingGroup([
      if (!db.online)
        settingRow(
          Icons.enhanced_encryption_outlined,
          'Export encrypted ledger',
          'Excludes card locker and encrypted groups',
          () => run(() async {
            final bytes = Uint8List.fromList(await db.vault!.personalExport());
            if (mounted) {
              await shareBytes(
                context,
                bytes,
                'SpendMeld-${day(DateTime.now())}.outlay',
                'application/octet-stream',
              );
            }
          }, refresh: false),
        )
      else ...[
        if (db.user['canManageBackups'] == true)
          settingRow(
            Icons.backup,
            'Database backups',
            'Worker status, schedule and manual run',
            () => run(backup, refresh: false),
          ),
        settingRow(
          Icons.phone_android,
          'Manage phone',
          'Link or remove a verified number',
          () => run(phone),
        ),
        settingRow(
          Icons.logout,
          'Sign out of this device',
          'Revoke the current session',
          () => run(() async {
            await db.call('/logout', {});
            if (mounted) widget.lock();
          }, refresh: false),
        ),
        settingRow(
          Icons.privacy_tip_outlined,
          'Server privacy information',
          db.api!.origin.host,
          () => run(() async {
            await launchUrl(
              db.api!.origin.resolve('/privacy'),
              mode: LaunchMode.externalApplication,
            );
          }, refresh: false),
        ),
        settingRow(
          Icons.logout,
          'Sign out everywhere',
          'Revoke all active sessions',
          () => run(() async {
            if (await ask(
                  context,
                  'Revoke all sessions?',
                  [],
                  submit: 'Sign out',
                ) !=
                null) {
              await db.call('/logout', {'all': true});
              if (mounted) widget.lock();
            }
          }, refresh: false),
        ),
      ],
    ]),
    heading('Permanent actions'),
    settingGroup([
      settingRow(
        Icons.delete_outline,
        db.online ? 'Delete account' : 'Erase offline data',
        'Permanent · includes this local card locker',
        () => run(erase, refresh: false),
        destructive: true,
      ),
    ]),
    TextButton(
      onPressed: () => showLicensePage(
        context: context,
        applicationName: 'SpendMeld',
        applicationVersion: '0.5.0',
      ),
      child: const Text('Open-source licenses'),
    ),
  ];

  Future<void> rename() async {
    final saved = await openAccount<bool>(
      context,
      AccountMode.profile,
      name: db.user['name'],
      email: db.user['email'],
      server: db.api?.origin.origin,
      submit: (d) async {
        if (db.online) {
          await db.call('/account/profile', d);
        } else {
          final v = db.vault!;
          final next = jsonDecode(jsonEncode(v.state)) as RowData;
          for (final b in [next, ...(next['ledgers'] as Map).values]) {
            b['user']['name'] = d['name'];
            for (final g in rows(b['groups'])) {
              for (final m in rows(g['members'])) {
                if (m['uid'] == db.me) m['name'] = d['name'];
              }
            }
          }
          await v.save(next);
        }
        db.user['name'] = d['name'];
        return true;
      },
    );
    if (saved == true && mounted) message(context, 'Profile updated.');
  }

  Future<void> changePassword(bool card) async {
    final file = card ? await privateFile(cardName) : db.vault?.file;
    if (card && !await file!.exists()) {
      throw const FormatException('Create a card locker in More first.');
    }
    if (!mounted) return;
    final d = await ask(
      context,
      card ? 'Change card password' : 'Change password',
      const [
        Field('current', 'Current password', secret: true, max: 128),
        Field('next', 'New password', secret: true, max: 128),
        Field('confirm', 'Confirm new password', secret: true, max: 128),
      ],
      hint: file == null
          ? 'Use 12–128 characters. For Google or phone accounts use your provider.'
          : 'Use 12–128 characters. Keep your current password for older backups. Forgotten passwords cannot be recovered.',
      submit: 'Change password',
    );
    if (d == null) return;
    if (d['next'] != d['confirm']) {
      throw const FormatException('Passwords do not match.');
    }
    if (d['next']!.trim().length < 12) {
      throw const FormatException('Use at least 12 characters.');
    }
    if (file == null) {
      await db.call('/account/password', {
        'current': d['current'],
        'next': d['next'],
      });
    } else {
      await Vault.changePassword(
        file,
        d['current']!,
        d['next']!,
        format: card ? 'cards-1' : 'outlay-2',
      );
    }
    if (!mounted) return;
    if (!card && !db.online) {
      widget.lock();
      return;
    }
    message(context, 'Password changed.');
  }
}
