# SpendMeld

Track personal spending, plan budgets and settle shared bills. Use the web app with PostgreSQL or run the Flutter app offline on Android and iOS.

[![Latest release](https://img.shields.io/github/v/release/SpendMeld/SpendMeld)](https://github.com/SpendMeld/SpendMeld/releases)
[![Download Android APK](https://img.shields.io/badge/Android-Get_APK-5145cc?style=for-the-badge)](https://github.com/SpendMeld/SpendMeld/releases/latest)
[![iOS installation](https://img.shields.io/badge/iOS-Installation-24283d?style=for-the-badge)](Docs/MOBILE_BUILD_GUIDE.md)

## Install SpendMeld

- **Android 7.0+ (API 24)** — Open [Releases](https://github.com/SpendMeld/SpendMeld/releases), expand Assets and choose the signed `-android.apk` when published. Verify the [checksum](Docs/RELEASE_PROCESS.md), open the APK and allow installation from that source if prompted. The AAB is for Google Play.
- **iOS 15+** — Use an official TestFlight invitation or App Store listing when announced. The App Store IPA is a submission package. For personal development, [run with Xcode](Docs/IOS.md).
- **Web** — Use a modern browser and your workspace URL. Self-hosting instructions follow below.

If there are no published binaries, use the build instructions below. Start with the [user guide](Docs/USER_GUIDE.md), [screen map](Docs/APPLICATION_FLOW.md) or [documentation index](Docs/README.md).

## Run locally

Install Docker with Compose v2. From the project root, run one command.

```sh
docker compose up
```

Open [localhost:8080](http://localhost:8080) once the site is ready. Create a local account or use **Continue with phone** with `+12025550123` and read the code in the [local inbox](http://localhost:8025). No SMS is sent.

The first run downloads images and dependencies, initializes PostgreSQL, applies migrations and starts the API and website. No environment file, npm installation, database setup or paid provider is required. The migration container exits with status 0 on success. The local credentials and inbox are for a private development machine with synthetic data.

## Two deployment choices

| File | Intended use | Includes |
| --- | --- | --- |
| `compose.yaml` | Local development, selected automatically | PostgreSQL 19, migrations, Node 26 API, local OTP inbox and web UI |
| `compose.prod.yaml` | Production behind your HTTPS proxy | Migrations, API and web UI with a separately hosted PostgreSQL database, verified TLS and configured sign-in |

Backups are optional in both files. Start the worker with the `backups` profile after setting a recovery key. [Deployment and upgrades](Docs/SpendMeld-Setup.md) covers production setup and the old Compose files.

## Run the Flutter app

Install Flutter 3.50.4 and start an emulator, simulator or connected device. In another terminal, run these commands from the project root.

```sh
cd application
flutter pub get
flutter run
```

Choose **Continue offline** for a private ledger. For shared online accounts, enable **Use remote database** and connect to the SpendMeld server. The Android emulator and iOS simulator have debug defaults for local Compose. The Flutter app runs directly on the device and supports hot reload.

## Find your way around

| Directory | Contents |
| --- | --- |
| `apps/api` | Express, TypeScript, database migrations and backup worker |
| `apps/web` | React, TypeScript and Vite |
| `application/lib` | Flutter UI, offline ledger, API client, encryption and exports |
| `application/android` and `application/ios` | Platform launchers, signing and platform settings |
| `deploy` and `scripts` | NGINX, PostgreSQL schema and operator tools |
| `Docs` | [All guides](Docs/INDEX.md) |

[Feature list](Docs/FEATURES.md) · [Contribute](Docs/CONTRIBUTING.md) · [Security](Docs/SECURITY.md) · [Test coverage](Docs/VERIFICATION.md)

## License

This release uses the [GNU General Public License version 3 only](LICENSE) (`GPL-3.0-only`). See [licensing and attribution](Docs/LICENSING.md) for prior source and third-party notices.
