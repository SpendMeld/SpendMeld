# SpendMeld

Existing installations keep the original database, Compose project, app identifier, API headers and vault format for compatibility. Keep your existing environment files and project name during upgrades.

An MIT-licensed expense tracker for one person, a household or a trip. Log an expense once. SpendMeld allocates each participant’s share to their monthly spending, tracks who owes money and records repayments after the recipient confirms them.

This is a self-hosted 0.4 release for evaluation. Use test data until you have completed the [security and operations checklist](SECURITY.md). The included workflows build and test the project. They do not publish images, apps or releases.

Start with the [hosting and testing guide](SpendMeld-Setup.md). The website requires its API. Mobile offers a separate encrypted offline ledger and optional HTTPS workspace. All shared online groups use authenticated accounts. See [Android and Play Store](application/PLAY_STORE.md) and [iOS](application/IOS.md).

## New in 0.4 · Scheduled backups

Read [all feature highlights](FEATURES.md) or follow the [backup and restore guide](BACKUPS.md). The optional worker backs up every member of one PostgreSQL workspace. Scheduling starts off. Each offline phone keeps its own encrypted export.

After starting the local Docker stack below, sign in and copy **Account settings → Account ID**. On the Docker host, run the two commands below. Keep your generated recovery key in separate, protected storage.

```sh
bash scripts/setup-backups.sh .env
docker compose --profile backups up -d --build --wait
```

Reload the app. Select **Account settings → Database backups → Automatic backups**, choose a day, time and timezone, and select **Save schedule**. Test **Back up now** and restore a copy before relying on the schedule. The worker encrypts copies in a local Docker volume and keeps 14 by default. Transfer them off the host separately. The guide covers Linux cron, hosted databases, Compose overrides and hot reload.

## Also included

