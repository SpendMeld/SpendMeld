# Database design

Apply the numbered [SQL migrations](../apps/api/migrations) in order. The [schema dump](../deploy/SpendMeld-Schema.sql) is a review aid. The migrations table stores digests. Add a new migration for changes and keep historical migration files immutable.

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : authenticates
  USERS ||--o{ WALLETS : owns
  USERS ||--o{ BUDGETS : sets
  USERS ||--o{ MEMBERS : joins
  CIRCLES ||--o{ MEMBERS : includes
  CIRCLES o|--o{ ENTRIES : groups
  USERS ||--o{ ENTRIES : pays
  ENTRIES ||--o{ PARTS : allocates
  ENTRIES ||--o{ CONTRIBUTIONS : funds
  MEMBERS ||--o{ PARTS : owes
  WALLETS ||--o{ TRANSFERS : sends
  WALLETS ||--o{ TRANSFERS : receives
  CIRCLES ||--o{ INVITATIONS : offers
```

Personal entries have no group. In a shared entry the payer must belong to the group. Parts record liability and contributions record funding. For a ₹600 equal split funded by one of two members, total contributions and parts each equal 60,000 paise. A repayment is distinct from income. Keep currency boundaries intact when joining or aggregating.

Schedules track future postings. Templates reuse entry details. Invites store join-code digests. Invitations address known users. Phone identities and challenges support verification. Backup settings and runs describe scheduling and outcomes, with encrypted archives kept separately.

Offline books use vault data structures in data/ledger.dart and local.ts. Never run PostgreSQL migrations on vault exports. The QR dialog introduces no database fields or migrations.
