# SpendMeld 0.5.0 · Feature highlights

SpendMeld is an open-source expense tracker for personal budgets and shared bills. Record a ₹1,200 dinner for three people with an equal split. Each person sees ₹400 of spending. If you paid the entire bill, your group balance shows ₹800 to collect. Confirming a repayment updates the debt without counting dinner twice.

**New in 0.5** · Flutter for Android and iOS, one-command development, a separate production configuration and GPLv3 licensing.

**Database protection** · A designated administrator can schedule encrypted PostgreSQL backups, trigger a copy on demand, check recent runs and restore into a separate database. The schedule starts off. See [BACKUPS.md](BACKUPS.md) for setup, cron and recovery.

## Choose how to use it

| Capability | Website | Android and iOS connected | Android and iOS offline |
| --- | --- | --- | --- |
| Storage | PostgreSQL through the API | PostgreSQL through the selected API | Encrypted vault on this device |
| Access | Browser session | Sign in to the chosen server | Unlock with a vault passphrase |
| Internet | Reach the API, including localhost | Reach the configured HTTPS workspace | No server or login needed |
| Expenses, budgets, calendar and reports | Yes | Yes | Yes |
| Shared expenses | Signed-in members | Signed-in members | Names managed on this device |
| Repayments | Recipient confirmation | Recipient confirmation | Manually record a completed payment |
| UPI QR and card references | Generated or kept locally | Generated or kept locally | Generated or kept locally |
| Backups | Admin schedule and manual runs | Same admin controls | Encrypted vault export and restore |

Mobile starts in offline mode. **Use remote database** selects a trusted SpendMeld API. A website can also offer a switch to a second deployment. Switching keeps each ledger separate. No records are copied, merged or silently uploaded. A connected workspace needs a connection to read or save entries. Its outage never redirects writes into another ledger.

## Money management

- **Income and expenses.** Enter an amount, date, description and category. Add a subcategory, tags and notes to personal entries. Use the built-in amount calculator, reuse saved templates and void mistakes before recording a correction.
- **Accounts.** Track Bank, Cash, Savings, Card and Other accounts. Start with a positive or negative balance, assign personal entries, inspect balances and reverse transfers. Moving money between accounts stays outside income and spending.
- **Monthly transactions.** Schedule regular income and expenses, see the next due date and stop future postings. A rule on the 31st uses the last day in a shorter month. The API processes due items in the background. The offline vault catches up when used.
- **Budgets.** Set a limit for each month and category. Review remaining amounts and overspending, including your share of group expenses. Change or clear a limit.
- **Find a transaction.** On the website, filter by type, category, account, shared bills or unassigned entries. Search descriptions, tags, notes, subcategories, accounts and group names. The website also exports filtered rows as CSV. Flutter exports the selected period.
- **36 currencies.** Switch ledgers from the currency selector. Each retains its own entries, totals and budgets. INR is the initial choice. No exchange rate is assumed, and switching currencies never changes recorded amounts.

| Region | Currency codes |
| --- | --- |
| South Asia | INR, PKR, NPR, LKR, BDT |
| East and Southeast Asia | JPY, KRW, VND, TWD, SGD, CNY, HKD, THB, MYR, PHP, IDR |
| Europe | EUR, GBP, CHF, SEK, DKK, NOK, PLN |
| Middle East and Africa | AED, SAR, QAR, ZAR, TRY, ILS, EGP |
| Americas | USD, CAD, MXN, BRL |
| Oceania | AUD, NZD |

## Calendar and insights

- Switch between monthly and yearly views. Open a month from the year, inspect a day and start a transaction with the chosen date.
- Compare income, expenses and net savings. Inspect the category breakdown, monthly limits and group balances. The website also has a running savings chart.
- Use light and dark themes, responsive navigation and animated charts. Web views include keyboard controls and scroll reveals. Flutter spending bars respect reduced motion.

## Split expenses

