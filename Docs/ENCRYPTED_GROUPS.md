# Encrypted groups

**Opt-in preview for test data.** Flutter device vaults and the static sync web build use the same relay. Choose a Supabase project or a [self-hosted PostgreSQL gateway](SELF_HOSTED_GROUPS.md). Only groups created or joined in this panel share updates. Existing groups, personal expenses, income, account numbers, cards, reports and budgets stay separate.

[Project workflow and architecture](PROJECT_WORKFLOW.md) · [SQL migration](../deploy/supabase/groups.sql) · [Shared engine](../application/lib/sync) · [Security](SECURITY.md)

## Joining a friend's group

Use the same relay as the owner. You do not need a Supabase account, a new project or your friend's vault password. On a device that asks for setup, get the Supabase project URL and **publishable** key from the owner or enter just the trusted self-hosted gateway URL. The invitation identifies the project but does not include the publishable key. If a device already uses a different project, keep its vault intact. To move existing groups, follow the [coordinated migration](SELF_HOSTED_GROUPS.md#move-existing-supabase-groups).

Open **Split bills → Encrypted groups** in the device vault or sync web app, then follow [Pair two friends](#pair-two-friends). Keep both panels open while comparing codes. A join request can arrive before the first live subscription is ready. If the owner sees no request, use **Sync now** before creating another invite.

## Set up the relay once

The following steps use Supabase. For self-hosting, follow the [separate setup guide](SELF_HOSTED_GROUPS.md#start-a-fresh-relay).

1. Create a dedicated project in the [Supabase dashboard](https://supabase.com/dashboard). Review the [free plan limits](https://supabase.com/pricing), project inactivity policy, storage and Realtime quotas before inviting anyone. No separate Node server or Edge Function is required for this path. Avoid paid upgrades unless explicitly budgeted.
2. In Authentication enable [anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous). Use a separate project because anonymous sessions get the authenticated role. Review existing grants before allowing anonymous sign-in. Keep registration rate limits enabled. These clients do not implement a CAPTCHA challenge.
3. Open the SQL editor as project owner and run the complete [groups.sql](../deploy/supabase/groups.sql) once. It creates the tables, grants, two public RPCs and wakeup publication in one transaction. Keep the CI Auth shim and ordinary Compose database scripts out of the hosted project.
4. Keep `sm_private` out of the exposed Data API schemas. Verify that `public.sm_wakes` is in the `supabase_realtime` publication. Payload tables do not need publication. Check that Realtime and the Data API are enabled.
5. Copy the project URL and client **publishable** key from Connect or the project's API settings. Use `https://PROJECT_REF.supabase.co` without a trailing slash and an `sb_publishable_…` key. Never use a service-role key, secret key, personal access token or database password in app code, CI logs or invitation messages.

Run these checks in the SQL editor. Expect one publication row and two public functions with `prosecdef` false. The last statement should return true, false and false.

```sql
select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sm_wakes';

select proname, prosecdef from pg_proc
where pronamespace = 'public'::regnamespace and proname in ('sm_groups', 'sm_sync');

select has_function_privilege('authenticated','public.sm_sync(jsonb)','execute'),
       has_function_privilege('anon','public.sm_sync(jsonb)','execute'),
       has_schema_privilege('authenticated','sm_private','usage');
```

### Check the hosted project's access rules

In **Authentication → Sign In / Providers**, verify that both new signups and anonymous sign-ins are enabled. Logging into the dashboard as a project administrator is separate from signing into the app as a group member.

Supabase can flag anonymous access to `public.sm_wakes`. The intended policy lets a signed-in device read its own notification row. An unauthenticated client must have no access. Test with two separate browser profiles after each has received an update. Each authenticated request to `GET /rest/v1/sm_wakes?select=recipient` should return only that device's ID. Stop the rollout if either can see the other ID. Never copy session headers into issue reports. Keep the real bills in the private schema.

The relay uses anonymous sessions. A password protection advisory concerns password-based accounts. Review it before adding that sign-in method. Before public distribution, integrate and test [abuse protection](https://supabase.com/docs/guides/auth/auth-anonymous) in both clients. Enabling CAPTCHA on the server alone will prevent new devices from joining. Monitor the free quota and remove only confirmed test identities after their test groups are gone. An older identity can still own an active group.

## Open the clients

### Android and iOS

Inside a Flutter device vault open **Split bills → Encrypted groups → Set up sync**, or **Settings → Privacy and data → Encrypted groups**. For Supabase enter the two public project settings. With a self-hosted gateway use the HTTPS origin and a blank key. Creating or joining a group saves this identity. Use the same project on every member's device. A configured vault is tied to that project. Switching to a regular SpendMeld workspace does not move these records.

For development, set the public values in two environment variables and run the following from the repository root.

```sh
cd application
flutter pub get --enforce-lockfile
flutter run --dart-define="SUPABASE_URL=$SUPABASE_URL" \
  --dart-define="SUPABASE_PUBLISHABLE_KEY=$SUPABASE_PUBLISHABLE_KEY"
```

To prefill builds from GitHub Actions add both repository **variables** `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` under **Settings → Secrets and variables → Actions → Variables**. Leave both unset for manual setup. The values are visible in the app.

The current Flutter Android floor is API 24. Keep the iOS Runner Keychain entitlement when signing. Check secure storage readback on real devices before distribution. See the [mobile build guide](MOBILE_BUILD_GUIDE.md).

### Web

The static sync profile builds independently from the normal workspace. Use the pinned Flutter SDK with Dart on PATH and a supported Node version. From the repository root, with both public shell variables set, run the following.

```sh
npm ci --ignore-scripts
(cd application && flutter pub get --enforce-lockfile)
VITE_SUPABASE_URL="$SUPABASE_URL" \
VITE_SUPABASE_PUBLISHABLE_KEY="$SUPABASE_PUBLISHABLE_KEY" \
npm run sync -w @outlay/web
python3 -m http.server 4173 --bind 127.0.0.1 --directory apps/web/dist-sync
```

Visit [localhost](http://localhost:4173), choose **Continue to vault**, create or unlock a vault and open **Split bills → Encrypted groups → Open groups**. For distribution publish the contents of `apps/web/dist-sync` at the root of a dedicated HTTPS origin. Serve the HTML and `group-sync.js` from the same build and retain `group-sync-licenses.txt`. A compromised origin can read unlocked content. Avoid third-party scripts. The generated Content Security Policy permits HTTPS and WSS connections to the configured project. Verify that reverse proxy policies allow both.

The original offline web build still blocks network access. The standard web workspace uses its Node API. The sync profile needs a page load before offline use. It has no service worker. An open page can queue changes during an outage. Closing the page stops synchronization.

## Pair two friends

1. Maya chooses **Create group**, enters a display name and names the group Goa. Set the ledger currency first. Each new group uses that currency for its entire history.
2. Maya chooses **Invite**. Riya can use a camera to copy the QR contents or receive the code through a private message. Share the code with one person only. It expires in 24 hours. An invite supports one request at a time.
3. Riya opens **Join group** and pastes the entire code. Both people compare the displayed verification code in person or over a trusted second channel. Maya approves only an exact match. If a request is unexpected, cancel it and generate a fresh invite. Approval grants full group history.
4. With both panels open, Maya adds ₹450 for a taxi. Maya should get back ₹225 and Riya should owe ₹225. After sending the actual money, Riya chooses **Record repayment**. Maya verifies receipt independently and confirms. SpendMeld records the result without moving money.
5. Turn off connectivity on one device and add a bill. Check the pending count, then reopen the panel after reconnecting. **Sync now** requests a refresh. The other person can retrieve missed events later, even if both devices were never online at the same time.
6. Settle balances before removing a member. Removal rotates the group key and blocks future server access. Past balances and previously decrypted copies can remain. A lost device requires a new invitation. A new identity starts with a separate balance.

## Delivery and storage

```mermaid
flowchart TD
  Input["Bill, edit, void or repayment"] --> Validate{"Locally valid?"}
  Validate -->|No| Review["Review input and balances"]
  Validate -->|Yes| Queue["Persist encrypted outbox"]
  Queue --> Push{"Relay reachable?"}
  Push -->|No| Wait["Pending on device"]
  Wait -->|Retry or reopen| Push
  Push -->|Yes| Version{"Current membership revision?"}
  Version -->|No| Fetch["Fetch envelope and missing events"]
  Fetch -->|Still authorized| Queue
  Version -->|Yes| Commit["Lock room and append once"]
  Commit --> Ack["Read back by event ID"]
  Commit --> Wake["Recipient notification"]
  Wake --> FetchPeer["Pull after saved position"]
  Ack --> Verify["Verify signatures and decrypt"]
  FetchPeer --> Verify
  Verify --> Replay["Apply valid changes in sequence"]
  Replay --> Cache["Persist position and balances"]
```

The [engine](../application/lib/sync/engine.dart) serializes writes. It pushes up to 16 changes and retrieves up to 64 records per page. A pending change is removed after verified readback. Reusing an event ID by the same sender is idempotent. Another actor cannot claim an existing ID. The panel checks on opening, on a relay notification, on manual refresh and once per minute while open. There is no operating system background service.

The [ledger](../application/lib/sync/ledger.dart) uses integer minor units and deterministic rounding. The recorder pays the bill, divided equally among active members. Authors may edit or void their own current bills. Edits retain the original date and participants. Corrections append events. Voiding leaves history intact. A repayment requires an existing debt and credit. Only the recipient can accept or decline it. Acceptance rechecks both balances. Invalid records and stale corrections count as ignored changes. Compare recent activity before submitting a correction.

## Relay contract

The two public entry points use caller privileges. They delegate to checked private routines resolved when the SQL is installed. Only those private routines have elevated privileges. Clients have no schema access or direct grants to the event tables.

The [self-hosted adapter](../application/lib/sync/postgres.dart) uses an HTTPS device session and long polling. See [gateway endpoints](SELF_HOSTED_GROUPS.md#how-it-works). The [Supabase adapter](../application/lib/sync/relay.dart) uses a publishable client key and an authenticated device session. The SDK handles sign-in, refresh and WebSocket setup. Each RPC accepts one JSON argument named `cmd`.

| Interface | Inputs | Server responsibility |
| --- | --- | --- |
| `POST /rest/v1/rpc/sm_groups` | Group UUID and `create`, `invite`, `join`, `cancel`, `approve` or `remove` | Verify identity, token, ownership and membership revision. Commit new authorization and wrapped keys together |
| `POST /rest/v1/rpc/sm_sync` | Group UUID, cursor, revision and encrypted push array | Check permission, assign sequence numbers and return an envelope with missed records or a waiting/unavailable status |
| Postgres Changes on `public.sm_wakes` | Authenticated recipient filter | Signal updates using a random stamp. Per-recipient row security hides other members' signals |

```mermaid
erDiagram
  AUTH_USERS ||--o{ ROOMS : owns
  AUTH_USERS ||--o{ MEMBERS : joins
  ROOMS ||--|{ MEMBERS : authorizes
  ROOMS ||--o{ EVENTS : sequences
  AUTH_USERS ||--o| WAKES : receives
  AUTH_USERS ||--o| TRAFFIC : limits
  ROOMS {
    uuid gid PK
    uuid owner_id FK
    int revision
    int epoch
    bigint head
    bytea invite_hash
  }
  MEMBERS {
    uuid gid FK
    uuid member FK
    text envelope
  }
  EVENTS {
    uuid gid FK
    bigint seq
    uuid eid
    uuid actor
    int epoch
    text payload
  }
  WAKES {
    uuid recipient PK
    uuid stamp
  }
```

## Security and limitations

- The [codec](../application/lib/sync/codec.dart) uses the Dart cryptography library. Invitations contain a project reference, group ID, random redemption token and one-time X25519 public key. Both endpoints derive a member-specific wrapping key using X25519 and HKDF-SHA256. The comparison code binds the requester signing key to this exchange. The relay receives the token over HTTPS and stores its digest. Encrypted envelopes contain the roster, signing public keys and group key history.
- Records use AES-256-GCM and Ed25519 signatures. Verification binds the room, key epoch, actor and event ID. The owner is trusted to manage membership. Availability, sequence and completeness depend on the relay. This application protocol has not had an independent security audit. It does not implement MLS.
- Mobile protects the group snapshot with a key from platform secure storage inside the encrypted vault. The web app uses the encrypted browser vault. Personal exports omit device identity, group keys, history and pending changes. Never clear storage or uninstall while changes are pending. Loss of the owner's device can prevent further membership management. This preview has no owner transfer or key recovery.
- Anonymous authentication avoids collecting email addresses at sign-in. Member identifiers, IP addresses, timing, message sizes and traffic volume can remain observable. The service cannot guarantee anonymity. Keep request bodies, codes, sessions and QR images out of logs. Participants can keep copies.
- The relay caps each group at 32 active members and each owner at 20 groups. It limits RPC traffic to 180 calls per identity per minute. Users may register more identities. Monitor usage before expanding the rollout. There is no automatic cloud history deletion. Erasing a vault only removes local access. Define retention and project-side deletion procedures before using real financial data.
- Rehearse changes in a disposable project and retain recovery copies before upgrading. To stop a rollout, stop distributing the sync profile and revoke execution of both public functions from the authenticated role on the dedicated project. Preserve ciphertext and owner devices while investigating.

## Verification

With Flutter dependencies installed, a PostgreSQL installation including `initdb`, `pg_ctl` and `psql`, and OpenSSL on PATH, run these as a non-root user. Browser checks also require `npm ci --ignore-scripts` and a Chrome or Chromium executable.

```sh
bash .github/ci/check-sync.sh
CHROME_PATH=/usr/bin/google-chrome bash .github/ci/check-sync.sh --browser
```

Both checks need Node dependencies. The harness uses an isolated loopback PostgreSQL cluster, local test identities and a random password. It applies the real schema twice. The Dart test exercises three clients, unauthorized reads, restarts, corrections, duplicate delivery, settlements, corrupt records and revocation. The browser check builds with synthetic settings and pairs two isolated Chromium vaults through simulated Auth and WebSocket frames backed by the real RPCs. It then moves both vaults to a real self-hosted gateway in the test cluster, checks history and sends another bill. It replaces the local `dist-sync` directory. Rebuild with your public settings before deployment.

Repeat the walkthrough on a disposable hosted project using two physical devices and a browser. Test lock and reopen, token refresh, network changes, interrupted uploads, and removal. Check that event payloads are ciphertext and another identity cannot read a recipient's wakeups. Confirm logs exclude personal data. Local tests cannot validate the hosted provider or hardware key stores.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Web panel is missing | Build and serve the sync profile. Verify the served origin and bundle versions |
| Pending join | Confirm the project reference, invitation age and owner approval. Cancel an incorrect request before inviting again |
| Sync paused | Check anonymous sign-in, project status, quotas, network and grants. Preserve pending changes |
| Manual refresh works but live delivery fails | Check Supabase publication, policy and WSS access or the self-hosted listener and proxy timeouts |
| Device key unavailable | Unlock the original device. Verify signing and Keychain access on iOS. Avoid overwriting an existing key |
| Access ended | Verify removal with the owner. Rejoining needs a fresh invitation and approval |
