# HTTP API

The public base path is /api. Set X-Currency to an uppercase supported ISO code for all financial operations. Omission selects INR. Amounts are integer minor units, with JPY, KRW and VND having zero decimal places. The list is defined in apps/api/src/contracts.ts. Use the same web origin. For browser writes include Content-Type application/json, X-Outlay with value 1 and a JSON body, even for DELETE. Browsers supply Origin and the session cookie. For native HTTP send X-Outlay with value native, use the returned session in the Authorization Bearer header and never store it in a URL. Native release builds require HTTPS. Flutter debug builds also accept loopback and the Android emulator gateway over HTTP. The app uses the public web host including its /api proxy.

| Method and route | Body or query | Behavior |
| --- | --- | --- |
| GET /options | none | Enabled authentication methods and public workspace flags |
| POST /phone/start | phone | Start SMS verification |
| POST /phone/verify | challenge, code, optional name | Create or resume a verified account and issue a session |
| POST /account/profile | name | Update the authenticated display name, up to 40 characters |
| POST /account/password | current, next | Verify current email password, change it and end other sessions. Five attempts per ten minutes |
| POST /account/phone/start | phone | Start linking a number in a recent primary session |
| POST /account/phone/verify | challenge, code | Link a verified number to the same session owner |
| DELETE /account/phone | empty object | Unlink a number and revoke phone sessions |
| GET /google/start | optional device challenge | Starts the Google browser flow |
| GET /google/callback | Google authorization code and state | Verifies the ID token and issues a browser session or one-time mobile code |
| POST /google/mobile | code, verifier | Exchanges the return code and original device secret for a session |
| GET /wallets | none | Balances for signed-in user and selected currency |
| POST /wallets | name, kind, opening | Create a private account |
| POST /transfers | requestId, src, dst, day, amount | Move money between two owned accounts |
| DELETE /transfers/{id} | empty object | Reverse a movement |
| GET /templates | none | Reusable transactions |
| POST /templates | source | Bookmark a personal entry |
| DELETE /templates/{id} | empty object | Remove a bookmark |
| GET /statement | period YYYY or YYYY-MM | Consistent entries, budgets and transfers for local report generation |
| GET /groups/inbox | none | Pending invitations for the current account |
| POST /groups/{id}/ask | email or phone | Owner invites a registered user without disclosing whether they exist |
| POST /groups/{id}/reply | accept boolean | Accept in the group currency, or decline |
| POST /groups/{id}/archive | archived boolean | Owner can archive settled groups and reopen them |
| POST /register | name, email, password | Creates an account and starts a session |
| POST /login | email, password | Starts a session |
| GET /me | none | Current user and canManageBackups flag |
| GET /backups | none | Admin schedule, worker state, latest success and ten recent runs |
| PUT /backups | enabled, time, timezone, weekday | Admin replaces the schedule for the database |
| POST /backups/run | empty object | Admin queues a manual backup, returning HTTP 202 |
| POST /logout | all boolean | Revokes current or all sessions |
| DELETE /account | password | Removes personal information, redacts shared authorship and revokes sessions |
| GET /report | month YYYY-MM | Six months of totals and current category spending and budgets |
| GET /entries | month, optional category, search, offset | Personal transactions including allocated expenses |
| GET /export | same filters | CSV of up to 10,000 rows |
| POST /entries | See below | Creates a personal or group item |
| DELETE /entries/{id} | empty object | Payer voids an income or expense |
| GET /schedules | none | Active personal rules and next posting dates |
| DELETE /schedules/{source} | empty object | Stops future postings |
| PUT /budgets | month, category, amount | Replaces a monthly limit. Zero removes it |
| GET /groups | none | Account’s groups and net balances |
| POST /groups | name, optional method | Creates group and owner membership |
| POST /groups/{id}/invite | empty object | Owner rotates invitation |
| DELETE /groups/{id}/invite | empty object | Owner revokes invitation |
| POST /groups/join | code | Consumes invitation |
| GET /groups/{id} | optional offset | Members, suggested transfers and shared activity |
| POST /groups/{id}/pay | requestId, to, amount | Debtor records a pending external payment |
| POST /groups/{id}/decision | entry, accept boolean | Recipient confirms or rejects. Sender can cancel |

## Example shared expense

Use the IDs returned by the group endpoints and a fresh random UUID per financial operation. INR uses integer paise. This example divides ₹1,200 into ₹900 and ₹300.

