# SpendMeld from first launch to release

SpendMeld lets you track personal spending and divide shared costs. The first choice is where a new entry should live. Switching a workspace leaves existing books where they were.

| Goal | Where to start | Where data lives | During a network outage |
| --- | --- | --- | --- |
| Private income, spending and budgets | Flutter **Continue offline** or standalone web vault | Encrypted app file or browser IndexedDB | Read, add and export records locally |
| A group managed by one person | Local **Split bills → New group** | Same local book. Other people are labels | Local splits continue |
| Friends with separate private ledgers | Flutter device vault or static sync web build → **Split bills → Encrypted groups** | Member vaults plus encrypted events in Supabase or a dedicated PostgreSQL relay | Approved members can queue changes. Reopen the panel when connected |
| Accounts, multiple payers and richer splits | Flutter **Use remote database** or regular web sign-in | Operator's Node API and PostgreSQL | Reconnect to the workspace and check recent activity before retrying |

For a small group without a dedicated Node server, start with the [encrypted groups walkthrough](ENCRYPTED_GROUPS.md). For a full workspace use the [Docker setup guide](SpendMeld-Setup.md). The encrypted route is an opt-in preview for synthetic data.

## System architecture

```mermaid
flowchart TD
  Site["Public website"] --> Releases["GitHub Releases"]
  Releases --> Phone["Flutter on Android or iOS"]
  Browser["React web panel"] --> Choice{"Build profile"}
  Phone --> Mode{"Workspace"}
  Mode -->|Private| MobileVault["Encrypted app file"]
  Choice -->|Offline or sync| WebVault["Encrypted IndexedDB"]
  Mode -->|Connected| HTTPS["HTTPS ingress"]
  Choice -->|Normal| HTTPS
  MobileVault -->|Opt in| Sync["Shared Dart group engine"]
  WebVault -->|Sync build and opt in| Sync
  Sync -->|HTTPS| Auth["Supabase Auth"]
  Sync -->|Authenticated RPC| PG["Supabase Postgres"]
  PG -->|Recipient wakeup| Realtime["Realtime"]
  Realtime -->|WSS| Sync
  Sync -->|Self-hosted| Gateway["HTTPS group gateway"]
  Gateway -->|Device and group RPCs| Private[("Dedicated PostgreSQL")]
  Private -->|Notify| Gateway
  Gateway -->|Long poll| Sync
  HTTPS --> Proxy["NGINX"]
  Proxy --> UI["Compiled web assets"]
  Proxy -->|API| API["Node and Express"]
  API --> Database[("Workspace PostgreSQL")]
  Worker["Optional backup worker"] --> Database
  Worker --> Backups["Encrypted dumps"]
```

The [public website](../website) introduces SpendMeld. The [React panel](../apps/web) and [Flutter application](../application) are the clients. The [API](../apps/api) owns the connected workspace. A separate [relay schema](../deploy/supabase/groups.sql) handles only explicitly paired groups. No bridge copies the API database into Supabase. Both sharing services are optional for a private Flutter vault.

## Launch and identity

```mermaid
flowchart TD
  Open["Launch"] --> Profile{"Where is the book?"}
  Profile -->|Device| Exists{"Vault exists?"}
  Exists -->|No| Setup["Create or restore"]
  Exists -->|Yes| Key["Unlock with passphrase"]
  Setup --> Local["Local session"]
  Key --> Local
  Profile -->|Workspace| Origin["Check server origin"]
  Origin --> Login["Sign in using an enabled method"]
  Login --> Server["Server session"]
  Server --> Home["Select currency and period"]
  Local --> Home
  Home --> Lock["Lock or sign out"]
  Lock --> Open
  Local -->|Create or join encrypted group| Device["Separate anonymous Auth session"]
  Device --> Pair["Verify pairing before access"]
```

- **Device vault** uses a local passphrase. Keep it separate from the encrypted backup. The card locker has a separate password and storage. Clearing data can remove the only copy.
- **Workspace** supports the sign-in methods enabled by the operator. Browser and native sessions use different transports. The API checks access per operation. See [authentication and routes](API_DOCUMENTATION.md).
- **Encrypted groups** obtain a separate anonymous identity when you first create or join. The owner checks a comparison code before releasing history. A new installation can have a different identity even with the same display name.

## Daily workflow

```mermaid
flowchart TD
  Home["Overview"] --> Period["Currency and period"]
  Period --> Entry["Add income or expense"]
  Entry --> Validate{"Valid amount and date?"}
  Validate -->|No| Entry
  Validate -->|Yes| Store{"Active book"}
  Store -->|Local| Encrypt["Seal vault and save"]
  Store -->|Workspace| Commit["Validate and commit through API"]
  Encrypt --> Review["Review history and budget"]
  Commit --> Review
  Review --> Calendar["Calendar and recurring entries"]
  Review --> Reports["Reports and exports"]
  Review --> Correct["Void mistakes and review totals"]
```

