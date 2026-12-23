# SpendMeld 0.4.0 verification

Local Linux checks used synthetic accounts and disposable databases on 22–23 December 2026. They cover the source archive. No production database, payment or live SMS was used.

## Version coverage

| Node.js | PostgreSQL | Eight migrations, API integration and encrypted dump |
| --- | --- | --- |
| 22.24.0 | 15.20 | Passed |
| 22.24.0 | 16.16 | Passed |
| 24.24.0 | 17.12 | Passed |
| 24.24.0 | 18.7 | Passed |
| 26.15.1 | 19.0 | Passed |

Each pair used the restricted runtime role, ran the five API integration tests and produced an encrypted archive with PostgreSQL 19 client tools. Each archive was decrypted and its table of contents read. The full database restore drill ran on PostgreSQL 19. The API and website built on each of the three Node versions.

## Backup and recovery results

| Check | Observed result |
| --- | --- |
| New installation and upgrade | The generated schema initialized a blank database. Migration 008 applied over the 0.3 schema, preserved a test account and could be run again. Both schedules started disabled. |
| Real clock | A worker running without a browser picked up an enabled schedule and produced one encrypted archive at the configured UTC minute. Its SHA-256 matched. Disabling the schedule made the next check idle. |
| Timing rules | Covered local midnight in India, daily and weekly choices, invalid input, same-day recovery after downtime, daylight-saving gaps and repeated hours. |
| Access control | Unauthenticated and ordinary member requests were rejected. Admin changes persisted. Duplicate manual requests and requests without a recent heartbeat were rejected. |
| Browser | The operator set a weekly time, refreshed at phone width, disabled scheduling, requested a manual backup and saw success after a worker check. Desktop and phone-width panels passed the selected automated accessibility rules. |
| Overlap, errors and retention | Two concurrent checks produced one copy. A manual run worked while automatic runs were disabled. Retention kept the configured number and left unrelated files alone. A failed destination preserved good archives. Failed scheduled jobs stopped after three attempts. |
| Recovery | A wrong key and an altered archive were rejected. An isolated restore preserved a ₹987.65 expense, checked group balance conservation, restored no active sessions and left scheduling off. |

## Other local checks

- A clean extraction passed `npm ci --ignore-scripts`, Biome lint, strict TypeScript, nine unit tests, the API and web builds, the offline bundle check and repeat schema generation. The build emitted a Lucide module directive warning and npm reported a deprecated transitive `node-domexception` package.
- Google and Twilio provider responses were simulated in integration tests. Chromium used Caddy with the real API and PostgreSQL for authentication, linking and removing a test number, personal spending, budgeting, group sharing and confirmation of repayments.
- Browser tests of the mobile bundle exercised a simulated native HTTP bridge, phone verification, losing a connection, relaunch, offline ledger operations, vault recovery, currency selection, splitting, reports, QR decoding, card locking and selected accessibility rules. Native builds and hardware tests remain outstanding.
- At check time npm audit reported zero known vulnerabilities and Gitleaks reported no secrets. Actionlint accepted the workflow definitions. Compose configuration checks passed with and without the backups profile, including the hot-reload, development inbox, simulator, hosted database and private CA variants. The backup helper generated a private key and rejected a second configuration attempt.

## Reproduce the backup checks

Read [BACKUPS.md](BACKUPS.md) for an operator drill. To run the developer suite, use a new local test database on loopback. Apply migrations and runtime grants. Set explicit PG fields for the restricted runtime user, unset `DATABASE_URL` and install age, OpenSSL and matching PostgreSQL client tools. Run `npm run integration`, then `npm run backup:test` with `TEST_BACKUP_OWNER` and `TEST_BACKUP_PASSWORD` supplied from a private test environment. The test owner needs permission to create an isolated database. Destroy the disposable cluster after testing.

For `npm run backup:browser` use a separate, newly migrated database with no existing backup history. Build the website and API. Provide the same new random `BACKUP_ADMIN_ID` to the API and browser test, an unused private `BACKUP_DIR` and a test public `BACKUP_RECIPIENT` to the worker. Use `PGHOST=127.0.0.1`, `APP_ORIGIN=http://localhost:8080` and a local Chromium path in `CHROME_PATH`. Serve the website with its API proxy, and leave the background worker stopped. The test creates an operator fixture, drives the UI and invokes the compiled worker for deterministic manual checks.

## What still needs a live environment

Docker Engine was unavailable. Node, Caddy, Chromium, age and PostgreSQL ran directly on Linux. The built-in scheduler ran locally. No host crontab was installed. The Compose container builds, start sequence and provisioning branch still need Docker execution. The provider tests sent no real messages and used no live Google credentials. Platform-specific trust, signing, store submission, payment confirmation and release security reviews remain separate checks.

## Before publishing

1. Run CI in GitHub against the actual Docker images. Check Security workflow results for CodeQL, Trivy and dependency updates. Enable code scanning for the repository. Private repositories may require a separate entitlement.
2. Test a real consented SMS on the intended network, verify spend controls, then test the hosted ingress, Google OAuth credentials and actual bank-app QR acceptance with a consenting tester. The QR tests decode the local image and do not transfer money.
3. Build and test the native projects on physical devices, including offline cold starts, upgrade persistence, Android system sharing, iOS Web Crypto, screen locking and privacy disclosures. Review Apple login requirements. No signed APK, AAB, IPA or published listing is included.
4. Review privacy, logging, account recovery, user deletion, backup restoration, permissions and abuse controls. Perform a professional security review and capacity testing before storing real financial data. No automated scan can guarantee the absence of vulnerabilities.

Run the commands in README.md using a disposable installation. Never run the integration suites against customer data.
