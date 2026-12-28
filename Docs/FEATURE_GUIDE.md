# Feature guide

The table describes implemented behavior. **Book** means the encrypted local vault for offline use or the selected server database when connected. Server operations require connectivity. **Local** actions run on the client even when a workspace supplies the surrounding screen.

| Goal | Flutter / web route | Actions and result | Storage and privacy |
| --- | --- | --- | --- |
| [Encrypted groups preview](ENCRYPTED_GROUPS.md) | Flutter device vault or sync web build → Split bills → Encrypted groups | Pair by invitation and code, split equally, correct bills and confirm repayments | Encrypted vault and encrypted events in Supabase or [self-hosted PostgreSQL](SELF_HOSTED_GROUPS.md). Offline queue and foreground sync. Device keys excluded from exports |
| Dashboard | Overview / Overview | Choose month or year, inspect income, spending, savings and recent activity | Book. Hide financial totals before screen sharing |
| History | Overview entries / Transactions | Add income or expense, inspect details and void mistakes. Web adds search and filters | Book. Check the period and ledger before removing |
| Categories | Entry form / Add transaction | Choose a predefined category for reports and spending limits | Book. Avoid private details in shared descriptions |
| Calendar | Calendar / Calendar | Drill from year to month and day, review entries and prefill a date | Book. Check the date before saving |
| Limits | More → Set monthly limit / Budgets | Set a category cap and compare it with spending. Zero clears a mobile limit | Book. Limits do not block payments |
| Accounts | More → Accounts / Accounts | Create a balance, assign entries or transfer between owned accounts | Book. These are records, never bank credentials |
| Reuse | Entry detail and More / Transactions | Repeat a personal entry, use a template or schedule it monthly | Book. Offline rules catch up on use. Server rules run in the background |
| Analytics | Reports / Reports | Export the selected period as PDF, Excel or CSV. Web also exports filtered rows | Book to local file. Exported reports can expose names and amounts |
| Splits | Split bills → Add bill / Split bills | Select payers and participants. Split equally, by amounts, percentages, shares or adjustments. Inspect activity and record repayment | Book. Offline people are labels. Connected members can see earlier group activity |
| Manage groups | Split bills / Split bills | Add a local person or invite an account online. Join by code, review balances, export CSV. Eligible owners can archive and reopen | Book. Keep invitation codes private. Confirm connected repayments independently |
| Receive INR | More → Receive via UPI / Collect | Enter exact ID or number plus linked ID, name, optional amount and note. Review, download, share, copy ID or close | Local. A request exposes its fields to anyone with the PNG. No automatic settlement |
| Collect by bank transfer | More → Bank transfer card / Collect | Review Indian bank details and export PNG or PDF | Local rendering. Files show the full number |
| Finance Assistant | More → Personal AI Finance Assistant / Finance Assistant | Ask short English questions about statement totals, category spending and counts | Local phrase matching. Connected statements come from the workspace |
| Travel Mode | More → Travel Mode / Travel Mode | Create a shared trip budget, convert foreign bills at a manual rate and settle in the ledger currency | Group name includes the budget. Posted expenses count once, excluding repayments |
| CC Manager | More → CC Manager / CC Manager | Track the latest statement, utilization, payment date and remaining EMIs manually. Save last four or opt into full number, holder, expiry and CVV. Confirm passphrase to view for 15 seconds, hide, remove or lock | Local encrypted locker, separate from SpendMeld backups. Only your own cards on a private device. Never enter a PIN |
| Account | Profile and settings / Account settings | Edit name, change passwords, choose theme, manage phone, sign out, review privacy or delete | Session actions require the API. Local deletion affects the device vault |
| Currency | Currency selector / Change currency | Choose one of 36 ledgers. Balances stay separate | Book. No automatic conversion. UPI always uses INR |
| Backup | Settings → Export encrypted ledger / device export | Keep an encrypted copy and restore from the welcome flow | Device only. Keep passphrase separate. Card locker excluded |
| Database recovery | Settings → Database backups | Authorized administrator checks worker, schedules or requests an encrypted backup | Server only. Preserve the recovery identity outside the host |

## Limits and future work

Platform parity is partial. Web offers richer history filters and charts. Ordinary local groups lack remote invitations and confirmations. Authentication options vary by deployment. Profile editing covers display name. Access controls depend on the login method.

Automatic merging of offline and hosted books, bank-side ID lookup, payment confirmation, custom category management and exchange-rate conversion are outside the current implementation. No delivery date is implied. See [detailed capabilities](FEATURES.md).
