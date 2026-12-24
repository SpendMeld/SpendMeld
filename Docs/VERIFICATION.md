# SpendMeld 0.5.0 verification

## Historical development checks before the mobile release workflow

| Area | Result in the development workspace |
| --- | --- |
| Compose | Both files parsed with Compose v2, including the optional backups profile. No Docker Engine was available for container startup. |
| Server and browser | Clean locked installs, lint, TypeScript checks, production builds, 9 unit tests and 5 integration tests passed. PostgreSQL 19 ran outside Docker with the restricted app role. |
| User flows | Caddy, the real API and Chromium passed desktop and phone-size browser checks, local phone sign-in, linking, removal and the standalone browser ledger suite. |
| Flutter | Static analysis and 12 tests passed with the local API enabled. Coverage includes offline persistence, Web Crypto backup import, splits and settlement, local OTP, isolated budgets, reports and a small-screen widget flow. |
| Exports | PDF parsed as six pages. The workbook reopened with six worksheets, an embedded logo, numeric totals and literal text for a formula-like description. These checks use sample data. Validate target languages and long reports separately. |
| Native | A Linux-target Flutter debug bundle compiled. Android SDK, Xcode, signed packages and real-device checks were unavailable. |
| Security | npm audit reported no known issues in the tested lockfile. Configuration and source checks cannot guarantee the absence of vulnerabilities. Live identity providers, production TLS, container images and app-store acceptance require separate verification. |

## Repeat the checks

Follow [contributing](CONTRIBUTING.md) for npm and Flutter. On an isolated machine with Docker and Chrome, run the following from the project root. Tests create sample accounts and records. Set `CHROME_PATH` if Chrome is installed outside its default Linux location.

```sh
docker compose config -q
docker compose --profile backups config -q
docker compose up -d --build --wait
npm run browser
npm run phone:test
npm run offline -w @outlay/web
npm run device:test
npm audit --audit-level=moderate
cd application
flutter pub get --enforce-lockfile
dart format --output=none --set-exit-if-changed lib test
flutter analyze --no-pub
flutter test --no-pub --dart-define=LIVE_TEST=true
cd ..
docker compose down
```

Two connected tests are skipped unless `LIVE_TEST=true` is defined. Use a fresh local test database and inbox for repeated phone tests because the server rate-limits code requests. The standalone web test checks the legacy offline browser format. It does not exercise the native platform plugins. Run the [backup and recovery drill](BACKUPS.md) on disposable infrastructure.

## GitHub Actions

- `ci.yml` tests selected Node 22, 24 and 26 combinations against PostgreSQL 15 through 19, checks migration replay and schema output, and exercises local Compose with no initial environment file, including the optional recovery drill.
- `mobile.yml` checks formatting, static analysis, the Flutter tests, the connected API contract and debug builds for Android and iOS Simulator. It uses a pinned Flutter revision and has no store signing credentials.
- `security.yml` runs dependency auditing, image scanning and CodeQL for JavaScript and TypeScript. Dependabot covers npm, pub, Docker, Gradle and Actions. Review Dart and native dependency advisories separately.

Check actual workflow results in your repository. Test real Google and SMS provider callbacks, reverse proxy header handling, backups and restoration, and device-specific share sheets and app lifecycle events before promoting a release.
