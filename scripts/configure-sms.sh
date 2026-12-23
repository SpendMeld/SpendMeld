#!/usr/bin/env bash
# Private, server-side configuration only. Running this command never sends an SMS.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
set -C
if [[ -e .env.sms ]]; then
 echo "A .env.sms file already exists. Edit it privately to change settings." >&2
 exit 1
fi
read -r -p 'Twilio Verify service SID (VA...) > ' service
read -r -p 'Twilio API key SID (SK...) > ' key
read -r -s -p 'API key secret (hidden) > ' secret
printf '\n'
read -r -p 'Allowed calling prefixes, comma-separated [+91] > ' prefixes
if [[ -z "$prefixes" ]]; then prefixes=+91; fi
if ! [[ "$service" =~ ^VA[0-9a-fA-F]{32}$ && "$key" =~ ^SK[0-9a-fA-F]{32}$ &&
 "$prefixes" =~ ^\+[1-9][0-9]{0,5}(,\+[1-9][0-9]{0,5})*$ ]]; then
 echo "Check the Verify service SID, key SID and country list." >&2
 exit 1
fi
if [[ -z "$secret" || "$secret" = *"'"* || "$secret" = *'\'* || "$secret" =~ [[:space:]] ]]; then
 echo "Check API secret format or supply it via a secret manager." >&2
 exit 1
fi
{
 printf 'SMS_PROVIDER=twilio\nSMS_PREFIXES=%s\nTWILIO_VERIFY_SERVICE_SID=%s\nTWILIO_API_KEY_SID=%s\n' "$prefixes" "$service" "$key"
 printf "TWILIO_API_KEY_SECRET='%s'\n" "$secret"
} >.env.sms
echo "Saved .env.sms. Add --env-file .env.sms after your main --env-file option on each Compose command."
