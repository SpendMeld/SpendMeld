# SpendMeld 0.4.0 · Local development and hosting

Run the website on your computer to test phone sign-in. You can use fake phone numbers and a free local inbox. Neither a cloud database nor a Twilio account is required for these steps.

| What you want | Where you open it | Where the records live |
| --- | --- | --- |
| Web development with hot reload | [localhost:5173](http://localhost:5173) | Local PostgreSQL through Node |
| Full stack in Docker | [localhost:8080](http://localhost:8080) | Local Compose database through Node |
| Offline Android or iOS | Leave **Use remote database** off | Encrypted IndexedDB vault on the device |
| Connected Android or iOS | Turn the switch on, enter the trusted HTTPS site, then sign in | PostgreSQL behind that site's API |
| Remote website | Use the switch at sign-in when an alternate site is configured | Separate API and hosted PostgreSQL |

Phone login and shared online groups require access to the API. The offline vault needs only its passphrase. Offline participants are labels on that device. Switching workspaces never transfers, uploads or merges records. When a server is unreachable, SpendMeld reports the failure and leaves the other ledger untouched.

## 1. Start on localhost

Use macOS or Linux with Docker Engine and the Compose v2 plugin, or Docker Desktop. The first install downloads packages and images. Extract the archive in a fresh directory. Keep the old project and backups if upgrading.

```sh
unzip SpendMeld-0.4.0.zip
cd spendmeld
```

### Option A · Run all services in Docker

This route only requires Docker Compose and OpenSSL. Run setup once. It writes random passwords to a private .env file and refuses to replace an existing one.

```sh
sh scripts/setup.sh
docker compose -f compose.yaml -f compose.sms-dev.yaml up -d --build --wait
docker compose -f compose.yaml -f compose.sms-dev.yaml ps -a
curl -fsS http://localhost:8080/api/options
```

Open [http://localhost:8080](http://localhost:8080) with this exact hostname. The migration job should finish with exit code 0. The database, API and web service stay running. Expect `"phone":"local"` in the options response. Stop the stack without deleting data using the same files.

```sh
docker compose -f compose.yaml -f compose.sms-dev.yaml down
```

For ordinary local password sign-in with the SMS inbox disabled, use `docker compose up -d --build --wait` without the SMS overlay. Never use the overlay for public hosting.

### Option B · Develop with hot reload

Use Node.js 26 LTS. If you use nvm, run `nvm install 26` and `nvm use 26`. Start Docker, then run the following at the repository root.

```sh
npm ci --ignore-scripts
npm run dev:local
```

Open [http://localhost:5173](http://localhost:5173). The launcher creates .env.dev, starts a separate outlay-dev database on 127.0.0.1 port 5433, runs migrations, starts the Node API on 3000 and proxies /api through Vite. API files restart the server automatically. Screen changes reload the browser. Your developer database uses a separate volume from option A.

Press **Ctrl+C** to stop the processes. Run `npm run dev:mobile` to use the same address with the mobile screens. Only run one launcher at a time. Use the browser's device toolbar to check narrow screens. The preview uses the local web proxy and a browser session. A packaged app uses the native HTTP bridge.

Stop the development database with the following command.

```sh
docker compose -p outlay-dev --env-file .env.dev -f compose.yaml -f compose.dev.yaml down
```

If you have your own **already migrated local test database**, set `OUTLAY_DEV_URL` privately to its loopback PostgreSQL connection URL, including a database name. Both launchers then skip Docker and migrations. Use a restricted runtime user. Avoid putting passwords in shell history.

### Optional · Use installed PostgreSQL without Docker

Use the SQL in section 2 on a dedicated local test cluster to create a new outlay database and separate roles. Install dependencies with `npm ci --ignore-scripts`. In a fresh Bash shell on Linux or macOS, enter each password at the hidden prompt. Clear any DATABASE_URL or PG variables from other projects first.

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=outlay
export APP_ORIGIN=http://localhost:5173
read -r -s -p 'Local owner password > ' PGPASSWORD
echo
export PGPASSWORD
PGUSER=outlay_owner GRANT_RUNTIME=yes npm run migrate
unset PGPASSWORD
read -r -s -p 'Local app password > ' PGPASSWORD
echo
export PGPASSWORD PGUSER=outlay_app
npm run dev:otp
```

Open a second terminal in the same directory and run `npm run dev:web`. Visit [http://localhost:5173](http://localhost:5173). After stopping the API, clear the password from the first terminal with `unset PGPASSWORD`.

### Verify your first OTP

1. Select **Continue with phone**. On the mobile preview, first turn on **Use remote database** and choose **Connect to server**. The preview points at your local API.
2. Keep the sample number `+12025550123` or choose another number from `+12025550100` through `+12025550199`. Enter a display name for a new user and select **Send code**.
3. Open [http://localhost:8025](http://localhost:8025) on the same computer. Refresh the page to see the newest six-digit code beside your number. The one-time password (OTP) is generated for this test. Nothing is sent to a handset.
4. Enter the code and select **Verify and sign in**. Add an expense, reload the website and check that the entry remains. Use a second browser profile and a different test number to try invitations and repayments.
5. Try an incorrect code before entering the correct one. A challenge lasts five minutes with five attempts. A new send is allowed after 45 seconds and replaces the previous challenge. Restarting the local API clears its in-memory inbox.

Anyone with access to the development computer's inbox can read its test messages. Use synthetic data. Keep ports 8025, 3000 and 5433 private. Never attach the test inbox to a production database or a public tunnel.

### Link a number to an existing account

Sign in with Google or a password. Within five minutes open **Account settings → Add phone number**, send a code and select **Verify and link number**. The next phone login opens that same account. To change the number, sign in again with the original method, remove phone sign-in, then verify a new number. Removing it ends sessions created using that number. A phone-only account cannot remove its only sign-in method.

Using **Continue with phone** before linking creates a separate account if the number is new. There is no automatic merge. Phone sign-in is an independent login method. A working Google or password session is required for linking. A person with a verified number can also receive group invitations inside SpendMeld. The sender gets the same reply for unknown numbers.

### Optional private test user

Use only the separate **Outlay-TestUser.sql** you received privately. Put it one directory above the project and run this against the option A developer database.

```sh
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U outlay_owner -d outlay < ../Outlay-TestUser.sql
```

For the hot-reload database replace `docker compose exec` with `docker compose -p outlay-dev --env-file .env.dev -f compose.yaml -f compose.dev.yaml exec`. The seed creates an ordinary member using the supplied test email and salted password hash. It does not replace an existing account. Keep the seed out of Git, releases and production. Alternatively use **Create account** locally with a password of at least 12 characters.

### Upgrade from 0.2 or 0.3

Back up PostgreSQL and your offline vault first. Keep the old Compose project name, .env and database volume. Extract the new code separately and use your protected configuration with it. Rebuild using the same Compose files. Migration 007 adds phone sign-in to an older 0.2 installation. Migration 008 adds the backup schedule and run history with automatic runs disabled. Existing accounts and currencies remain unchanged. Never load a blank schema over an existing database.

## 2. Connect a hosted PostgreSQL database

Choose either the built-in database above or a separate managed database. For a managed host, create a dedicated database and two logins through your provider. One login owns the schema and runs migrations. The other should start without superuser, schema creation, database creation or role creation privileges. Grant both logins CONNECT on this database. Keep network access restricted to the API host and administrative network.

For self-managed PostgreSQL, these are example commands in an administrative psql session. Each password prompt is private.

```sql
CREATE ROLE outlay_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE outlay_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
\password outlay_owner
\password outlay_app
CREATE DATABASE outlay OWNER outlay_owner;
\connect outlay
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO outlay_owner;
GRANT CONNECT ON DATABASE outlay TO outlay_app;
```

Run the configuration wizard **on the API host** from the extracted outlay directory.

```sh
bash scripts/configure-db.sh
```

It prompts for the public site origin, database host or IP, port, database name, runtime username and password, and migration owner and password. It creates a private .env.remote file. You can instead use .env.remote.example as a template. Configure SMS in section 3 or Google in section 4 before using a public site. Protect both environment files from backups of source code and terminal logs. Use a secret manager in production.

The migration job initializes tables and grants runtime privileges. For a new database you may instead load the supplied **SpendMeld-Schema.sql** (also available inside the project as `deploy/SpendMeld-Schema.sql`) in advance. It contains all tables, keys, indexes, views, triggers, functions and migration digests with no identities, transaction data or passwords. Use the schema owner and a TLS connection. Run this optional command once in a fresh database, then still run the migration job to grant access.

```sh
PGSSLMODE=verify-full PGSSLROOTCERT=/secure/provider-ca.pem \
  psql -X -v ON_ERROR_STOP=1 -h database.example.com -p 5432 \
  -U outlay_owner -d outlay -W -f deploy/SpendMeld-Schema.sql
```

Start the hosted-database version. For upgrades, keep the previous project name instead of choosing a new one. It has no database service and requires verified TLS to PostgreSQL.

```sh
docker compose -p outlay-cloud --env-file .env.remote -f compose.remote.yaml config -q
docker compose -p outlay-cloud --env-file .env.remote -f compose.remote.yaml up -d --build --wait
```

For a private database CA, save the provider’s public root chain in ca.pem at the project root. Make it readable by the unprivileged container user. Add `-f compose.ca.yaml` after `-f compose.remote.yaml` on every command. The host must match the certificate. Avoid disabling TLS verification.

The bundled Caddy container binds only to 127.0.0.1, using port 8080 by default. Put your TLS ingress in front of it, preserve the public Host header and forward /api paths unchanged. Set APP_ORIGIN to the exact HTTPS origin without a trailing slash. Review client-IP forwarding in SECURITY.md. Confirm that https://money.example.com/api/options returns the expected sign-in flags before installing a phone build. The mobile app asks for that HTTPS origin and the user's SpendMeld login. Database credentials stay on the API host. Never expose PostgreSQL or port 3000 publicly.

Use `npm run schema` to regenerate the portable schema from source. Use `sh scripts/schema-dump.sh` to export schema and migration metadata from the local Compose cluster. For actual financial data, follow the encrypted backup and restore procedure in [BACKUPS.md](BACKUPS.md).

### Enable the website switch

Each site has its own API, credentials, cookies, database and users. Without a second site the switch shows the current storage mode and is disabled. If you want both options, serve the built-in stack and the hosted stack on two different trusted HTTPS hostnames. Use a separate Compose project for each. Set the following values in the two private files, keeping the generated database settings.

| Setting | Built-in stack in .env | Hosted stack in .env.remote |
| --- | --- | --- |
| APP_ORIGIN | https://home.example.com | https://cloud.example.com |
| ALTERNATE_WORKSPACE_URL | https://cloud.example.com | https://home.example.com |
| WEB_PORT | 8080 | 8081 |

```sh
docker compose --env-file .env -f compose.yaml up -d --build --wait
docker compose -p outlay-cloud --env-file .env.remote -f compose.remote.yaml up -d --build --wait
```

Point each HTTPS ingress at the matching loopback port. Configure Google or Twilio on each site before public access. If running one site on your computer, you may use `http://localhost:8080` with a trusted HTTPS alternate. A public server cannot redirect users back to their personal localhost over insecure HTTP. Use your local bookmark to return. Different hostnames prevent cookie sharing. The switch opens the selected site without transferring credentials from the first site. Sign out first when changing active accounts, especially on a shared device.

### Test both switch positions using only localhost

Stop the port 8080 stack first. This demo starts two separate Compose projects and databases on the same computer. It simulates a hosted site using the second database. It uses local password registration and has no SMS provider.

```sh
sh scripts/demo-pair.sh up
```

Open [http://localhost:8080](http://localhost:8080). Turn the switch on and confirm the browser opens [http://127.0.0.1:8081](http://127.0.0.1:8081). Switch it off to go back. Try registering the same email on both sites. They have different account IDs. With Chrome and npm dependencies installed, `npm run workspaces:test` exercises these steps automatically. Stop both demo sites using `sh scripts/demo-pair.sh down`. Their volumes persist.

## 3. Set up real phone login with Twilio Verify

Twilio Verify handles code generation, sender routing and verification. SpendMeld does not require a purchased sender number or a From value. Trial destinations must be verified with Twilio. Live SMS has provider charges. Review [Verify pricing](https://www.twilio.com/en-us/verify/pricing) and [trial setup](https://www.twilio.com/docs/verify/quickstarts/node-express) before testing.

1. Sign in to the [Twilio Console](https://console.twilio.com/). Verify your own test number. Create a **Verify Service** called SpendMeld, enable SMS, use a six-digit numeric code and copy its **VA** service SID.
2. In **API keys and tokens**, create an API key for the same Twilio account. Save the **SK** key SID and key secret in a private secret manager. The key must be allowed to create and check verifications. Use separate services and keys for testing and production.
3. Enable [Fraud Guard](https://www.twilio.com/docs/verify/preventing-toll-fraud), allow only required destination countries, and set usage alerts and a spend policy. India uses +91. Review the provider's [India SMS guidance](https://www.twilio.com/en-us/guidelines/in/sms) for any sender or template registration applicable to your chosen route.
4. From the repository root on your API host, run `bash scripts/configure-sms.sh`. Enter the VA SID, SK SID, secret and allowed calling prefixes. Press Enter for India only. The script writes .env.sms with owner-only permissions. It sends no text messages.
5. Start the API and website with the extra environment file. Omit all developer overlays. Reuse your chosen Compose project name and files on later commands.

```sh
# Built-in PostgreSQL, including localhost
docker compose --env-file .env --env-file .env.sms -f compose.yaml up -d --build --wait

# Alternative for a separately hosted PostgreSQL deployment
docker compose -p outlay-cloud --env-file .env.remote --env-file .env.sms \
  -f compose.remote.yaml up -d --build --wait
```

If the hosted stack already runs under a different project name, keep that name. Use one of these commands for the intended site. Use a separate SMS file per site for separate provider accounts. Confirm `/api/options` returns `"phone":"twilio"`. Enter your verified number in international format with + and the country code. Only press **Send code** when you intend to request a real SMS. The API needs outbound HTTPS access to verify.twilio.com. There is no incoming webhook to expose.

If you use a secret manager, supply these server-only settings instead of the wizard.

| Variable | Value |
| --- | --- |
| SMS_PROVIDER | `off` by default, `twilio` for live delivery or `local` in the development overlay only |
| SMS_PREFIXES | `+91` by default. A comma-separated list such as `+91,+44` restricts destinations |
| TWILIO_VERIFY_SERVICE_SID | Verify service identifier beginning VA |
| TWILIO_API_KEY_SID | API key identifier beginning SK |
| TWILIO_API_KEY_SECRET | Secret shown when creating the API key |

Keep provider and database credentials out of VITE variables, mobile builds, screenshots and source control. SpendMeld checks the provider service, recipient, verification ID, channel and approval status. SpendMeld limits requests per number and IP, with a deployment ceiling of 100 sends per hour. Review capacity, edge anti-abuse controls and provider costs before increasing it.

**If a code never arrives**, first check the selected provider in `/api/options`. Local messages appear only on port 8025. With Twilio check the service SID, key scope, verified trial recipient, allowed prefix, Verify logs, country permissions, fraud controls and balance. Codes can repeat during a provider validity window. Use the latest active sign-in screen. A 429 means wait before retrying. An API restart clears local inbox codes. Existing phone-only accounts need continued access to the configured provider.

## 4. Google sign-in

1. In [Google Cloud](https://console.cloud.google.com/auth/overview), configure branding, support details, audience and any test users. Create an OAuth client of type **Web application**. The server handles the Google callback for both platforms.
2. Register the exact callback for each permitted deployment, for example `https://money.example.com/api/google/callback`. Local browser development can use `http://localhost:8080/api/google/callback`. Use a separate client for production.
3. Put GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the server environment. Set SMS_PROVIDER=off, PASSWORD_LOGIN=no and PASSWORD_REGISTRATION=no for Google-only login. First successful Google login creates a member. Email collisions with password accounts are refused to avoid unsafe linking. Resolve those before disabling existing login methods.
4. Recreate the API with the same Compose command. Check **Continue with Google** in the browser. A connected phone opens the system browser, then asks you to paste the one-time code back within two minutes. Keep the app open during this step. Never share the code.
5. Only identity, email and profile scopes are requested. No access to Gmail, Drive, payments or contacts is requested. The service stores the subject, name and verified email. Review [Google’s server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [ID token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

## 5. Build Android and iOS

Install Node 26 LTS. Android uses Android Studio, JDK 21 and SDK 37. For iOS use macOS and Xcode. Run from the project root.

```sh
npm ci --ignore-scripts
npm run mobile:sync
npm run android -w @outlay/application
# On macOS, to open the iOS project
npm run ios -w @outlay/application
```

Select a device in the IDE and run. Use **Continue offline** to test with airplane mode enabled from first launch. Turn on **Use remote database** and choose **Connect to server** for a trusted HTTPS host. Enter its hostname or certified IP without a path or /api. A phone’s localhost points to itself. To leave the offline workspace, lock it and choose **Change workspace**. Sign out online before switching whenever possible. Changing workspace alone discards the in-memory token but does not revoke a live server session.

For a local Android debug APK, run `cd application/android && ./gradlew :app:assembleDebug`. The build output is app/build/outputs/apk/debug/app-debug.apk. For a signed Android App Bundle, unique identifiers, store disclosures and release tracks, follow application/PLAY_STORE.md. See application/IOS.md for signing, TestFlight and Apple’s login requirements. The source bundle contains no signing keys or store registrations.

### Connect a debug app to your computer

For web development the preview above is enough. To exercise actual native networking, start Docker and run the following from the project root with a local .env. The simulator script starts the local SMS stack and creates a loopback-only HTTPS API at [https://localhost:8443/api/options](https://localhost:8443/api/options).

```sh
sh scripts/simulator.sh
npm run mobile:sync
```

- **Android emulator or USB debug phone** — Enable debugging on your own test device. Run `adb reverse tcp:8443 tcp:8443`, select the debug variant and rebuild in Android Studio. The script adds the temporary public CA for localhost only to debug resources. The release build keeps normal platform trust. Remove the forward with `adb reverse --remove tcp:8443`.
- **iOS Simulator on the same Mac** — Boot a disposable simulator. Run `xcrun simctl keychain booted add-root-cert application/android/app/src/debug/res/raw/outlay_dev_ca.crt`. This is the public development root shared by both test platforms. Rebuild in Xcode. Use your usual trusted HTTPS staging host for a physical iPhone.
- **Inside the app** — Turn on **Use remote database**, enter `https://localhost:8443` and connect. Test phone sign-in using the desktop inbox. This proxy only forwards /api. Use a normal HTTPS deployment for the Google system-browser flow.
- **After testing** — Run `docker compose -f compose.yaml -f compose.sms-dev.yaml -f compose.simulator.yaml down`. Remove trust from the disposable simulator or retire it. The certificate changes when the gateway is recreated. Repeat the setup, trust and build steps when that happens. Never install the test root on a production device or disable TLS checks.

## 6. Acceptance tests

| Try | Expected result |
| --- | --- |
| Create an account, record income and expenses, then move money between accounts | Transfers change account balances without changing net savings |
| Switch INR to USD or JPY and back | Ledgers stay separate. JPY accepts whole units. No exchange rate is applied |
| Open Calendar, switch to Yearly, then choose a month and a day | The month and day open with totals and transactions |
| Invite a registered user from Groups, then open Groups on the other device and refresh | The recipient can accept or decline. The app never exposes a searchable account directory |
| Record ₹1,000 paid ₹600 and ₹400, with ₹100 extra for the second person | Shares are ₹450 and ₹550. The second person owes ₹150. Confirm a partial repayment on the receiving account |
| Choose Reports on desktop or More → Reports on a phone | Select a monthly or yearly report and save the branded workbook, PDF or CSV. Reports are readable files |
| Enter your own UPI ID and payee name in Collect | Scan the QR from another payment app. Confirm the displayed beneficiary before authorizing. Check actual receipt in the bank app |
| Create a Cards lock with a separate passphrase | Add issuer, network and last four digits, switch away, then confirm the lock is closed |
| Back up the offline workspace and restore on a second clean device | Verify entries, groups and balances with the original passphrase. Card references stay on the original device |

UPI accepts INR only. Entering a UPI number also requires the linked payment address from your bank app. SpendMeld cannot resolve arbitrary phone numbers, verify a beneficiary or confirm a successful payment. The QR encodes an unsigned payment request. Provider acceptance and limits may vary. Never enter your PIN to receive funds. No QR event automatically settles a group or books income.

The card locker stores only local encrypted references. Full card numbers, CVVs, PINs and actual card payments are outside its scope. A lost passphrase or erased app storage may mean permanent loss. External copies of reports and backups remain under your control.

## 7. Optional automatic database backups

The [feature overview](FEATURES.md) compares web, connected mobile and offline mode. Each connected installation can have one administrator for server backups. Start the current release and copy your own UUID from **Account settings → Account ID**. On the server choose the matching example below. Preserve any extra Compose overrides used for your deployment.

```sh
# Local Docker stack from option A, with the developer SMS inbox
bash scripts/setup-backups.sh .env
docker compose -f compose.yaml -f compose.sms-dev.yaml --profile backups up -d --build --wait
```

```sh
# Hot-reload stack from option B, after its first successful launch
bash scripts/setup-backups.sh .env.dev
docker compose -p outlay-dev --env-file .env.dev -f compose.yaml -f compose.dev.yaml --profile backups up -d --build --no-deps backup
```

```sh
# Hosted database with the standard public CA configuration
bash scripts/setup-backups.sh .env.remote
docker compose -p outlay-cloud --env-file .env.remote -f compose.remote.yaml --profile backups up -d --build --wait
```

Enter the UUID, retention count and public age recipient. If generating a new key, secure the private key offline. Restart the launcher for option B. Reload the app and open **Account settings → Database backups**. Choose **Back up now** and verify a successful restore. Turn on **Automatic backups**, select the frequency, time and timezone, and save. To stop, turn it off and confirm **Disable schedule**. A running job can finish.

The default is 14 encrypted copies in a separate local Docker volume. Keep independent copies elsewhere. [BACKUPS.md](BACKUPS.md) includes host cron, CLI-only setup, a restore drill and troubleshooting. Offline devices use **Account settings → Encrypted backup** separately.

## 8. Before production

Run the CI, Security and Native builds workflows in GitHub. Use a disposable database for integration tests. Verify real Twilio delivery, Google credentials, TLS, bank-app compatibility, both native builds, device backup and deletion, container scans, user support and a restore drill. Review security controls, privacy notices, access logs, retention and load tests for your actual deployment. Passing local checks cannot certify a release as vulnerability-free.
