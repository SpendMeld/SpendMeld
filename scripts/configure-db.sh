#!/usr/bin/env bash
# Run on the private API host, in an interactive terminal. No secrets on command lines.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
set -C
if [[ -e .env.remote ]]; then
  echo 'An .env.remote already exists. Edit it in your private editor.' >&2
  exit 1
fi
read -r -p 'Public SpendMeld HTTPS origin (no path) > ' origin
read -r -p 'Private PostgreSQL hostname or IP > ' host
read -r -p 'PostgreSQL port [5432] > ' port
read -r -p 'Database [outlay] > ' database
read -r -p 'Runtime username [outlay_app] > ' runtime
read -r -s -p 'Runtime password > ' runtime_pass
printf '\n'
read -r -p 'Migration owner [outlay_owner] > ' owner
read -r -s -p 'Migration password > ' owner_pass
printf '\n'
port=${port:-5432}
database=${database:-outlay}
runtime=${runtime:-outlay_app}
owner=${owner:-outlay_owner}
if ! [[ "$origin" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?$ && "$host" =~ ^[A-Za-z0-9.:-]+$ && "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]]; then
  echo 'Check the origin, host and port.' >&2
  exit 1
fi
for name in "$database" "$owner" "$runtime"; do
  if ! [[ "$name" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
    echo 'Use a simple lowercase role and database name.' >&2
    exit 1
  fi
done
if [[ "$owner" = "$runtime" || "$runtime_pass" = "$owner_pass" || -z "$runtime_pass" || -z "$owner_pass" ]]; then
  echo 'Use separate roles and distinct passwords.' >&2
  exit 1
fi
for password in "$runtime_pass" "$owner_pass"; do
  if [[ "$password" = *"'"* || "$password" = *'\'* ]]; then
    echo "For passwords with single quotes or backslashes use your secret manager instead." >&2
    exit 1
  fi
done
{
 printf 'APP_ORIGIN=%s\nPGHOST=%s\nPGPORT=%s\nPGDATABASE=%s\nPGUSER=%s\nPGOWNER=%s\n' "$origin" "$host" "$port" "$database" "$runtime" "$owner"
 printf "PGPASSWORD='%s'\nPGOWNER_PASSWORD='%s'\n" "$runtime_pass" "$owner_pass"
 printf 'GOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nPASSWORD_LOGIN=no\nPASSWORD_REGISTRATION=no\nVITE_PRIVACY_CONTACT=\nVITE_PRIVACY_DETAILS=\n'
 cat <<'EOF'
ALTERNATE_WORKSPACE_URL=
SMS_PROVIDER=off
SMS_PREFIXES=+91
TWILIO_VERIFY_SERVICE_SID=
TWILIO_API_KEY_SID=
TWILIO_API_KEY_SECRET=
WEB_PORT=8080
EOF
} >.env.remote
echo 'Saved .env.remote with private permissions. Configure Google OAuth or Twilio Verify before starting this stack.'