1. Open **Overview**. Select the correct currency first. Enter ₹10,000 as income and ₹400 for groceries. With no other activity the net is ₹9,600. Reopen the period and check both entries.
2. Review spending by category, set budget limits and inspect the calendar. Currency changes switch books. They do not convert amounts. Review pending recurring entries when the ledger opens.
3. Use **Reports** to export for review. A readable report may expose financial information. An encrypted vault export serves a separate recovery purpose. Test restoring into an empty installation.
4. Use **Split bills** for group purchases and repayments. Encrypted group events stay in the separate group panel. They do not automatically count toward personal reports.
5. In **Collect**, generate a payment request from a verified UPI ID or prepare a bank details card. Sending an image never moves money. Verify credit independently before recording a settlement.
6. Open **More** or the web navigation for settings, CC Manager, Travel Mode and the local Finance Assistant. Check identity, default currency, theme, passphrase and backups before changing device or workspace.

The [feature table](FEATURE_GUIDE.md), [screen map](APPLICATION_FLOW.md) and [user guide](USER_GUIDE.md) cover platform differences. [Database design](DATABASE_DESIGN.md) describes the ordinary workspace tables.

## Shared expense paths

### Connected workspace

```mermaid
sequenceDiagram
  participant A as Owner
  participant API as SpendMeld API
  participant DB as Workspace DB
  participant B as Friend
  A->>API: Create group and issue invitation
  API->>DB: Save invitation digest and expiry
  A-->>B: Share private code
  B->>API: Sign in and redeem code
  API->>DB: Check access and add member
  A->>API: Post bill and split instructions
  API->>DB: Commit payer and participant amounts
  B->>API: Refresh balances
  B->>API: Record repayment after paying
  A->>API: Confirm receipt
  API->>DB: Apply confirmed settlement
```

Use the same server and currency. Ordinary local groups remain local. Connected groups support richer allocation methods. Never combine settlement entries with new income or expense for the same transfer.

### Encrypted groups

```mermaid
sequenceDiagram
  participant A as Owner vault
  participant S as Group relay
  participant B as Friend vault
  A->>S: Create room and register one-time invite
  A-->>B: Send invitation privately or show QR
  B->>S: Redeem and submit encrypted join request
  S-->>A: Wake owner
  A->>S: Retrieve request
  A-->>B: Compare verification code directly
  A->>S: Approve and upload encrypted key envelope
  B->>S: Fetch envelope and encrypted history
  A->>A: Save expense locally
  A->>S: Submit signed encrypted change
  S-->>B: Wake recipient when connected
  B->>S: Request changes after saved position
  B->>B: Verify, decrypt and recalculate
```

Choose [Supabase](ENCRYPTED_GROUPS.md) or the [self-hosted PostgreSQL gateway](SELF_HOSTED_GROUPS.md). The QR starts pairing. Later edits need a network path to the relay. Both members can connect at different times. A missing notification is recoverable through the stored sequence. Nobody receives updates on a fully disconnected device. See [delivery and storage](ENCRYPTED_GROUPS.md#delivery-and-storage).

## Development and operations

| Step | Guide | Verify |
| --- | --- | --- |
| Develop locally | [Local development](LOCAL_DEVELOPMENT.md) | Compose health, API migrations and a private test vault |
| Exercise group sharing | [Encrypted groups](ENCRYPTED_GROUPS.md) | Two isolated vaults and a rejected non-member |
| Operate a workspace | [Production deployment](PRODUCTION_DEPLOYMENT.md) | HTTPS, least-privilege runtime and health checks |
| Recover a workspace | [Backups](BACKUPS.md) | Restore to a separate database before switching traffic |
| Investigate incidents | [Security](SECURITY.md) and [troubleshooting](TROUBLESHOOTING.md) | Use test records and keep tokens, QR contents and keys out of logs |

## CI and distribution

```mermaid
flowchart TD
  Change["PR or push to main"] --> Paths{"Changed paths"}
  Paths -->|Website| Pages["Website deploy on main"]
  Paths -->|API or web| Checks["Selected tests, scans and builds"]
  Paths -->|Sync components| Relay["Temporary PostgreSQL and browser checks"]
  Paths -->|Flutter| Native["Flutter checks, Android and iOS"]
  Checks --> Gate{"Selected checks pass?"}
  Relay --> Gate
  Native --> Gate
  Gate -->|Main application change| Preview["GitHub prerelease with checksums"]
  Gate -->|Pull request| Review["Review results"]
  Tag["Stable version tag"] --> Full["Version validation and full CI"]
  Full --> Signed["Protected signing jobs"]
  Signed --> Release["GitHub Release and checksums"]
  Signed -->|Configured| Apple["TestFlight"]
  Dispatch["Manual Docker workflow"] --> Hub["Docker Hub"]
```

The website workflow publishes the landing page. The separate web sync profile needs its own HTTPS deployment. CI uses a disposable relay and never migrates a hosted Supabase project. The iOS simulator ZIP requires a Mac with Xcode. An IPA requires Apple signing and a valid distribution path. See the [CI guide](CI_CD_PIPELINE.md), [mobile build guide](MOBILE_BUILD_GUIDE.md) and [release runbook](RELEASE_PROCESS.md).
