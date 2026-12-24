# Troubleshooting

| Symptom | Check and recovery |
| --- | --- |
| Empty dashboard | Check server host, local vault, currency and period before adding another transaction. Pull down to refresh on mobile |
| Phone code missing | In development check localhost port 8025. In production check enabled provider and allowed country prefixes. Respect rate limits |
| Connected writes rejected | Verify exact origin and HTTPS. Use the web host without /api in Flutter. Check the session before retrying |
| UPI request rejected | Copy the registered address with @handle. A number needs its linked ID. Use a positive INR amount with at most two decimals or leave it blank |
| Scan fails | Set normal brightness, keep the white border, shorten the note and scan the original PNG. Verify the recipient before approving |
| Copy or share unavailable | Use HTTPS or localhost for browser permissions. Download the PNG or select the ID manually. On mobile use the system file picker and check free space |
| Flutter packages fail | Check the pinned SDK, network and trusted CA certificates. Retry locked resolution. Do not disable certificate checks |
| iOS export fails | Check team, profile expiry, distribution identity, bundle ID and unique build number. Confirm Xcode and CocoaPods versions |
| No release assets | Inspect tag version, main ancestry, required secrets, approvals, upload status and any existing draft. Failed builds must stay unpublished |
| Backup job stalls | Check the backups profile, worker heartbeat and writable storage. Restore into a disposable database before changing production |

Report failures with the commit, sanitized steps and device version. Remove UPI IDs, QR images, session data and account details.
