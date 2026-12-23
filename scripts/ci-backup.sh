#!/usr/bin/env bash
# Only run on an ephemeral GitHub Actions stack with browser fixtures.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 1
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
dc() { docker compose -f compose.yaml -f compose.sms-dev.yaml --profile backups "$@"; }
db() { dc exec -T db "$@"; }
dc build backup
dc run --rm -T --no-deps --entrypoint age-keygen backup > "$tmp/key"
BACKUP_RECIPIENT=$(dc run --rm -T --no-deps --entrypoint age-keygen backup -y < "$tmp/key")
export BACKUP_RECIPIENT
dc run --rm -T --no-deps backup tick | grep -qx idle
dc run --rm -T --no-deps backup run
db createdb -U outlay_owner outlay_ci_copy
dc run --rm -T --no-deps --entrypoint sh backup -ec '
  cd /backups
  sha256sum -c *.sha256 >&2
  age -d -i - ./*.dump.age
' < "$tmp/key" | db pg_restore -U outlay_owner --exit-on-error --single-transaction --no-owner --no-privileges --schema=public -d outlay_ci_copy
count=$(db psql -U outlay_owner -d outlay -XAtqc 'SELECT count(*) FROM entries')
test "$count" -gt 0
test "$(db psql -U outlay_owner -d outlay_ci_copy -XAtqc 'SELECT count(*) FROM entries')" = "$count"
test "$(db psql -U outlay_owner -d outlay_ci_copy -XAtqc 'SELECT count(*) FROM sessions')" = 0
