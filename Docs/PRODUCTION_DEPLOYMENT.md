# Production rollout

1. Read [setup and upgrades](SpendMeld-Setup.md) and [security](SECURITY.md). Prepare a separate PostgreSQL instance with TLS verification, a migration owner and a restricted runtime user. Test recovery from an encrypted backup.
2. Copy .env.prod.example to .env.prod outside version control, restrict access and supply host, database, both passwords, exact public HTTPS origin, privacy information and at least one working sign-in method. Use your provider callback URLs. Disable the demo inbox.
3. Put the loopback web port behind your HTTPS ingress. NGINX serves the static site and proxies /api/ to the private API. It replaces incoming forwarded addresses. Review trusted proxy configuration before enabling per-client limits behind another ingress. Keep database and API ports private.
4. Run the following on the deployment host.

```sh
docker compose --env-file .env.prod -f compose.prod.yaml config -q
docker compose --env-file .env.prod -f compose.prod.yaml up -d --build --wait
docker compose --env-file .env.prod -f compose.prod.yaml ps -a
```

Check migration exit status, sign-in, a test purchase, report generation, UPI preview and logout. Configure the optional [backup worker](BACKUPS.md) and verify a restore to another database. On failure stop writes, inspect sanitized logs, roll back to compatible application images and restore to a separate instance if the schema requires it. Preserve existing volume and project names.

## Upgrading the account settings API

Deploy the matching API and rerun the owner migration job with `GRANT_RUNTIME=yes` to grant the runtime role column-level updates on `users.name` and `users.hash`. The Compose migration service already sets this flag. Do not give the API database owner privileges. Verify an email user can edit their name and change a known password, and that another session is revoked. Offline vault and card password changes run on the device.
