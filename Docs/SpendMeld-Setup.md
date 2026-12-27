# Local and production setup

Run Docker commands at the repository root with a current Docker Compose v2 plugin. Use Linux containers. The first build needs access to Docker image registries and npm. Ports 8080 and 8025 should be available on loopback.

## Local development

```sh
docker compose up
```

Open [the site](http://localhost:8080). Use `localhost` in the browser because the API checks the browser origin. The API is available under the same address at `/api`. NGINX serves the compiled app. PostgreSQL stays on Docker's internal network. The SMS inbox runs inside the development API and is published only on loopback. Nothing needs to be copied from `.env.example` before startup.

1. Create an account with an email and password or choose **Continue with phone**.
2. For the test phone flow enter `+12025550123`, send the code and open [the developer inbox](http://localhost:8025). Only fictional numbers in the range `+12025550100` to `+12025550199` work. Sign in with the current code and a display name.
3. Open a private window and use a different test number for a second member. Create a group, share a single-use join code and test a bill and repayment.
4. Check [API options](http://localhost:8080/api/options) and `docker compose ps -a` if sign-in fails. The migration job should show exit code 0. Inspect `docker compose logs --tail=100 db migrate api web` before retrying.

| Task | Command |
| --- | --- |
| Start in the background and wait for readiness | `docker compose up -d --wait` |
| Rebuild after code or dependency changes | `docker compose up --build` |
| Watch the API and web source trees and rebuild | `docker compose up --build --watch` |
| Inspect PostgreSQL | `docker compose exec db psql -U outlay_owner -d outlay` |
| Stop without deleting data | `docker compose down` |

Compose watch rebuilds images. Changes to migrations, Compose settings, dependencies and build files require a restart with `--build`. [Docker Compose reference](https://docs.docker.com/reference/cli/docker/compose/up/).

### Two months of sample transactions and a shared trip

With the local Compose stack running, run either command from the repository root. Enter the email or **Settings → Account ID** of an existing development account when prompted. You can also pass that value as a second argument.

```sh
bash scripts/demo.sh insert
bash scripts/demo.sh delete
```

The first command adds 32 personal INR transactions for last month and 32 for the current month through today (India time). Each month includes two income entries and 30 expenses. If you already loaded the personal samples, run `insert` again to add the trip without duplicating them.

Refresh the web panel or connected mobile app, select INR and open **Split bills → Trip · Goa (Demo) · 20000.00 INR**. Offline vaults stay separate.

| Who paid | Bill | Paid | Each person's share |
| --- | --- | ---: | ---: |
| You | Hotel stay | ₹9,000 | ₹3,000 |
| Riya | Train tickets | ₹3,000 | ₹1,000 |
| Kabir | Beach dinner | ₹1,500 | ₹500 |

The trip has ₹6,500 left from its ₹20,000 budget. Your ledger includes your ₹4,500 share across three bills. Kabir has already repaid you ₹1,000, so he owes you ₹2,000 and Riya owes you ₹1,500. The repayment does not count as spending. Both demo members are fictional and cannot sign in. To try live invitations, use a separate group and a second development account.

Run `delete` to remove the selected account’s tagged personal samples, any templates based on them and the sample trip with its two demo members. Cleanup checks fixture IDs, so a real group with the same name stays intact. If the trip has additional entries, members or invitations, cleanup keeps the entire trip and prints a notice. To refresh the dates for a new pair of months, delete the samples before inserting again.

### Optional development settings

`.env.example` lists local overrides. Values are set in `compose.yaml` even on a clean checkout. Set `WEB_PORT=8081` in an optional `.env` to change the site port, then use the new address on the web and phone. A busy port 8025 must be freed before starting. For unique database credentials on a **new** machine run `sh scripts/setup.sh` once before the first startup. Changing passwords in a file after PostgreSQL initializes does not rotate database credentials. Use the original values for a previously initialized volume.

Public development passwords, open registration and the test inbox are intended for sample data on trusted workstations. Do not expose these ports with tunnels or use the development file on a public server. Google sign-in requires your own credentials even locally. Register the matching callback, for example `http://localhost:8080/api/google/callback`.

## Remote production

1. Prepare an empty PostgreSQL database with a private endpoint, TLS and a DNS name matching the certificate. Use a schema owner for migrations and a different runtime login with no superuser, role creation, database creation or schema ownership. Allow both to connect. Restrict database access to the application network.
2. On the server run `bash scripts/configure-db.sh` to write the credentials privately, or copy `.env.prod.example` to `.env.prod`, set permissions to 0600 and fill in its required values. Keep secrets out of Git and the Flutter build. A password containing special characters must follow Docker Compose env quoting rules.
3. Set `APP_ORIGIN` to the public HTTPS origin without a trailing slash or path. Configure sign-in below, plus `VITE_PRIVACY_CONTACT` and `VITE_PRIVACY_DETAILS` for the site's privacy notice. The API will reject a remote server with no login provider. The separate migration job can run before this check.
4. For a private trust chain, place the public CA certificate at `deploy/ca/provider.pem` and set `PG_CA_FILE=/run/ca/provider.pem`. Make sure the container users can read the public certificate. Otherwise leave this setting empty. Never place private keys in this directory.
5. Terminate HTTPS on your host or gateway. Forward the whole site, including `/api`, to `127.0.0.1:8080` on this host. Preserve the hostname, enforce request limits and enable TLS renewal. The production Compose file does not obtain a public certificate. For separate environments on one host, use different hostnames and ports.

Example provisioning on a new self-hosted PostgreSQL server, using an administrator in `psql`. Managed services may provide an equivalent dashboard.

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

The migration job applies numbered migrations and grants restricted runtime access. [The schema](../deploy/SpendMeld-Schema.sql) is a separate empty-database bootstrap option. Normal Compose startup already applies it through migrations. Never apply the bootstrap to a populated database. Keep the migration owner and the runtime role distinct.

### Sign-in providers

| Provider | Production configuration |
| --- | --- |
| Google | Create a web OAuth client, add `https://your-host/api/google/callback` as an authorized redirect URI and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The mobile app uses a browser and a single-use return code. |
| Twilio Verify | Create a Verify service and API key. Set `SMS_PROVIDER=twilio`, `SMS_PREFIXES=+91` or an approved comma-separated list, `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`. Review provider costs, spending limits and country permissions before use. |
| Password | Set `PASSWORD_LOGIN=yes` to allow existing password accounts. Set `PASSWORD_REGISTRATION=yes` only if you also want open registration. Both are off by default. |

If using `bash scripts/configure-sms.sh`, add `--env-file .env.sms` after `--env-file .env.prod` on every production command. For a new database, choose a provider that lets the first account sign in. The mobile and website workspace selector accepts a server URL. PostgreSQL passwords stay on the server.

```sh
docker compose --env-file .env.prod -f compose.prod.yaml config -q
docker compose --env-file .env.prod -f compose.prod.yaml up -d --build --wait
docker compose --env-file .env.prod -f compose.prod.yaml ps -a
```

Check `/api/options` and sign-in at the public origin. Test a report, group invitation and recovery drill before live use. Optional `ALTERNATE_WORKSPACE_URL` links a second deployment on another trusted hostname. Each deployment keeps its own data and sessions. [Backup and cron setup](BACKUPS.md) applies separately.

## Upgrading from 0.4

Back up data and verify recovery before upgrading. Record the installed project name with `docker compose ls` and its volumes with `docker volume ls`. Keep the old working directory, credentials and mobile app until you have verified the new installation.

| Former file | Purpose in the old release | Current location |
| --- | --- | --- |
| `compose.yaml` | Bundled PostgreSQL and website | `compose.yaml` now includes development defaults |
| `compose.dev.yaml` | Exposed a database port for host tools | Run psql inside the database container |
| `compose.sms-dev.yaml` | Added the mock SMS inbox | Enabled in local Compose |
| `compose.simulator.yaml` | Added a simulator proxy | Flutter debug builds connect to loopback or the Android emulator gateway |
| `compose.remote.yaml` | Connected a hosted PostgreSQL database | `compose.prod.yaml` |
| `compose.ca.yaml` | Mounted the provider certificate | Optional `PG_CA_FILE` and `deploy/ca` in production |

New project names are `spendmeld-dev` and `spendmeld-prod`. To keep a previous local volume, add `-p outlay` or your actual old name to **every** operation, for example `docker compose -p outlay --env-file .env up -d --build --wait`. For a previous developer stack use its actual project name and env file. For hosted production, transfer credentials into `.env.prod` and preserve the old project name, for example `docker compose -p outlay-cloud --env-file .env.prod -f compose.prod.yaml up -d --build --wait`. Preserve the backup profile and recipient if configured.

If you previously ran a public server with a bundled database, first restore a verified backup into a separately hosted PostgreSQL instance, set up its runtime grants and verify the new server before changing traffic. Do not use the development inbox with production data. Keep your original database and backup volumes until verification is complete. Follow the [mobile migration instructions](MOBILE.md) separately.
