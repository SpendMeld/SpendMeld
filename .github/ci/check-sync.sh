#!/usr/bin/env bash
# Never install this test-only Auth shim in a real project.
set -euo pipefail
cd "$(dirname "$0")/../.."
if ! command -v initdb >/dev/null; then
  export PATH="$(pg_config --bindir):$PATH"
fi
umask 077
tmp="$(mktemp -d /tmp/spendmeld.XXXXXXXX)"
trap 'if [[ -n ${server:-} ]]; then kill "$server" 2>/dev/null || true; fi; pg_ctl -D "$tmp/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
unset PGSERVICE PGHOSTADDR PGOPTIONS
export PGUSER=postgres PGHOST=127.0.0.1 PGPORT="$((20000+RANDOM))" PGDATABASE=postgres
PGPASSWORD="$(openssl rand -hex 32)"
export PGPASSWORD
printf '%s\n' "$PGPASSWORD" > "$tmp/password"
initdb -U "$PGUSER" --pwfile="$tmp/password" -A scram-sha-256 -E UTF8 --locale=C -D "$tmp/db" >/dev/null
pg_ctl -D "$tmp/db" -o "-c wal_level=logical -p $PGPORT -h 127.0.0.1 -c unix_socket_directories=''" -l "$tmp/log" start || { cat "$tmp/log"; exit 1; }
psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('sm.test_user',true)::uuid
$$;
grant usage on schema auth to authenticated;
create publication supabase_realtime;
\i deploy/supabase/groups.sql
\i deploy/supabase/groups.sql
do $$
begin
  if (select count(*) from pg_proc where pronamespace='public'::regnamespace
      and proname in ('sm_sync','sm_groups') and not prosecdef
      and has_function_privilege('authenticated',oid,'execute')
      and not has_function_privilege('anon',oid,'execute')) <> 2
    or has_schema_privilege('authenticated','sm_private','usage')
    or has_table_privilege('authenticated','sm_private.events','select')
  then raise exception 'Unexpected grant or security mode on group RPCs'; end if;
end $$;
SQL
# Use distinct databases so that the migration fixture starts empty.
createdb -T postgres source_fixture
createdb relay_fixture
psql -d relay_fixture -Xq -f deploy/relay/setup.sql
psql -d relay_fixture -Xq -f deploy/relay/setup.sql
export RELAY_PASSWORD="$(openssl rand -hex 32)"
psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
\getenv pw RELAY_PASSWORD
alter role sm_relay password :'pw';
SQL
export PORT="$((40000+RANDOM%20000))"
export RELAY_DATABASE_URL="postgresql://sm_relay:$RELAY_PASSWORD@$PGHOST:$PGPORT/relay_fixture"
env -i PATH="$PATH" RELAY_DATABASE_URL="$RELAY_DATABASE_URL" RELAY_WEB_ORIGIN=https://spendmeld.test PORT="$PORT" \
  node deploy/relay/server.mjs >"$tmp/relay.log" 2>&1 &
server=$!
for _ in {1..80};do
  if grep -q 'relay ready' "$tmp/relay.log"; then break; fi
  if ! kill -0 "$server"; then cat "$tmp/relay.log"; exit 1; fi
  sleep .1
done
grep -q 'relay ready' "$tmp/relay.log"
(cd application && dart tool/check_sync.dart)
if [[ "${1:-}" == "--browser" ]]; then
  VITE_SYNC_URL= VITE_SUPABASE_URL=https://localexample.supabase.co \
    VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_examplelocaltest \
    npm run sync -w @outlay/web
  mv apps/web/dist-sync "$tmp/source"
  VITE_SYNC_URL=https://relay.test VITE_SUPABASE_URL= VITE_SUPABASE_PUBLISHABLE_KEY= \
    npm run sync -w @outlay/web
  PGDATABASE=source_fixture SOURCE_BUILD="$tmp/source" node scripts/sync-browser.mjs
else
  (cd application && dart compile js --csp -O2 tool/sync_web.dart -o "$tmp/sync.js")
fi
(cd application && dart tool/check_relay.dart "http://127.0.0.1:$PORT")
