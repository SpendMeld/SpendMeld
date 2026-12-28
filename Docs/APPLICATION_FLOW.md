# From launch to a ledger

On mobile choose **Continue offline** to create, unlock or restore a vault. For a workspace enable **Use remote database**, enter the trusted site origin without /api, then choose **Connect**. The regular website starts at its workspace sign-in screen. Available methods depend on the server. The standalone web build also has an offline path.

```mermaid
flowchart TD
  Start[Launch] --> Mode{Storage}
  Mode -->|Device| Vault[Create, unlock or restore]
  Mode -->|Workspace| Login[Sign in]
  Login --> Home[Overview]
  Vault --> Home
  Home --> Calendar[Calendar]
  Home --> Groups[Split bills]
  Home --> Reports[Reports]
  Home --> More[More]
  More --> Tools[Accounts, limits and schedules]
  More --> Local[Collect and CC Manager]
  More --> Assistant[Finance Assistant]
  More --> Travel[Travel Mode]
  Travel --> Groups
  Home --> Account[Profile, privacy and backup]
  Home --> History[Transaction detail]
  Calendar --> History
  Account -->|Lock or sign out| Start
```

Flutter has five bottom destinations. Overview includes history. More contains Collect, CC Manager, the finance assistant, Travel Mode and ledger tools. Open Settings with the top profile icon or More → Profile and settings. The top bar also provides currency and lock controls. On web, the sidebar adds Transactions, Accounts, Budgets, Collect, CC Manager, Finance Assistant and Travel Mode. On narrow screens use More for additional destinations. The account button opens account and privacy actions. Theme and currency controls change presentation and the selected book respectively.

## Sign in and leave safely

```mermaid
flowchart TD
  Origin[Check server origin] --> Options[Read enabled methods]
  Options --> Password[Password]
  Options --> Phone[Phone challenge and code]
  Options --> Google[Google browser consent]
  Google --> Callback[Verify callback and mobile exchange if needed]
  Callback --> Session{Session issued?}
  Phone --> Session
  Password --> Session
  Session -->|No| Options
  Session -->|Yes| Client[Browser cookie or native bearer]
  Client --> Revoke[Sign out here or everywhere]
```

Leaving a mobile ledger with Lock closes local access. Use the connected sign-out controls to revoke sessions. Account deletion has a separate confirmation. Shared history may remain under a former-member label. Check exported copies separately.

## Record a purchase

```mermaid
flowchart TD
  Day[Pick date and currency] --> Type{Entry type}
  Type --> Income[Income]
  Type --> Expense[Expense]
  Income --> Form[Enter amount and category]
  Expense --> Form
  Form --> Validate{Valid minor units?}
  Validate -->|No| Form
  Validate -->|Yes| Book[Save to active book]
  Book --> Summary[Refresh totals and history]
  Book --> Limits[Recalculate budget usage]
  Summary --> Detail[Inspect, repeat or void]
```

## Share a bill

For separate private vaults on Flutter or the static sync web build, **Split bills → Encrypted groups** opens the [pairing and sharing workflow](PROJECT_WORKFLOW.md#encrypted-groups). The regular group flow follows below.

```mermaid
flowchart TD
  Group[Create or open group] --> Mode{Connected?}
  Mode -->|Yes| Invite[Invite or join by code]
  Mode -->|No| Labels[Add local people]
  Invite --> Bill[Record amount and payers]
  Labels --> Bill
  Bill --> Parts[Allocate participant shares]
  Parts --> Net[Review suggested payments]
  Net --> Paid[Pay outside SpendMeld and record]
  Paid --> Confirm{Recipient approval needed?}
  Confirm -->|Online| Review[Confirm or reject]
  Review --> Net
  Confirm -->|Offline| Net
```

## Collect a payment

```mermaid
flowchart TD
  ID[Enter payee and UPI ID] --> Check{Valid input?}
  Check -->|No| Correct[Correct ID or amount]
  Correct --> ID
  Check -->|Yes| URI[Encode INR request locally]
  URI --> Preview[Review payment popup]
  Preview --> PNG[Download or share PNG]
  Preview --> Copy[Copy ID]
  Preview --> Scan[Payer scans and verifies name]
  PNG --> Scan
  Scan --> Bank[Check receipt independently]
```

[Feature details and storage](FEATURE_GUIDE.md) · [Walkthrough](USER_GUIDE.md)