```json
{
  "requestId": "32effd82-8fb7-4583-b46c-b5eb7dd2fcc3",
  "title": "Trip dinner",
  "day": "2026-12-20",
  "category": "Food",
  "kind": "expense",
  "amount": 120000,
  "group": "e3512476-b38b-42c8-8f3a-967cf503fb03",
  "split": {
    "method": "percent",
    "parts": [
      {"uid": "858ce833-255b-4b71-9aac-c7b44b90bb1e", "value": 7500},
      {"uid": "50deba65-fc47-4bf4-aea5-5905b338dd91", "value": 2500}
    ]
  }
}
```

Use equal with value 1 per participant, exact with minor units, percent with basis points totaling 10000, shares with nonnegative integer weights, or adjustment with each person’s extra cost and the remainder divided evenly. For multiple payers, add a contributions array of {uid, amount} objects summing to the total. The author must contribute and may void the bill. For personal entries optionally include wallet (UUID), tags, note and subcategory. Only active group members can participate. For personal transactions omit group and split. Choose expense or income and optionally set monthly to true.

Errors return JSON with an error string. Expect 400 for invalid input, 401 for expired credentials, 403 for invalid write context or password, 404 for inaccessible records, 409 for conflicts, 413 for oversized bodies, 429 for throttling and 503 for saturated password processing. On uncertain network outcomes, check history before creating another request ID.

The API container exposes /health and /ready internally. NGINX only forwards /api routes. The public website includes /privacy and /delete-account.

## Phone verification

GET /api/options returns flags for Google, passwords and registration, a phone provider of `off`, `local` or `twilio` and the public workspace mode and optional alternate site URL. The browser uses a host-only HTTP-only cookie. On native clients send `X-Outlay: native` for both calls and keep the returned bearer token in memory.

1. POST `/api/phone/start` with `{"phone":"+12025550123"}` on the default developer stack. The public response contains `challenge`, `expiresIn` and `retryIn`. Retain the challenge in memory. Read the latest six digits from the separate [localhost inbox](http://localhost:8025). For live delivery, provide a permitted E.164 number instead.
2. POST `/api/phone/verify` with the original `challenge`, a six-digit string `code`, and optionally a display `name` for a new member. Keep leading zeroes. A verified number signs into its existing account, or creates one when unclaimed. The display name of an existing member remains unchanged.
3. To link an existing account, use the /account/phone routes with the same original Google or password session throughout. Send the verification within five minutes of primary login. The claim stays tied to the session and client type. The server rejects numbers already owned by another user. A successful link returns only the last four digits. Removing a link revokes its phone sessions.
4. GET `/api/me` returns the user ID, name, nullable email, Google flag, nullable last four phone digits and viaPhone flag. A phone-only or Google account confirms deletion using DELETE as the password value in a recent session. A password account requires its password even when the user signed in by phone.

The code is valid only for the current challenge. A successful response consumes it. Invalid, exhausted and expired challenges return 400. Disabled methods and stale linking sessions return 403, conflicts 409, throttling 429 and unavailable provider responses 503. No verification endpoint returns the OTP. SpendMeld never sends an invitation SMS.


## Server backups

All three routes require an authenticated session whose user ID equals the server's `BACKUP_ADMIN_ID`. Anonymous requests receive 401. Other accounts receive 403. The role never comes from the request body. No endpoint accepts a directory, command, key, credentials, filename or arbitrary cron expression.

An example `PUT /api/backups` body schedules 02:00 every day in India.

```json
{"enabled":true,"time":"02:00","timezone":"Asia/Kolkata","weekday":null}
```

Use a 24-hour time and a supported named timezone. Use `null` for daily or an integer from 0 for Sunday to 6 for Saturday. To disable future runs send the same fields with `enabled` false. Invalid or extra fields return 400.

Status includes `enabled`, `time`, `timezone`, `weekday`, `cron`, `online`, `lastCheck`, `pending`, `keep`, `lastSuccess` and `history`. History includes the run ID, whether scheduled, timestamps, status, filename, bytes, SHA-256 and a sanitized diagnostic when applicable. A past success can remain in history after file rotation.

Send `{}` to `POST /api/backups/run`. A 202 means queued. Check the next status for completion. A pending or running job or a missing worker heartbeat within three minutes returns 409. The API limits manual requests to six per hour and schedule changes to 30 per ten minutes, including repeated valid requests. An exceeded rate limit returns 429. See [BACKUPS.md](BACKUPS.md) for host recovery.
