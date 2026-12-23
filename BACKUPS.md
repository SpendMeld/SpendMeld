# SpendMeld 0.4.0 · Automated backups and recovery

**Automatic backups start off.** The setting applies to the entire SpendMeld PostgreSQL database, including all members and currencies. A server worker runs independently of the browser. The first suggested time is **02:00 Asia/Kolkata** each day. You can change it before saving.

If you use only an offline phone, open **Account settings → Encrypted backup**. Save the `.outlay` file somewhere safe and keep its passphrase separately. Choose **Restore encrypted backup** on a device without a vault. Server cron cannot reach a device vault. Neither backup method copies local card references.

## 1. Prepare the server once

Start the current release as described in [SpendMeld-Setup.md](SpendMeld-Setup.md). For a new Docker installation on localhost, use the following commands from the extracted project root. Skip the setup script if you have a working `.env`.

```sh
sh scripts/setup.sh
docker compose up -d --build --wait
```

When upgrading, first take and verify a backup of the existing deployment. Keep its Compose project name, secrets and database volume. Rebuild with the same files as before. Migration 008 adds settings and run history. Never import the empty schema into a running installation.

1. Sign in as the intended operator. Open **Account settings → Account ID** and copy the UUID. Only this account can see and change the schedule. Leave the UUID blank during setup for command-line control only.
2. In the project root on the trusted server run the two commands below. Supply the UUID, choose how many successful copies to keep and paste a public `age1…` recipient. Press Enter at the last prompt to generate a new key pair.

```sh
bash scripts/setup-backups.sh .env
docker compose --profile backups up -d --build --wait
```

The helper uses installed `age-keygen` or builds a temporary Docker tool image. A generated private key is written with mode 0600 under `~/.config/outlay/backup.XXXXXXXX/identity.agekey`. Record the exact printed path. **Move a verified copy of this private key into protected offline storage. A lost key makes the files unrecoverable.** Keep it out of Git, the application, environment files, server logs and the backup volume. For production, generate the key separately on a trusted recovery computer and supply only the public recipient.

The helper appends three public settings and refuses to overwrite them. Edit the protected environment file to make later changes and recreate the services with the same Compose command.

| Setting | Meaning |
| --- | --- |
| `BACKUP_ADMIN_ID` | One account UUID from this database. Empty disables the web and app controls. |
| `BACKUP_RECIPIENT` | Public age recipient for future archives. Keep old recovery keys for older archives after a rotation. |
| `BACKUP_KEEP` | Keep the newest 1 to 3,650 successful copies. Default 14. Manual and scheduled copies share the limit. |

## 2. Choose a schedule

Keep the `--profile backups` option on future Compose starts, upgrades and shutdowns. A server or Docker host must be running at the scheduled time. Reload the website or connected app after recreating the API. Open **Account settings → Database backups**.

1. Look for **Worker online**. Choose **Back up now** for the first recovery drill. The request runs on the next worker check, normally within a minute. Use **Refresh status** to see progress.
2. Turn on **Automatic backups**. Choose **Every day** or a weekday, set **Backup time** and **Timezone**, then choose **Save schedule**.
3. Verify the displayed cron expression and the latest successful run after the first scheduled time. Times in the history use the saved timezone. The panel shows five recent runs. The CLI and API show ten.
4. To stop future scheduled runs, turn the switch off and choose **Disable schedule**. This preserves the saved time, files, queued manual requests and any run already in progress.

| Desired schedule | Select | Timezone | Displayed cron |
| --- | --- | --- | --- |
| Every morning at 2 AM in India | Every day, 02:00 | Asia/Kolkata | `0 2 * * *` |
| Sundays at 11:30 PM in India | Every Sunday, 23:30 | Asia/Kolkata | `30 23 * * 0` |
| Friday at 6:15 AM UTC | Every Friday, 06:15 | UTC | `15 6 * * 5` |

**Timing details.** The worker checks on startup and once a minute. It can catch up a missed run later that local day if the schedule was already enabled before the due time. Saving a time that has already passed takes effect at the next matching day. A repeated clock hour or a mid-day edit does not create a second successful scheduled backup for the same local date. A skipped hour is caught up at the first eligible minute. Failed scheduled attempts can retry after ten minutes, up to three attempts on that local date. Runs time out after two hours. A PostgreSQL advisory lock prevents overlapping workers from dumping the same database. Use a direct connection or a session-mode pool.

