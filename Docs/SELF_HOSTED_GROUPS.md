# Self-hosted encrypted groups

SpendMeld supports two relay providers. You can keep Supabase, start a new private relay, or move the existing encrypted groups together. A new PostgreSQL server needs the schema and HTTP service below. Changing the regular workspace API's database does not move these groups.

| Setting | Supabase | Self-hosted |
| --- | --- | --- |
| Device setup | Project URL and publishable key | HTTPS relay origin, blank key |
| Flutter build or GitHub Actions variables | `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` | `SYNC_URL` |
| Web sync build | `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` | `VITE_SYNC_URL` |
| Server-side database | Managed by Supabase | `RELAY_DATABASE_URL` on the gateway only |
| Identity | Supabase anonymous session | Random device credential stored inside the vault |
| Live delivery | Realtime over WSS | PostgreSQL notifications and HTTPS long polling |

Choose one column per build. Never add a database URL, password or service key to a Vite variable, mobile binary, GitHub variable or group invite.

## How it works

```mermaid
flowchart TD
  A["Flutter vault"] --> D["Shared Dart sync engine"]
  B["Web vault"] --> D
  D -->|Supabase| S["Auth, RPC and Realtime"]
  D -->|Self-hosted HTTPS| H["Node gateway"]
  H -->|Device credential digest| I["Private device registry"]
  H -->|Authenticated transaction| R["Group and sync functions"]
  R --> P[("Encrypted events and envelopes")]
  R --> W["Recipient wakeup"]
  W -->|NOTIFY| H
  H -->|Wake pending request| D
  D -->|Fetch changes and verify| L["Local balances"]
```

The [gateway](../deploy/relay/server.mjs) accepts JSON POST requests. Only `/v1/devices` can issue a fresh identity without a credential. The other routes require a bearer token. `/v1/session` restores an identity, `/v1/sm_groups` manages invitations and membership, and `/v1/sm_sync` exchanges encrypted changes. `/v1/watch` waits up to 22 seconds for a recipient notification. The client checks the saved position after a wakeup, on **Sync now**, on reopening and once per minute while open. A closed app cannot receive updates.

The gateway hashes the credential, resolves the device ID and sets it locally in one transaction. Both providers run the [same membership checks and event sequencing](../deploy/supabase/groups.sql). No browser or phone connects to port 5432. The gateway is trusted for authentication, metadata and availability. Device keys remain in the original vault. This preview needs a security review before real financial use.

## Start a fresh relay

Use Docker Compose v2 or later on a host you control. From the repository root, run the following **once** in a fresh installation. Keep the generated file private. Replacing it will not rotate credentials inside an existing PostgreSQL volume.

```sh
cd deploy/relay
umask 077
(
  set -Ce
  {
    printf 'PGOWNER_PASSWORD=%s\n' "$(openssl rand -hex 32)"
    printf 'RELAY_PASSWORD=%s\n' "$(openssl rand -hex 32)"
    printf 'RELAY_WEB_ORIGIN=https://groups.example.org\n'
  } > .env
)
```

