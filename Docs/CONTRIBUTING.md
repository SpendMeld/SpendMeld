# Contributing

Start with [one-command setup](SpendMeld-Setup.md) and [Flutter debugging](MOBILE.md). Pick a small change and describe the expected behavior, affected storage modes and how to reproduce it. Use fictional data in tests, logs and screenshots.

## Feature parity

For product changes, check both the React panel in `apps/web` and the Flutter clients in `application`. Implement and test the same user outcome in both unless the request is platform-specific. Note any platform limitations in the user guide. Check narrow screens, keyboard or back navigation, both themes, offline and shared ledgers, currency precision and compatibility with existing data. The marketing site in `website` is a separate project.

## Web and API

Use Node 26 and npm from the root. The two workspaces retain the internal names `@outlay/api` and `@outlay/web` to keep tooling compatible.

```sh
npm ci --ignore-scripts
npm run lint
npm run typecheck
npm test
npm run build
```

For edit-and-rebuild development, run `docker compose up --build --watch`. Rebuild explicitly after modifications outside the watched source directories. For host-native debugging, use a dedicated disposable PostgreSQL installation, supply `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD` in the process environment and run migrations as owner. The default Compose database is private. Set `APP_ORIGIN=http://localhost:5173` and use a restricted runtime role for `npm run dev:api`. Start `npm run dev:web` in a separate terminal. Vite forwards `/api` to port 3000. For a disposable local database only, `npm run dev:otp` starts the API with the fictional SMS provider.

Add a new numbered file under `apps/api/migrations` for schema changes. Never edit an applied migration. Review grants in `apps/api/src/migrate.ts`, regenerate with `npm run schema` and include the updated SQL. Check the web and Flutter clients against [the API](API.md). Add tests for balance conservation, access boundaries and cross-currency isolation when changing financial operations.

## Flutter

```sh
cd application
flutter pub get --enforce-lockfile
dart format lib test
flutter analyze
flutter test
```

Commit dependency lockfiles for deliberate updates. Do not commit generated build output, native machine settings, credentials, production records or signing keys. Match the API's supported currencies, minor units and split rounding when changing Dart logic. Add an offline test and a connected contract test when behavior is shared.

## Pull requests

Describe your change, test commands, any migration and rollback notes, and which platforms you exercised. Add screenshots for UI changes. Run the relevant [quality checks](VERIFICATION.md). Use private [security reporting](SECURITY.md) for vulnerabilities. Contributions are accepted under the [project license](LICENSING.md).

## Branch lifecycle

Start a short-lived feat/, fix/ or docs/ branch from updated main. Use conventional commits, keep the PR focused and resolve all required checks and reviews. Never rewrite shared history. Before cleanup compare the current head with the merged PR head and check for open PRs and later commits. Keep main, protected branches and active work. Repository administrators can enable **Settings → General → Pull Requests → Automatically delete head branches**.

Use synthetic fixtures for screenshots. For QR changes run the standalone browser suite with SCREENSHOTS=1 and REPORT_DIR pointing at a private temporary directory. Inspect only the intended Collect images before adding them to documentation.
