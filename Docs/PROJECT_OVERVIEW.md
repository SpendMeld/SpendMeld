# Project overview

SpendMeld helps individuals track spending and households, roommates or travel groups divide bills. A personal ledger shows what you spent. A group balance shows who funded more than their share. A repayment settles a balance without counting the purchase twice.

Use the Flutter Android or iOS app for a private encrypted ledger. No account or server is needed for local entries, schedules, reports, manual splits or QR generation. Keep an encrypted export somewhere separate from the device.

Choose the React/Vite website or connect Flutter to a trusted workspace for real accounts, invitations and confirmed settlements. A Node/TypeScript API owns access to PostgreSQL. Internet or local network access to that host is required. Provider sign-in, SMS and actual UPI transfers depend on external services.

The standalone web build is a separate device-only mode. The normal hosted website uses the server. Each mode keeps its own records. Review the [storage diagram](ARCHITECTURE.md) before changing workspaces and [feature comparison](FEATURES.md) for currency and export details.
