part of 'home.dart';

extension _Settings on _HomeState {
  List<Widget> settings() => [
    Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(colors: [Color(0xff362d91), indigo]),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.account_circle_outlined, color: mint, size: 38),
          const SizedBox(height: 12),
          Text(
            db.user['name'],
            style: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.w700,
              fontSize: 23,
            ),
          ),
          if ((db.user['email'] ?? '') != '')
            Text(db.user['email'], style: const TextStyle(color: Colors.white)),
          Text(
            db.api?.origin.origin ?? 'Offline • This device only',
            style: const TextStyle(color: mint),
          ),
        ],
      ),
    ),
    ExpansionTile(
      leading: const Icon(Icons.badge_outlined),
      title: const Text('Account ID'),
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: SelectableText(db.me),
        ),
      ],
    ),
    heading('Profile and preferences'),
    tile(
      Icons.edit_outlined,
      'Edit display name',
      'Shown on your ledger and new payment requests',
      () => run(rename),
    ),
    tile(Icons.currency_exchange, 'Ledger currency', c, chooseCurrency),
    SwitchListTile(
      secondary: const Icon(Icons.dark_mode_outlined),
      title: const Text('Dark theme'),
      value: Theme.of(context).brightness == Brightness.dark,
      onChanged: widget.theme,
    ),
    tile(
      Icons.swap_horiz,
      'Switch workspace',
      'Lock and choose offline or a shared server',
      widget.lock,
    ),
    heading('Security'),
    tile(
      Icons.password,
      db.online ? 'Change account password' : 'Change vault passphrase',
      db.online
          ? 'Email sign-in • ends other sessions'
          : 'Keep your existing entries and budgets',
      () => run(() => changePassword(false), refresh: false),
    ),
    tile(
      Icons.credit_card,
      'Change card password',
      'Re-encrypt the card locker on this device',
      () => run(() => changePassword(true), refresh: false),
    ),
    tile(
      Icons.lock_outline,
      'Lock now',
      'Automatic after 5 minutes of inactivity',
      widget.lock,
    ),
    heading('Privacy and data'),
    if (!db.online)
      tile(
        Icons.enhanced_encryption_outlined,
        'Export encrypted ledger',
        'All currencies · excludes card locker',
        () => run(() async {
          final bytes = await db.vault!.file.readAsBytes();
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
        tile(
          Icons.backup,
          'Database backups',
          'Worker status, schedule and manual run',
          () => run(backup, refresh: false),
        ),
      tile(
        Icons.phone_android,
        'Manage phone',
        'Link or remove a verified number',
        () => run(phone),
      ),
      tile(
        Icons.logout,
        'Sign out of this device',
        'Revoke the current session',
        () => run(() async {
          await db.call('/logout', {});
          if (mounted) widget.lock();
        }, refresh: false),
      ),
      tile(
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
      tile(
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
    tile(
      Icons.delete_outline,
      db.online ? 'Delete account' : 'Erase offline data',
      'Permanent · includes this local card locker',
      () => run(erase, refresh: false),
    ),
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
    final d = await ask(context, 'Edit profile', [
      Field('name', 'Display name', value: db.user['name'], max: 40),
    ]);
    if (d == null) return;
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