Set `RELAY_WEB_ORIGIN` to the exact web **page** origin including its scheme and optional port, without a trailing slash. Leave it empty for native-only service. Use a separate DNS name for the relay, such as `https://sync.example.org`.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose logs --tail=10 relay
```

Expect `SpendMeld relay ready`. The [Compose file](../deploy/relay/compose.yaml) publishes the gateway on host loopback port 8787. PostgreSQL stays private in a persistent volume. Terminate HTTPS on the same host. For example, this Caddy configuration assumes working DNS and inbound HTTPS access.

```caddyfile
sync.example.org {
    reverse_proxy 127.0.0.1:8787
}
```

Allow at least 35 seconds upstream timeout. Disable logging of authorization headers and request bodies. If exactly one trusted proxy overwrites forwarded headers and the backend is unreachable directly, set `RELAY_TRUST_PROXY=1` and recreate the relay. Otherwise keep it off. Add registration abuse controls before public exposure. Per-process limits reset on restart and should be supplemented by edge limits. The server rejects unapproved browser origins. Native requests have no browser origin.

### Use your own PostgreSQL installation

Use a dedicated PostgreSQL 16+ instance with a fresh database. The schema creates cluster roles and an `auth` schema. Keep it separate from Supabase and the normal workspace. Run the following from the repository root as the database owner with role management permission, using libpq environment variables or a private service file. Set the restricted login's password interactively.

```sh
psql -X -f deploy/relay/setup.sql
psql -X -c '\password sm_relay'
npm ci --workspace=@outlay/api --omit=dev --ignore-scripts
```

Set `RELAY_DATABASE_URL` in the server's secret store to the connection URI for **sm_relay**. Use a direct connection or session pooling for LISTEN. Require server certificate validation for remote PostgreSQL. Set `RELAY_WEB_ORIGIN` as above. Run `node deploy/relay/server.mjs` with a process supervisor. It defaults to loopback port 8787. The listener exits on disconnect so the supervisor can restart it. The server rejects the database owner as a runtime login. Never use the test Auth shim on a real instance.

### Connect clients

- **Android and iOS** — In a fresh device vault choose **Split bills → Encrypted groups → Set up sync**. Enter `https://sync.example.org` as Relay URL. Leave Publishable key empty. To prefill a new build use `flutter run --dart-define=SYNC_URL=https://sync.example.org` inside `application`.
- **Web** — Follow the [web prerequisites](ENCRYPTED_GROUPS.md#web). Run the following at the repository root. Serve `apps/web/dist-sync` at the root of the configured HTTPS web origin. Keep the generated license notices. The normal and offline-only web builds are unchanged.

```sh
unset VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY
VITE_SYNC_URL=https://sync.example.org npm run sync -w @outlay/web
```

For an installation without existing groups, [pair two friends](ENCRYPTED_GROUPS.md#pair-two-friends) and stop here. Changing the database host later requires restoring the same database including the device registry and updating the gateway connection string. Keep the public relay origin stable so existing devices keep their credentials.

## Move existing Supabase groups

This is a coordinated one-way move of **all encrypted rooms** in one dedicated project. It does not transfer personal ledgers, card data, Supabase passwords or sessions. The destination must be empty. Keep the same mobile app identity, original vaults and web origin. A browser opened on another hostname cannot access the original IndexedDB. An export of a personal ledger excludes group keys.

**Protect the existing vault before upgrading.** Android preview APKs use disposable signing keys. If Android asks you to uninstall an existing preview, stop. Uninstalling can erase the only copy of your membership and group keys. A personal export cannot restore them. Rehearse with disposable data. For a real migration, use an in-place update signed with the original app identity. If you cannot update that installation, keep the source active until you resolve access for every member.

1. Back up the source and rehearse in an isolated environment. Do not run a test signup against the real destination. Initialize only its database. For Compose use `docker compose up -d --wait db` before starting the gateway. Keep admin connections on a trusted network or use a private tunnel.
2. Install the current [groups.sql](../deploy/supabase/groups.sql) in the **source** before preparation. It adds the device transfer registry. Update both clients while still pointing at Supabase. Finish pending invitations, sync every vault and stop edits during cutover.
3. Each active device opens **Encrypted groups → Move to a self-hosted relay → Prepare this device** and enters the exact new HTTPS relay origin. The device creates a new random credential, saves it locally and registers only its digest through its authenticated source session. Never exchange credentials in chat. If an active device is missing, resolve its membership first. An inaccessible owner's keys cannot be reconstructed.
4. On a trusted operator machine install the Node dependencies and set `SOURCE_DATABASE_URL` and `TARGET_DATABASE_URL` through a secret manager. Use direct PostgreSQL owner connections with read access to the source private schema and write access to the new database. Use the exact prepared origin. Run a rehearsal first.

```sh
export SYNC_URL=https://sync.example.org
node deploy/relay/migrate.mjs
```

The [migration](../deploy/relay/migrate.mjs) uses a read-only source snapshot and rolls back the rehearsal on the target. Check room, membership, device and event totals. It stops on missing preparations, outstanding invitations, incomplete event counts or a populated target. Former authors retain IDs for signature verification without gaining login access.

5. During a maintenance window freeze the source through its SQL editor. Drain in-flight requests and stop other writers. This prevents the clients from creating two divergent histories.

```sql
revoke execute on function public.sm_groups(jsonb), public.sm_sync(jsonb) from authenticated;
```

6. Run the copy once. The tool checks the source grants before committing. It copies member IDs, device digests, encrypted envelopes, epochs, event IDs and original sequence positions. It leaves the source intact.

```sh
node deploy/relay/migrate.mjs --apply
unset SOURCE_DATABASE_URL TARGET_DATABASE_URL
```

7. Start the new gateway. Deploy the new web sync build **at the same web origin**. Reopen the original vaults. On mobile use **Move to a self-hosted relay → Switch relay**. On the web confirm **Switch relay** after reopening the panel. Each client checks identity, ownership, membership, revision and cursor before saving the new session. Compare the last bills and balances on two devices and test a new shared expense. Keep the old source frozen.

**Rollback before switching any clients.** Stop the target, restore the original web build and run the following on Supabase. Investigate before attempting a fresh copy. Do not overwrite a committed target.

```sql
grant execute on function public.sm_groups(jsonb), public.sm_sync(jsonb) to authenticated;
```

**After clients switch**, preserve the new database and vaults. Restore the new database from backup if needed. A reverse migration or merging writes from two relays is unsupported. Do not enable both writers. If the operator loses connectivity during commit, check the target totals before taking any action.

## Operations and verification

- Back up the entire dedicated database, including `auth.sm_devices`, and rehearse restoration with the same roles. Protect backups and keep owners' vaults available. No server backup contains the client decryption keys.
- The bearer credential lasts until revoked. For a lost device revoke its row in `auth.sm_devices` after verifying its member ID, then remove the member in the owner vault to rotate keys. Previously decrypted copies may survive. Lock down database access and monitor device growth, connection counts and disk usage.
- From the repository root run `bash .github/ci/check-sync.sh --browser` with the [test prerequisites](ENCRYPTED_GROUPS.md#verification). The harness uses temporary databases and simulated Supabase identity and notifications. It tests the real self-hosted gateway, two isolated browser vaults, blocked unsafe migrations, the committed copy, live delivery, session restoration and revocation. It replaces the local sync build with test settings. Rebuild with real public settings before deployment.