## 3. Operator commands

Run one command at a time from the project root. The examples use the running Compose worker. Each `enable` replaces the previous schedule. The optional weekday runs from 0 for Sunday to 6 for Saturday.

```sh
docker compose --profile backups exec -T backup node dist/backup-worker.js status
docker compose --profile backups exec -T backup node dist/backup-worker.js enable 02:00 Asia/Kolkata
docker compose --profile backups exec -T backup node dist/backup-worker.js enable 23:30 Asia/Kolkata 0
docker compose --profile backups exec -T backup node dist/backup-worker.js run
docker compose --profile backups exec -T backup node dist/backup-worker.js disable
```

`run` forces a manual copy even with scheduling off. `tick` checks the saved policy and pending manual jobs. `serve` runs the built-in cron worker. Use `tick` for an external scheduler. Avoid scheduling `run` because it would ignore the switch.

### Alternative for Linux host cron

Keep the API and database running. Use either the long-running worker above or this host cron entry. If switching to host cron, stop only the worker and build the backup image. Prepare the key and administrator settings first.

```sh
docker compose --profile backups stop backup
docker compose --profile backups build backup
docker compose --profile backups run --rm --no-deps -T backup tick
docker compose --profile backups run --rm --no-deps -T backup status
```

Test the wrapper with the same operator account that will run it. The account needs Docker access. Protect the project directory, environment and log from other users. Replace `/opt/outlay` with the absolute checkout path. Create a writable log with mode 0600, arrange rotation and add these lines with `crontab -e`.

```cron
PATH=/usr/local/bin:/usr/bin:/bin
* * * * * /bin/sh /opt/outlay/scripts/backup-cron.sh >> /opt/outlay/backup-cron.log 2>&1
```

The minute entry checks the schedule. The time you saved determines when a dump is made. No crontab edit is needed when you change the time in the app. If managing everything from the CLI without a running worker, use `docker compose --profile backups run --rm --no-deps -T backup enable 02:00 Asia/Kolkata`.

### Other installations

Use the same project name, environment files, port overrides and Compose files as your running stack for **every** operation. The backup volume belongs to that project. Give different deployments distinct project names. Each database has an independent administrator and policy.

```sh
# Hosted PostgreSQL with verified TLS
bash scripts/setup-backups.sh .env.remote
docker compose -p outlay-cloud --env-file .env.remote -f compose.remote.yaml --profile backups up -d --build --wait

# Local developer database created by npm run dev:local
bash scripts/setup-backups.sh .env.dev
docker compose -p outlay-dev --env-file .env.dev -f compose.yaml -f compose.dev.yaml --profile backups up -d --build --no-deps backup
```

For a hosted database with a private CA add `-f compose.ca.yaml` after `-f compose.remote.yaml`. Include your existing SMS overlay when using it. The cron wrapper also accepts these options, for example `sh scripts/backup-cron.sh -p outlay-cloud --env-file .env.remote -f compose.remote.yaml`. Restart the hot-reload launcher after setting its administrator. Its database must already be running and migrated.

Without Docker, install Node 26, project dependencies, age, pg_dump and pg_restore. Use PostgreSQL 19 client tools with the default deployment. Supply the same restricted database fields as the API through a protected process environment, including `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD`. Use `OUTLAY_TLS=yes` and a trusted CA for remote hosts. The worker uses explicit fields and refuses `DATABASE_URL`. Set `BACKUP_RECIPIENT` and a private absolute `BACKUP_DIR`, then run `npm run backup -- serve` under a supervisor. For a cron invocation use `npm run backup -- tick` from the repository root with that same protected environment.

## 4. Keep a recoverable copy

The worker streams a custom PostgreSQL dump of the dedicated database's `public` schema through archive validation and age encryption. It publishes a private `.dump.age` file and matching `.dump.age.sha256` only after success. Names include a UTC timestamp and a UUID. Failed runs do not prune earlier copies. Retention applies to completed SpendMeld filenames inside the active volume. History entries can outlive their files.

