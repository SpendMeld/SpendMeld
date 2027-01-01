# SpendMeld

Track personal spending, plan budgets and settle shared bills. Use the web app with PostgreSQL or run the Flutter app offline on Android and iOS.

[Project workflow and architecture](Docs/PROJECT_WORKFLOW.md) · [Encrypted group setup](Docs/ENCRYPTED_GROUPS.md) · [Handbook](Docs/README.md)

[![Latest release including previews](https://img.shields.io/github/v/release/SpendMeld/SpendMeld?include_prereleases&label=Latest%20build)](https://github.com/SpendMeld/SpendMeld/releases)

Use **CC Manager** to track statements, **Finance Assistant** for on-device questions about your ledger and **Travel Mode** for shared budgets and foreign purchases. [Learn how to use all three](Docs/USER_GUIDE.md#finance-tools-on-web-android-and-ios).

[Review bank messages](Docs/FEATURES.md#bank-sms-review) automatically on supported installations of the Android SMS edition. You choose whether to grant inbox access. The standard Android app, iPhone app and web panel support pasting an INR alert without inbox access.

## Share a bill across devices

In a Flutter device vault or the optional **sync web build**, open **Split bills → Encrypted groups**. Create a group, send a one-use invite, compare codes with your friend and approve the request. Your device encrypts group changes before sending them. Existing books and groups stay separate. While the panel is open, online members receive updates automatically. Offline changes wait for a connection.

Choose a Supabase project or a [self-hosted PostgreSQL relay](Docs/SELF_HOSTED_GROUPS.md). The guide includes Docker Compose, configuration and migration for existing groups. Use test data until you complete the security and device checks in the [setup guide](Docs/ENCRYPTED_GROUPS.md).

## Install SpendMeld

[![Find Android APK in Releases](https://img.shields.io/badge/Android-APK_releases-5145cc?style=for-the-badge&logo=android&logoColor=white)](https://github.com/SpendMeld/SpendMeld/releases)
[![Find iOS Simulator ZIP for Mac in Releases](https://img.shields.io/badge/iOS_Simulator-Mac_ZIP-24283d?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/SpendMeld/SpendMeld/releases)
[![iPhone setup with Xcode](https://img.shields.io/badge/iPhone-Xcode_setup-0066b3?style=for-the-badge)](Docs/IOS.md#install-on-an-iphone)

Open the newest [release](https://github.com/SpendMeld/SpendMeld/releases) and expand **Assets**. Pick the standard `-android.apk`, optional `-android-sms.apk` or `-ios-simulator.zip` and [verify it](Docs/RELEASE_PROCESS.md) with the matching `SHA256SUMS.txt`. **Previews are for test data only.**

- **Android 7.0+ (API 24)** — Download the APK, verify its checksum and open it. Keep Play Protect enabled. Each preview uses a temporary signing key. If a previous preview is installed, export and verify your ledger backup before removing it. Uninstalling erases local data, including pending drafts and the card locker, which are excluded from ledger backups.
- **Optional Android SMS edition** — Requires a supported installer and explicit consent. Play Protect may block downloaded SMS builds. If blocked, use the standard APK with manual paste. Both variants share the same application ID. [Compare editions](Docs/FEATURES.md#bank-sms-review).
- **iOS 15+** — On a Mac, unzip the [Simulator build](Docs/IOS.md#try-the-simulator-build) and drag Runner.app onto an open Xcode Simulator. For a physical iPhone, [build and sign with Xcode](Docs/IOS.md#install-on-an-iphone). No public TestFlight or App Store link is available yet.
- **Web** — Use a modern browser and your workspace URL. Self-hosting instructions follow below.

Start with the [user guide](Docs/USER_GUIDE.md), [screen map](Docs/APPLICATION_FLOW.md) or [documentation index](Docs/README.md).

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

[Feature list](Docs/FEATURES.md) · [Contribute](Docs/CONTRIBUTING.md) · [Security](Docs/SECURITY.md) · [Test coverage](Docs/VERIFICATION.md) · [CI and Docker Hub](Docs/CI_CD_PIPELINE.md) · [Release signing](Docs/RELEASE_PROCESS.md)

## License

This release uses the [GNU General Public License version 3 only](LICENSE) (`GPL-3.0-only`). See [licensing and attribution](Docs/LICENSING.md) for prior source and third-party notices.
