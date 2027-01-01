#!/usr/bin/env bash
set -euo pipefail
: "${STORE:?}" "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"
umask 077
export ANDROID_KEYSTORE_PATH="$RUNNER_TEMP/upload.jks" JAVA_HOME="$JAVA_HOME_21_X64"
trap 'rm -f "$ANDROID_KEYSTORE_PATH"' EXIT
printf %s "$STORE" | base64 --decode > "$ANDROID_KEYSTORE_PATH"
unset STORE
flutter config --jdk-dir="$JAVA_HOME"
mkdir ../out
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
aapt="$(dirname "$signer")/aapt"
for variant in standard sms; do
  suffix=""
  export SPENDMELD_BANK_SMS=0
  if [[ $variant == sms ]]; then
    suffix="-sms"
    export SPENDMELD_BANK_SMS=1
  fi
  out="../out/SpendMeld-$TAG-android$suffix"
  for kind in apk appbundle; do
    flutter build "$kind" --no-pub --release --dart-define="API_URL=$API_URL" --dart-define="SYNC_URL=${SYNC_URL:-${SUPABASE_URL:-}}" --dart-define="SUPABASE_URL=${SUPABASE_URL:-}" --dart-define="SUPABASE_PUBLISHABLE_KEY=${SUPABASE_PUBLISHABLE_KEY:-}"
  done
  cp build/app/outputs/flutter-apk/app-release.apk "$out.apk"
  cp build/app/outputs/bundle/release/app-release.aab "$out.aab"
  "$signer" verify "$out.apk"
  "$JAVA_HOME/bin/jarsigner" -verify "$out.aab" | grep 'jar verified'

  # Verify actual permissions, including any merged from dependencies.
  permissions=$("$aapt" dump permissions "$out.apk")
  printf '%s permissions\n%s\n' "$variant" "$permissions"
  grep -Fq 'android.permission.INTERNET' <<<"$permissions"
  if grep -Eq 'android\.permission\.(RECEIVE_SMS|SEND_SMS|WRITE_SMS|RECEIVE_MMS|RECEIVE_WAP_PUSH|BIND_NOTIFICATION_LISTENER_SERVICE|BIND_ACCESSIBILITY_SERVICE)' <<<"$permissions"; then
    echo 'Unexpected sensitive permission. Review the merged manifest.' >&2
    exit 1
  fi
  has_sms=0
  if grep -Fq 'android.permission.READ_SMS' <<<"$permissions"; then has_sms=1; fi
  if [[ "$has_sms" != "$SPENDMELD_BANK_SMS" ]]; then
    echo "Incorrect READ_SMS declaration for $variant" >&2
    exit 1
  fi
done
