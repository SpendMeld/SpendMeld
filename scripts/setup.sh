#!/bin/sh
# Optional, only for an empty local database volume.
set -eu
cd "$(dirname "$0")/.."
umask 077
set -C
command -v openssl >/dev/null
db=$(openssl rand -hex 32)
app=$(openssl rand -hex 32)
sed "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$db/;s/^OUTLAY_PASSWORD=.*/OUTLAY_PASSWORD=$app/" .env.example > .env
echo 'Created a private .env for local development.'
