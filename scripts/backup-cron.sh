#!/bin/sh
# Invoke once per minute from a trusted operator's crontab.
set -eu
cd "$(dirname "$0")/.."
exec docker compose "$@" --profile backups run --rm --no-deps -T backup tick
