#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
set -C
command -v openssl >/dev/null
db=$(openssl rand -hex 32)
app=$(openssl rand -hex 32)
printf 'APP_ORIGIN=http://localhost:8080\nPOSTGRES_PASSWORD=%s\nOUTLAY_PASSWORD=%s\n' "$db" "$app" > .env
echo 'Created .env for http://localhost:8080'
printf 'GOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nPASSWORD_LOGIN=\nPASSWORD_REGISTRATION=\nVITE_PRIVACY_CONTACT=\nVITE_PRIVACY_DETAILS=\n' >> .env
cat >> .env <<'EOF'
ALTERNATE_WORKSPACE_URL=
SMS_PROVIDER=off
SMS_PREFIXES=+91
TWILIO_VERIFY_SERVICE_SID=
TWILIO_API_KEY_SID=
TWILIO_API_KEY_SECRET=
EOF