- **People and groups.** Use a two-person group for direct expenses or organize up to 100 people. Each group has a currency, member list, default split choice, balance summary and activity history.
- **Private invitations.** An online owner can invite a registered member by email or verified phone number. The invitation appears inside SpendMeld for seven days. Accept or decline it. Owners can instead create, copy, replace or revoke a single-use join code valid for 24 hours. New members see earlier group activity.
- **Flexible splits.** Choose equal, exact amounts, percentages, weighted shares or equal plus extras. Select the people sharing the expense independently of who paid. Record contributions from several payers. SpendMeld allocates rounding differences in minor units so the shares match the bill.
- **Settle up.** See who owes whom after simplifying net balances. Record full or partial repayments made outside SpendMeld. In a connected group the recipient confirms or rejects the entry and the sender can cancel it while pending. Balances change on confirmation.
- **History.** Review who recorded a bill, payer contributions and participant shares. Void an incorrect bill, download group balances as CSV, or archive and reopen settled online groups as the owner.

## Reports and payments

| Output | What it includes |
| --- | --- |
| Excel workbook | Logo and six sheets covering Summary, Daily or Monthly, Categories, Transactions, Transfers and Limits. Web exports also include formulas and filters |
| PDF statement | Branded summary, selected period, currency, totals, category information and paginated transaction detail |
| CSV | Transaction rows for analysis, filtered transaction exports or a separate file of member balances |
| UPI QR image | Save a PNG generated locally from a UPI ID, payee name, optional INR amount and note |

Generate a statement for a month or year on the device. The browser downloads the file and the native apps use the share sheet. Reports contain readable financial data. Protect copies you share.

**UPI collection.** Enter the exact payment address from the banking app. If starting with a UPI number, supply the linked UPI ID as well. The payer uses a compatible payment app. Check the account name and confirm receipt in the bank app. SpendMeld cannot verify a payment or transfer funds.

**Card locker.** Keep up to 60 entries with a separate passphrase. Choose a last-four reference or optionally save your own cardholder name, full number, expiry and CVV on a trusted personal device. Details stay masked until you confirm the passphrase. See [risks and controls](SECURITY.md) before enabling full details. Never enter a PIN. SpendMeld excludes the locker from reports and backups.

## Sign-in and privacy

- Configure Google sign-in, phone verification through Twilio Verify, or optional email and password access. Test phone sign-in with a local inbox on port 8025 without sending an SMS or incurring SMS charges.
- Link or remove a verified number after a fresh Google or password login. Phone login uses expiring challenges, attempt limits and rate controls. Removing a linked phone revokes its phone sessions.
- Sign out of the current session or all devices. View your account ID, review the privacy page or request account deletion from settings or the website. Deletion removes personal records and preserves shared accounting under a former-member label. Existing exported files and older backups have their own retention.
- Lock the offline vault manually or after inactivity. Export its encrypted `.outlay` file, restore with the original passphrase on a device without an existing vault, or erase local data. There is no passphrase recovery.

## Automated backups

1. Assign one operator by account ID or manage the database only from the command line. Each database has its own schedule.
2. Turn **Automatic backups** on, choose every day or a weekday, set a time and timezone, then save. Run the separate Docker worker or trigger its check from host cron. The website can be closed.
3. Use **Back up now** even when automatic runs are off. The web panel shows worker availability, pending status, timestamps, sizes and five recent runs. Flutter shows worker status and the latest three runs. The API and CLI return ten recent runs and checksums.
4. Keep 14 successful copies by default, including manual copies. The worker checks the PostgreSQL archive, encrypts it with a public age key, writes a SHA-256 checksum and prunes older copies after success. A database lock prevents concurrent backups. Scheduled failures have bounded retries.
5. Verify a copy with the separate recovery key and restore into a new database. Sessions, outstanding invitations, temporary login data and backup operations are excluded. A restored schedule starts disabled.

The default destination is a Docker volume on the stack host. Copy encrypted archives and checksums to separate storage and keep the recovery key offline. There is no automatic off-site replication.

## Development and hosting

- GPL-3.0-only monorepo with a Node.js and TypeScript API, React and Vite website, and a Flutter app with separate Android and iOS targets under `application/`.
- Dockerfiles and Compose for local PostgreSQL or a hosted database with verified TLS and optional private CA. Database passwords stay on the server. NGINX serves the website and proxies the API.
- Flutter hot reload, VS Code debugging profiles, Compose watch, local OTP inbox, empty schema, versioned migrations and restricted database roles.
- Biome, TypeScript, unit and PostgreSQL integration tests, browser and offline tests, accessibility checks, backup and recovery tests, GitHub Actions, dependency updates, CodeQL, audit and container scanning workflows.
- [Setup and localhost](SpendMeld-Setup.md) · [Backup operations](BACKUPS.md) · [API](API.md) · [Security](SECURITY.md) · [Test results](VERIFICATION.md) · [Android and Play Store](PLAY_STORE.md) · [iOS](IOS.md)

