# Your first month

1. Create an offline vault with a unique passphrase of 12–128 characters or sign in to a trusted workspace. Check the currency before adding a record.
2. In Overview add ₹10,000 of income. Add ₹400 of groceries under Food. With no other entries your net savings should read ₹9,600. Open Calendar and inspect the purchase date.
3. Set a Food limit of ₹2,000 for the same month. You should have ₹1,600 left. If the totals differ, check the period, shared expenses and currency.
4. In Split bills create a two-person group. Add a person offline or invite a member online. Record a ₹600 bill paid by you, split equally. The other person owes ₹300. Only record a repayment after money moves. Online recipients must confirm.
5. To request that amount open Collect on web or More → Receive via UPI on mobile. Copy your exact ID from your payment app and check the recipient name. Set ₹300 and omit sensitive notes. Generate the QR and check the amount. Use Download QR to choose a file, Share QR to send it or Copy UPI ID to paste just the address. On browsers without file sharing, share the downloaded file manually.
6. Verify the credit with your bank. Close the popup. A QR never creates income or clears the group balance automatically.
7. Open Reports and select the month for a statement. Export an encrypted vault separately before moving devices. Test recovery on a spare device before deleting the original. Lock the app when finished.

[Find a screen](FEATURE_GUIDE.md) · [Resolve a problem](TROUBLESHOOTING.md)

## Invite a friend to split bills

Choose **Encrypted groups** inside a local Flutter vault or the optional sync web profile to [pair by QR or invitation](ENCRYPTED_GROUPS.md#pair-two-friends). Personal exports exclude these groups. Ordinary local groups still live on one device.

For an account-based workspace, both people need individual accounts on the same reachable SpendMeld server. For a phone use its trusted HTTPS origin. A localhost address points back to the device using it.

1. On mobile open **Settings → Switch workspace**, turn on **Use remote database**, connect and sign in. Switching leaves existing offline bills on the device.
2. Choose the currency, open **Split bills** and create a group in that workspace.
3. As owner, open **Invite → Share via WhatsApp or Messages → Share invite**. Choose an installed messaging app. On web, choose **Invite → Generate code** and share or copy the invitation.
4. Your friend signs in at the same origin, selects the same currency and opens **Split bills → Join by code** on mobile or **Join** on web. Enter just the code.
5. Refresh the group. Each code works once for 24 hours. Generating another invalidates the previous code. Revoke unused codes and share privately because joining exposes the group history.

## Profile and passwords

Open the mobile profile icon or **Account settings** on web. Edit your display name, choose a ledger currency, switch appearance and manage access. Connected accounts also have phone, sign-out and deletion options. Only authorized administrators see server backups.

Choose **Change vault passphrase** offline, **Change account password** for email login or **Change card password** for this device’s locker. Enter the current secret, then enter a different 12–128 character password twice. An online password change ends other sessions. Google and phone sign-in use their providers. A local vault change locks the book. Unlock with the new passphrase and export a fresh encrypted backup. Older exports still need the previous passphrase. Forgotten local passwords cannot be recovered.

## Collect by bank transfer

Choose **More → Bank transfer card** on mobile or **Collect → Bank transfer card** on web. Enter the account holder, bank, account number twice, IFSC and account type. Review the entire number, including leading zeros. The form checks format and matching entries. It cannot verify account ownership. Export a PNG or PDF using the mobile share sheet or browser download buttons. These readable files contain the full number. Send them privately. The form does not save a payment method, move funds or reconcile a bill.

## Collect on the web

These Chromium screenshots use synthetic data. The first shows desktop light mode and the second shows dark mode at 320 × 568.

![Desktop collection dialog](screens/Collect.png)

![Compact collection dialog](screens/Collect-dark.png)

## Personal card locker

Open **CC Manager** on web or **More → CC Manager** on mobile. Choose a separate passphrase of at least 12 characters. Use **Last four only** for everyday references. Existing references stay available.

For your own card on a trusted personal device, choose **Full card** under Storage on web or use the **Full card** button on mobile. Enter issuer, network, cardholder name, full number, MM/YY expiry and the three or four digit CVV. Saving the number with the CVV raises the risk if your device is compromised. Never enter a PIN. Validation checks format and number checksum only. It cannot verify ownership or whether the card is active.

Only the ending is displayed after saving. Choose **Show details**, enter the locker passphrase again and reveal for up to 15 seconds. Choose **Hide details** sooner or lock the entire locker. Remove a record to delete it. For a replacement card save a new record and remove the old one. The locker has no server sync or forgotten-password recovery and is excluded from SpendMeld reports and backups. Clear the locker before giving away a device.

## Finance tools on web, Android and iOS

Open **More → Personal finance** on Android or iOS. In the web panel use **CC Manager**, **Finance Assistant** or **Travel Mode** in the sidebar, or **More** on a narrow screen. Change your theme, ledger currency and passwords from **Settings**. A connected trip is shared across clients on the same server and ledger currency. Card statements are local to each browser or device.

- **CC Manager** keeps existing cards and their separate locker password. Choose **Track statement** on a card. Use the current ledger currency for the first statement. Update the balance, limit, statement date, payment date and optional monthly EMI and remaining count manually. A zero balance marks the statement paid. The latest snapshot replaces the previous one. Nothing is debited or scheduled. Locker contents stay outside ledger backups.
- **Personal AI Finance Assistant** matches short English questions to examples locally. Try “Food spending last month”, “Top expenses”, “Income”, “Savings” or “How many transactions?”. Select a period and ask about one category at a time. Income minus expenses is a period total, not an account balance. The selected statement includes your share of group expenses. Connected workspaces may fetch statements from your server. Questions are not sent to an AI service. Check the period and category in the answer because unsupported wording may be misclassified.
- **Travel Mode** creates a Split bills group in the active ledger currency. The shared group name includes the budget, so keep its format intact. Reopen the trip to add members, invite friends on a connected server, record bills or settle balances. Posted group expenses count against the budget, while settlements do not. Use **Convert and split** for foreign purchases. For a USD purchase with an INR ledger, enter the INR cost of one USD. Review the converted amount and choose shares. Rates are manual and the original amount and rate appear in the editable description.