The dump includes all accounts, identifiers, password hashes, verified numbers, financial records, shared ledgers, monthly rules and migration history. It excludes session, OTP, invitation, rate-limit, temporary sign-in, backup settings and run-history data. Database roles, passwords for PostgreSQL, service secrets, other schemas and server files require separate provisioning. Keep a protected copy of the deployment configuration.

The Docker volume `backup_data` is mounted at `/backups` on the worker. It is separate from the database volume but usually on the same machine. **A disk failure or volume deletion can destroy both.** Copy the encrypted pairs to a different storage location with independent access controls. Off-site copying and point-in-time recovery are separate operator tasks. Never use `docker compose down -v` on a deployment you want to keep.

To copy from a running worker, use a new private directory on the Docker host after a successful run. Avoid copying during pruning. Ignore any incomplete `.partial` files.

```sh
umask 077
dest=$(mktemp -d "$HOME/outlay-copies.XXXXXXXX")
docker compose --profile backups cp backup:/backups/. "$dest/"
ls -lh "$dest"
```

For a cron-only installation without a running container, use the following in Bash.

```bash
set -o pipefail
umask 077
dest=$(mktemp -d "$HOME/outlay-copies.XXXXXXXX")
docker compose --profile backups run --rm --no-deps -T --entrypoint tar backup -C /backups -cf - . | tar -C "$dest" -xf -
ls -lh "$dest"
```

## 5. Test a restore

Use an isolated server and a trusted copy of the archive. Install Bash, OpenSSL, age, createdb, psql and pg_restore on the recovery machine. Use a PostgreSQL 19 recovery server and 19 client tools for archives from the default worker. Use a dedicated recovery role with permission to create databases. Keep the private key on this trusted machine. A checksum detects corruption. Confirm the source and expected digest independently before trusting any database dump.

In Bash, set the paths for one archive and its identity. Put the matching checksum beside the archive. Use a protected PostgreSQL password file or secret manager for the recovery role. The example assumes a separate local server listening on port 5544.

```bash
export PGHOST=127.0.0.1 PGPORT=5544 PGUSER=outlay_recovery
archive="$HOME/recovery/outlay-REPLACE-WITH-EXACT-FILENAME.dump.age"
identity="$HOME/secure/identity.agekey"
bash scripts/restore-backup.sh "$archive" "$identity"
```

For a remote recovery server also set `PGSSLMODE=verify-full` and `PGSSLROOTCERT` to its trusted CA file. The helper checks the checksum and decrypts the full archive before creating a fresh `outlay_restore_…` database. It restricts connections, restores the schema and records in a transaction, checks group balance totals, checks transient login state and initializes a disabled backup policy. It prints the database name, migration count and entry count. Existing databases and production configuration remain untouched. A later failure can leave an isolated database for inspection.

Before switching traffic, compare a known statement, member balances and record counts with the expected backup time. Review any deletions and changes after that time. Apply required deletions again. Provision a restricted runtime role, grant it CONNECT on the new database, then run the matching release's migration job as schema owner with `GRANT_RUNTIME=yes`. Test the API against the isolated copy, plan the cutover and require new sign-ins. Re-enable backups deliberately on the recovered installation. Retire test copies under your retention policy.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No Database backups panel | Use a connected session. Compare the actual Account ID to `BACKUP_ADMIN_ID`. Recreate the API with the right environment file and reload. |
| Waiting for worker | Check `docker compose --profile backups logs --tail=80 backup` or the cron log. A check older than three minutes is shown as offline. Verify the recipient, database credentials, migrations and TLS. |
| No run at the expected time | Check the saved switch, day, timezone, server clock and previous successful local date. Confirm that the server was awake. |
| Failed or interrupted | Check available space, storage permissions, database access, client version and locks. Avoid a transaction-pooling endpoint. Retry manually after fixing the cause. |
| Retention cleanup failed | The new copy succeeded. Inspect permissions and free space. Preserve verified copies before clearing stale partial files. |
| Wrong key or checksum mismatch | Stop. Find a verified matching key, file and checksum. Leave the original database and good copies intact. |
