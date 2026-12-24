# API client quick start

See the [route catalog, examples and error cases](API.md). Use the workspace origin and append /api once. Check enabled providers before offering sign-in.

```sh
curl --fail --silent --show-error http://localhost:8080/api/options
```

After native sign-in, send the session as an Authorization bearer header with X-Outlay set to native. Browser writes use same-origin cookies, X-Outlay set to 1 and JSON. For both clients send X-Currency on financial requests. Never put credentials in URLs or diagnostic screenshots.

| Task | Request | Client handling |
| --- | --- | --- |
| Load accounts | GET /api/wallets | Display balances in the active currency |
| Export April | GET /api/statement?period=2026-04 | Render the statement locally |
| Review invitations | GET /api/groups/inbox | Let the signed-in user decide |
| Request admin backup | POST /api/backups/run with {} | A 202 means queued. Check worker status before reporting completion |

Validate amounts in minor units. On an expired session sign in again. On a conflict refresh before retrying. On rate limiting wait for the indicated interval. The local QR renderer has no API endpoint.
