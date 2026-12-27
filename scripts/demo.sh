#!/usr/bin/env bash
# Only the development Compose project exposes this database service.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  insert|delete) action=$1 ;;
  *) echo "Usage: bash scripts/demo.sh insert|delete [email-or-account-id]" >&2; exit 2 ;;
esac
account=${2:-}
if [[ -z "$account" ]]; then
  read -r -p 'SpendMeld email or Account ID (Settings): ' account
fi
if [[ -z "$account" || $# -gt 2 ]]; then
  echo 'Supply one email or Account ID.' >&2
  exit 2
fi

docker compose -f compose.yaml exec -T db psql -X -q -v ON_ERROR_STOP=1 \
  -U outlay_owner -d outlay -v account="$account" -v action="$action" < scripts/demo.sql
