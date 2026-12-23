#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
dest="../outlay-schema-$(date -u +%Y%m%dT%H%M%SZ).sql"
set -C
docker compose exec -T db pg_dump -U outlay_owner -d outlay --no-owner --no-privileges --schema-only > "$dest"
docker compose exec -T db pg_dump -U outlay_owner -d outlay --no-owner --no-privileges --data-only --table=public.migrations --inserts >> "$dest"
printf 'Created %s\n' "$dest"