- Sign in with a verified phone number or add it to a recently authenticated Google or password account. Send private group invitations to a registered number.
- Test codes without an SMS bill on [localhost:8025](http://localhost:8025). Only the opt-in local developer mode runs the test inbox. Real delivery uses Twilio Verify on the server.
- Choose a local or hosted workspace. Encrypted offline mobile storage remains the default. The optional web switch opens a trusted alternate deployment with a separate session.
- Run a hot-reloading website or mobile preview with one command after installation. The native debug setup uses a local HTTPS proxy.

## Start development on localhost

Install Node 26 and Docker with Compose v2. Start Docker Desktop on a Mac. In the extracted project root run the following.

```sh
npm ci --ignore-scripts
npm run dev:local
```

Open [http://localhost:5173](http://localhost:5173). Choose **Continue with phone**, keep `+12025550123`, send the code and open the [local test inbox](http://localhost:8025). The app accepts the six-digit code for five minutes. No SMS or external database is needed. To preview device mode, stop the launcher with Ctrl+C and run `npm run dev:mobile`. See [the setup guide](SpendMeld-Setup.md) for the native emulator, database switch demo, Twilio configuration, credentials and backups.

## Features

- Switch between 36 currency ledgers. Open month and year calendars, drill into a day, inspect running savings and compare spending by category. Motion honors the device’s reduced-motion setting.
- Manage accounts, opening balances, transfers, budgets, recurring transactions, tags, subcategories, notes, saved templates and input calculations.
- Invite registered members by email or verified phone number inside SpendMeld. Assign multiple contributors, set a default split method, export balances and archive settled groups. A group with two members works for one-to-one expenses.
- Download an Excel workbook with six sheets, filters, formulas and a logo, a paginated branded PDF or CSV. Exports run on device. Receive UPI payments using a QR generated from your own payment address and keep encrypted card references with a separate passphrase.
- Self-host with a local or managed PostgreSQL database. Enable Google sign-in on the server. Use a private test account only in isolated development.

Feature references include [ezBookkeeping](https://github.com/mayswind/ezbookkeeping) and [SplitPro](https://github.com/oss-apps/split-pro). SpendMeld is an independent implementation with its own data model. It has no automatic conversion or compatible database import from either project.

## Run in Docker without the SMS inbox

Install Docker with Compose v2 and OpenSSL. On a Mac, start Docker Desktop. Run these commands from the extracted spendmeld folder.

```sh
sh scripts/setup.sh
docker compose up -d --build
docker compose ps -a
```

Open [http://localhost:8080](http://localhost:8080) using that exact hostname. Select **Create account** and choose a password of 12–128 characters. The public source contains no default account. Use the separate private SQL seed for the supplied test login. The setup script generates two random database passwords once and refuses to overwrite an existing .env. Store a protected copy. The migration service should exit with code 0.

```sh
docker compose logs --tail=100 db migrate api web
docker compose down
docker compose up -d
```

The named database volume survives a normal shutdown. Do not use the volume removal flag unless discarding all data. Changing .env alone does not change an existing PostgreSQL role password.

## Try it in ten minutes

1. Add a salary as income and groceries as an expense. Check **Repeat monthly** for a regular item starting this month or later. Manage future postings under **Transactions**. A day such as the 31st falls on the last valid day of shorter months.
2. Open **Budgets** and set this month’s Food limit. Use **Transactions** to search by description, filter by category and export the selected month. The legacy API CSV endpoint is limited to 10,000 rows. The dashboard reads up to 50,000 transactions per statement.
3. Create a group and generate a single-use invite. Open a private browser window for the second account, then join with the code. Refresh the first account. Only the owner can create or revoke invites. Each new invite replaces the previous one and expires after 24 hours.
4. As the payer, split ₹1,200 between two people. Select equal, exact amounts, percentages, weighted shares or equal plus extras. The payer may opt out of the split. Each participant sees only their share under personal spending. Group members can see the full shared history.
5. The debtor selects **Settle up** after paying externally. Refresh as the recipient and confirm only after receiving the money. Partial repayments work. Pending entries do not move balances. No money moves through SpendMeld.
6. Void and re-enter an incorrect expense. Voiding a scheduled occurrence leaves the rule active. Confirmed payments remain in the ledger. Check balances before and after correcting a shared bill.

## Repository map

| Directory | Responsibility |
| --- | --- |
| apps/api | Express 5, strict TypeScript, Zod, node-postgres, SQL migrations, unit and integration tests |
| apps/web | React 19, TypeScript, Vite, responsive UI, shared mobile screens |
| application | Capacitor 9 configuration and [mobile development](application/README.md) |
| application/android | Android Studio and Gradle, [Play Store release guide](application/PLAY_STORE.md) |
| application/ios | Xcode and Swift Package Manager, [iOS guide](application/IOS.md) |
| deploy | Caddy static site and API proxy, PostgreSQL role initialization |
| scripts | Local setup, cron, restore, release helpers and browser tests |
| .github | CI, security scans, native builds and Dependabot |

The production images track Node 26 LTS and PostgreSQL 19 on Alpine. CI samples Node 22/24/26 against supported PostgreSQL 15–19 releases. Mobile tooling requires Node 24 or higher. Prefer Node 26 throughout. The PostgreSQL volume layout is for 19. Use dump/restore or pg_upgrade for major version changes. See [Node support](https://nodejs.org/en/about/previous-releases) and [PostgreSQL support](https://www.postgresql.org/support/versioning/).

## Local configuration

The hot-reload launchers create a separate outlay-dev database, credentials in .env.dev and a loopback PostgreSQL listener on port 5433. The Node API runs on 3000. Vite uses 5173. Stop a running Compose SMS stack before starting the launcher because both use 8025. Go to [setup](SpendMeld-Setup.md) for shutdown commands or an existing local database.

For manual development, migrate a dedicated local PostgreSQL database as the owner using `GRANT_RUNTIME=yes npm run migrate` and the appropriate PG environment variables. Switch to the restricted runtime role. Set `APP_ORIGIN=http://localhost:5173`. Run `npm run dev:api` or `npm run dev:otp` for the local test inbox. In a second terminal use `npm run dev:web`. An exact origin is required for browser writes.

On a disposable local installation use `docker compose -f compose.yaml -f compose.sms-dev.yaml up -d --build --wait` to run all services and the local inbox together, then `npm run phone:test`. For a two-database trial stop the first stack, run `sh scripts/demo-pair.sh up`, `npm run workspaces:test` and `sh scripts/demo-pair.sh down`. For real SMS run `bash scripts/configure-sms.sh` privately on the API host and follow the guide. The credential wizard sends no SMS.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm audit
npm run mobile:sync
npm run device:test
```

Use an isolated, migrated test database for `npm run integration`. It creates accounts and transactions and advances due schedules to simulate leap-year processing. Never run it against live data. With a disposable Compose stack running on localhost, use `CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run browser` on macOS. The Linux default is /usr/bin/google-chrome. The test creates real disposable accounts in that stack. After mobile sync, run npm run connected:test against the same stack to simulate the HTTP bridge, including loss of connectivity.

## Financial model and limits

- Each currency has its own ledger. API monetary values are integers of up to 99,999,999,999 minor units per entry. INR uses paise. JPY, KRW and VND use whole units. Percentages use basis points. BigInt allocation uses largest remainders and a stable participant ID tie-break. PostgreSQL checks shared totals at commit. Aggregate results are rendered as JavaScript numbers. Keep aggregate values within safe integer range.
- The payer records the expense. Groups have up to 100 members. Simplification matches net creditors and debtors within a group. Suggested counterparties may differ from original payers. A unique payer/request ID prevents duplicate financial writes on retry.
- A monthly transaction worker runs per API replica. It polls every minute in Asia/Kolkata, uses row locks and processes at most 200 rules per pass. Missed occurrences catch up one per rule per pass. Initial entries post on save with the selected date. Scheduled postings are bookkeeping entries. They do not move money.
- Lists use 50-row pages. Refresh for changes made in another session. There is no offline sync, bank import, currency conversion, password recovery, email verification, MFA, member removal UI or dispute resolution. Deleted participants remain as placeholders in shared history. Resolve balances before deletion because they cannot confirm payments afterward.
- Shared activity is visible to members, including new joiners. Keep secrets and sensitive identifiers out of titles. Account deletion is available in Account settings and on the website at /delete-account. Configure and review /privacy before inviting public users.

Read the [verification record](VERIFICATION.md), [API notes](API.md), [security checklist](SECURITY.md) and [contributing guide](CONTRIBUTING.md) before deployment. The name and example mobile identifier have not been checked for brand or store availability.

## Put your copy on GitHub

Create an empty repository in your GitHub account. From the extracted project root, check the staged file list before pushing. Confirm it excludes local secrets and signing materials. Replace YOUR_ACCOUNT with your own account or organization.

```sh
git init -b main
git add .
git diff --cached --stat
git commit -m "Initial SpendMeld monorepo"
git remote add origin git@github.com:YOUR_ACCOUNT/spendmeld.git
git push -u origin main
```

Enable Actions and private vulnerability reporting. Run Native builds manually once, then inspect CI and Security. The mobile job bundles the UI locally and never publishes to a store. Review macOS runner billing and permissions before enabling workflows for outside contributions.