SpendMeld implements selected bookkeeping and group-expense ideas independently. See [ezBookkeeping](https://github.com/mayswind/ezbookkeeping) and [SplitPro](https://github.com/oss-apps/split-pro) for the reference projects. There is no direct database import, bank feed, automatic currency conversion or synchronization between device and server ledgers.

## Bank SMS review

Use the INR ledger and open **More → Profile and settings → SMS expense review**. This is optional. Adding or editing a draft never affects spending totals.

- **Android SMS edition** — Turn on **Automatic SMS import**, choose **From now**, **Last 7 days** or **Last 30 days**, read the disclosure, then approve the Android permission request. This gives access to the entire inbox. Cancel or refuse to keep using paste. A previously enabled version never opts you in automatically.
- When enabled, SpendMeld looks for new INR alerts after you unlock your ledger or return to the home or approval screen. Tap **Check for new alerts** to refresh manually. Scans cover up to 30 days and run on the device. There is no background receiver. Unread, read and previously delivered messages can all match. Deleted messages cannot be recovered.
- Turn off automatic import to stop scanning this workspace. This leaves existing drafts intact. To remove device access, revoke the SMS permission for SpendMeld in Android settings. If permission is revoked, the next attempted scan turns off import. Each workspace has its own opt-in and review queue.
- **Standard Android, SMS edition and iPhone** — Choose **Paste SMS**, paste one completed INR payment message and select **Create draft**. Never paste a password or verification code. On reopening the ledger, the pending page appears if drafts remain. Dismissing the page keeps the drafts. Reopen them from Overview or settings.
- **Web app** — Open a new personal transaction in INR and choose **Fill from bank SMS**. Paste a single alert, correct the suggested fields and date, then save or cancel. The browser has no access to your phone inbox or mobile draft queue.

For example, “Rs.450.00 debited at ZOMATO via UPI” suggests ₹450 under Food. Compare it with your bank record. **Edit** changes the draft including date, account, category or amount. **Reject** dismisses it. **Approve** records a personal transaction in the selected offline or connected ledger. Only approved connected entries go through the API. Split a bill separately and reject the personal draft if you already recorded that payment.

### Limits and privacy

Automatic import considers short codes and business-style senders. Sender IDs can be spoofed. Check the bank record before you approve a draft. English transaction patterns suggest purchases, withdrawals and credits. The default date is receipt time or the form date for pasted text. Transfers may resemble payments. OTPs, unsuccessful payments, refunds and due notices are excluded by pattern. Never paste secrets. Messages are untrusted and suggestions can be incorrect. The mobile queue checks reference numbers or same-day matching text. Two similar alerts can be merged, and a differently worded or manually entered transaction can still duplicate an expense.

Mobile stores pending fields, an optional import timestamp and duplicate fingerprints in device secure storage per user and workspace. Original messages are not stored with drafts or sent to a server. Resolve drafts before changing phones. A rejected draft is removed, with a fingerprint retained for duplicate checks. Loading the queue drops fingerprints older than 31 days from memory. The next save persists that cleanup.

### Distribution and verification

On Android and iPhone, check that opening SMS expense review shows no permission prompt. Paste a synthetic alert, reopen the ledger and verify that the draft is still pending. Test duplicate pastes, switching accounts, editing and rejecting. Approve once and confirm only one transaction appears. On the web, verify that cancelling leaves the ledger unchanged.

The standard Android package has no SMS permission. The optional `-android-sms` package declares only READ_SMS for import. Android or the installer can restrict access even if you consent. For Google Play distribution, declare the permission and obtain approval for SMS-based money management before distribution. See [Google’s requirements](https://support.google.com/googleplay/android-developer/answer/10208820).

On an authorized Android SMS test installation, try permission denial and revocation, then enable a 7-day import with synthetic bank messages. Verify the same alerts appear only once, with no ledger entry before approval. Add another test message while the app is closed, unlock and verify the pending page opens. Confirm disabling stops new imports.

The Android release build checks both packaged APKs for their expected permissions before publishing. Keep Play Protect enabled. If a previously installed preview has a different signature, export and verify your encrypted backup before removing it. Pending drafts and the card locker are not included in the ledger backup.
