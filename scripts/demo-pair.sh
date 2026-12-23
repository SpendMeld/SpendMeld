#!/bin/sh
# Two fully isolated test installations emulate local and remote on one computer.
set -eu
cd "$(dirname "$0")/.."
umask 077
pair() {
  mode=$1
  site=$2
  alternate=$3
  port=$4
  envfile=".env.pair-$mode"
  if [ ! -e "$envfile" ]; then
    (set -C; printf 'POSTGRES_PASSWORD=%s\nOUTLAY_PASSWORD=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" >"$envfile")
  fi
  export APP_ORIGIN="$site" ALTERNATE_WORKSPACE_URL="$alternate" WEB_PORT="$port" WORKSPACE_MODE="$mode"
  export SMS_PROVIDER=off
  unset GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET TWILIO_API_KEY_SID TWILIO_API_KEY_SECRET TWILIO_VERIFY_SERVICE_SID
  export PASSWORD_LOGIN=yes PASSWORD_REGISTRATION=yes
  unset POSTGRES_PASSWORD OUTLAY_PASSWORD
  if [ "$operation" = up ]; then
    docker compose -p "outlay-pair-$mode" --env-file "$envfile" -f compose.yaml up -d --build --wait
  else
    docker compose -p "outlay-pair-$mode" --env-file "$envfile" -f compose.yaml down
  fi
}
operation=${1:-up}
case "$operation" in up|down) ;; *) echo "Choose up or down." >&2; exit 1;; esac
pair local http://localhost:8080 http://127.0.0.1:8081 8080
pair remote http://127.0.0.1:8081 http://localhost:8080 8081
