#!/usr/bin/env bash
# Use on the API host. The worker receives only a public age recipient.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
file=${1:-.env}
case "$file" in .env|.env.prod) ;; *) echo "Choose .env or .env.prod" >&2;exit 1;; esac
if [[ "$file" == .env && ! -e "$file" && ! -L "$file" ]]; then (set -C; : > "$file"); fi
if [[ ! -f "$file" || -L "$file" ]];then
 echo "Start the selected installation first. Missing regular environment file." >&2;exit 1
fi
if grep -Eq '^[[:space:]]*(export[[:space:]]+)?BACKUP_(ADMIN_ID|RECIPIENT|KEEP)[[:space:]]*=' "$file";then
 echo "Backup configuration exists. Keep your original key and edit the settings privately." >&2;exit 1
fi
read -r -p 'Account ID from Account settings (Enter for CLI only) > ' admin
if [[ -n "$admin" && ! "$admin" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$ ]];then
 echo "Enter your account UUID." >&2;exit 1
fi
read -r -p 'Successful copies to keep [14] > ' keep
keep=${keep:-14}
if ! [[ "$keep" =~ ^[1-9][0-9]{0,3}$ && "$keep" -le 3650 ]];then echo "Use 1 to 3650." >&2;exit 1;fi
read -r -p 'Public age1 recipient (Enter to generate a new recovery key) > ' recipient
if [[ -z "$recipient" ]];then
 mkdir -p "$HOME/.config/outlay"
 keydir=$(mktemp -d "$HOME/.config/outlay/backup.XXXXXXXX")
 identity="$keydir/identity.agekey"
 if command -v age-keygen >/dev/null;then
    age-keygen -o "$identity"
    recipient=$(age-keygen -y "$identity")
 else
    docker build --target backup -f apps/api/Dockerfile -t spendmeld-backup-tools:0.5.0 .
    docker run --rm --network none --entrypoint age-keygen spendmeld-backup-tools:0.5.0 >"$identity"
    recipient=$(docker run --rm -i --network none --entrypoint age-keygen spendmeld-backup-tools:0.5.0 -y <"$identity")
 fi
 chmod 600 "$identity"
 printf 'Private recovery key saved in %s\nCopy it to secure offline storage. Losing it prevents recovery.\n' "$identity"
fi
if ! [[ "$recipient" =~ ^age1([a-z0-9]{58}|pq1[a-z0-9]{1952})$ ]];then echo "Use a public age recipient." >&2;exit 1;fi
printf '\nBACKUP_ADMIN_ID=%s\nBACKUP_RECIPIENT=%s\nBACKUP_KEEP=%s\n' "$admin" "$recipient" "$keep" >>"$file"
printf 'Saved public settings in %s. Start the backups profile, then enable a schedule in Account settings or the CLI.\n' "$file"
