# Flutter development

The app uses one Dart codebase in `application/lib` and native Flutter runners for Android and iOS. Start in the `application` folder. The app renders Flutter widgets directly and does not need npm, Capacitor or a web bundle.

## Start a debug session

1. Install the [Flutter SDK](https://docs.flutter.dev/install) and add its `bin` directory to PATH. CI uses Flutter 3.50.4 with Dart 3.14.4. Run `flutter doctor -v` to check the tools for your platform.
2. For Android, install Android Studio, its Android SDK tools and a virtual device. Use JDK 21. Review the SDK licenses using `flutter doctor --android-licenses`. For iOS use a Mac with Xcode and an installed iOS simulator. Install CocoaPods if a plugin requires it.
3. Boot the emulator or simulator, or connect a phone with debugging enabled and trust the computer.

```sh
cd application
flutter pub get
flutter devices
flutter run
```

If several targets are listed, specify the ID with `flutter run -d DEVICE_ID`. Press `r` in the Flutter terminal for hot reload and `R` for a full Dart restart. A restart clears in-memory sessions. After native project or plugin changes, stop and rebuild.

In VS Code, install the Flutter and Dart extensions, open **application** as the workspace, select a device and press F5. The included launch configurations support the local defaults and a remote HTTPS prompt. In Android Studio, open **application** as a Flutter project, select `lib/main.dart` and start Debug. Use breakpoints, the widget inspector and DevTools. Keep private records and tokens out of logs.

## Pick a workspace

**Offline** is the default. Choose **Continue offline**, enter a name and create a 12–128 character passphrase. Add an entry and reopen the app in airplane mode. Encryption and reports run on the device. People added to an offline group are labels in this ledger. Export a backup before clearing app data. Change a known passphrase in Settings. A lost passphrase cannot be recovered.

**Connected** uses the API and requires connectivity. Start `docker compose up` from the repository root in a separate terminal for a local server. Switch on **Use remote database**, check the server address, tap **Connect** and use an available sign-in method. The word “remote” means that the API manages this book, even when the API is on your own laptop. Use the website origin without `/api`.

| Target | Debug server address |
| --- | --- |
| Android Studio emulator | `http://10.0.2.2:8080` by default |
| iOS simulator on the Docker host | `http://localhost:8080` by default |
| USB Android phone | Run `adb reverse tcp:8080 tcp:8080`, then use `http://127.0.0.1:8080` |
| Physical iPhone or remote tester | Your trusted, reachable HTTPS deployment |

To use another default, run `flutter run --dart-define=API_URL=https://money.example.com`. Only use public configuration in Dart defines. Release builds require HTTPS. Do not type database credentials into the app. The server address and sign-in session are kept in memory. The lock icon clears the session locally. **Settings → Sign out of this device** revokes the server session.

The demo phone range accepts `+12025550123`. Read its six digits on the development computer at [localhost:8025](http://localhost:8025). Real SMS and Google are configured on the server. For Google, open the sign-in page in the system browser, complete the flow and paste the one-time code into the app. Use an HTTPS test origin accessible from the device for OAuth.

## Upgrade from a previous mobile release

This source uses `com.spendmeld.app` on both platforms, separate from the earlier `dev.outlay.app`. Existing users can keep the two apps installed while moving data. An existing store listing needs a deliberate upgrade plan using its registered identifier, original signing credentials and a higher build number.

1. Keep the old app installed. Unlock its offline book. Choose **Account settings → Encrypted backup** and save the `.outlay` file outside the app. Retain the original passphrase.
2. In Flutter, before creating a vault, choose **Restore encrypted backup**. Select the file and unlock it. An existing vault cannot be overwritten.
3. Check multiple currencies, balances, recurring items, groups and a statement before retiring the old installation. Then choose **Settings → Export encrypted ledger** and store a new copy securely.
4. Card references are intentionally separate. Re-enter any needed cards on your own device. Prefer last-four references. For an online account, sign in to the same server to see the server records.

There is no automatic synchronization between offline storage and the server. Mobile exports leave the app via the platform share sheet. Only the encrypted ledger can be restored as a vault. Excel, CSV and PDF files contain readable financial data.

## Code map

| Location below `application` | Responsibility |
| --- | --- |
| `lib/main.dart` | Theme, routing between sessions and automatic locking |
| `lib/screens/welcome.dart` | Connection selector, offline unlock, import and sign-in |
| `lib/screens/home.dart` | Overview, calendar, reports and navigation |
| `lib/screens/entries.dart` and `groups.dart` | Transactions, transfers, balances and invitations |
| `lib/screens/tools.dart` | Card references, UPI, phone, account and backup controls |
| `lib/data/api.dart` and `ledger.dart` | HTTP transport and workspace operations |
| `lib/data/vault.dart` | Encrypted storage and Web Crypto compatibility |
| `lib/data/money.dart` and `reports.dart` | Minor-unit arithmetic, rounding, PDF, Excel and CSV |
| `lib/widgets/forms.dart` | Reusable input and platform file sharing |
| `test` | Widget, fixture, calculation, export and server tests |

See [verification](VERIFICATION.md), [Android publishing](PLAY_STORE.md) and [iOS publishing](IOS.md).
