#!/usr/bin/env bash
# Recovery drill only. Always creates a fresh database on the selected server.
set -euo pipefail
umask 077
if [[ $# != 2 ]];then echo 'Usage: bash scripts/restore-backup.sh FILE.dump.age IDENTITY.agekey' >&2;exit 1;fi
archive=$1
identity=$2
: "${PGHOST:?Select the recovery PostgreSQL host}" "${PGUSER:?Set the recovery owner role}"
case "$PGHOST" in 127.0.0.1|localhost|::1) ;; *) [[ ${PGSSLMODE:-} = verify-full ]] || { echo "Use PGSSLMODE=verify-full on the recovery host." >&2;exit 1; };; esac
[[ -f "$identity" && -f "$archive" && -f "$archive.sha256" ]] || { echo "Missing archive, checksum or key." >&2;exit 1; }
expected=$(awk 'NR==1 {print $1}' "$archive.sha256")
actual=$(openssl dgst -sha256 -r <"$archive" |awk '{print $1}')
[[ "$expected" =~ ^[0-9a-f]{64}$ && "$expected" = "$actual" ]] || { echo "Checksum mismatch." >&2; exit 1; }
# Authenticate the whole encrypted stream before creating a database.
age -d -i "$identity" <"$archive" >/dev/null
target="outlay_restore_$(date -u +%Y%m%d_%H%M%S)_$(openssl rand -hex 4)"
createdb --no-password --template=template0 "$target"
printf 'Recovery database %s\n' "$target"
psql -X -w -v ON_ERROR_STOP=1 -d "$target" -c "REVOKE CONNECT ON DATABASE $target FROM PUBLIC; REVOKE CREATE ON SCHEMA public FROM PUBLIC;"
age -d -i "$identity" <"$archive" |
 pg_restore --no-password --exit-on-error --single-transaction --no-owner --no-privileges --schema=public --dbname="$target"
psql -X -w -v ON_ERROR_STOP=1 -d "$target" <<'SQL'
REVOKE ALL ON FUNCTION erase_account(uuid,text) FROM PUBLIC;
INSERT INTO backup_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM balances GROUP BY gid HAVING sum(net)<>0) THEN RAISE EXCEPTION 'Group balance mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM sessions) OR EXISTS(SELECT 1 FROM login_flows) OR EXISTS(SELECT 1 FROM phone_challenges)
    OR EXISTS(SELECT 1 FROM mobile_codes) OR EXISTS(SELECT 1 FROM limits)
    OR EXISTS(SELECT 1 FROM invitations) OR EXISTS(SELECT 1 FROM invites) OR EXISTS(SELECT 1 FROM backup_runs)
    OR EXISTS(SELECT 1 FROM backup_settings WHERE enabled OR requested_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Unexpected restored session or schedule'; END IF;
END $$;
SELECT (SELECT count(*) FROM migrations) AS migrations, (SELECT count(*) FROM entries) AS entries;
SQL
printf 'Restore verified in %s. Production connection settings are unchanged.\n' "$target"
