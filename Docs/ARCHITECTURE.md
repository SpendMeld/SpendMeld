# Runtime architecture

```mermaid
flowchart TD
  Mobile[Flutter screens] --> Ledger[Dart Ledger]
  Ledger --> Vault[Encrypted device vault]
  Ledger --> Native[Native HTTP client]
  Web[React and Vite] --> Browser[Browser requests]
  Web --> Local[Standalone web vault]
  Native --> Edge[HTTPS ingress]
  Browser --> Edge
  Edge --> Proxy[NGINX]
  Proxy --> API[Node API]
  Proxy --> Assets[Static assets]
  API --> DB[(PostgreSQL)]
  Worker[Optional worker] --> DB
  Worker --> Backups[Encrypted dumps]
  Vault -->|Opt in| Sync[Shared Dart group engine]
  Local -->|Sync build only| Sync
  Sync -->|Hosted| Relay[Supabase Auth and Postgres RPCs]
  Relay -->|Realtime wakeups| Sync
  Sync -->|Self-hosted| Gateway[HTTPS relay]
  Gateway -->|Checked functions| Private[("Dedicated PostgreSQL")]
  Private -->|Notify| Gateway
  Gateway -->|Long poll| Sync
```

In application/lib, main.dart controls lifecycle and locking. screens/welcome.dart selects the workspace. screens/home.dart and its parts handle entries, groups and tools. data/ledger.dart dispatches operations to a vault or data/api.dart. data/money.dart handles minor units. Reports are created on the client.

In apps/web/src, main.tsx owns navigation. core.tsx handles requests, local.ts supports standalone operation and payments.tsx owns Collect. The API separates authentication, books, groups, schedules, phone and backup routes. Only the migration job uses the database owner during normal deployment. See [database design](DATABASE_DESIGN.md).

## What happens when connectivity changes

```mermaid
flowchart TD
  Edit[User action] --> Target{Active ledger}
  Target -->|Local| Encrypt[Encrypt and persist on device]
  Encrypt --> Export[Explicit encrypted export]
  Export --> Restore[Explicit restore on device]
  Target -->|Connected| Reach{Server reachable?}
  Reach -->|No| Stop[Show failure and retain workspace]
  Stop --> Retry[Reconnect and refresh before retry]
  Reach -->|Yes| Save[API validates and commits]
  Save --> Refresh[Fetch current state]
  Retry --> Refresh
```

Personal books and ordinary server workspaces have no background merge or upload queue. If a response is lost, check the persisted activity before repeating a write. Server backups cannot recover an unexported offline book.

The separate [encrypted groups preview](ENCRYPTED_GROUPS.md) queues changes only for explicitly paired groups. Members retrieve missed changes by sequence while the panel is open. See the [end-to-end workflow](PROJECT_WORKFLOW.md) for both sharing paths and distribution.

## QR rendering

The [JavaScript reference](https://github.com/kozakdenys/qr-code-styling) uses browser rendering. React paints the existing qrcode matrix on a canvas. Flutter uses the existing Dart qr 3.0.2 encoder directly with CustomPainter, avoiding a WebView. Both paths reserve four modules, use Q correction, round data dots and keep a white backing even in night mode. The center remains clear of logos to avoid obscuring data. PNGs use integer module sizes and at least 1200 pixels per side. No payment request goes to an external QR service.

The Dart [qr license](https://pub.dev/packages/qr/versions/3.0.2/license) is BSD-3-Clause. The web encoder uses MIT. Keep notices with distributions and review [licensing](LICENSING.md) before store submission.
