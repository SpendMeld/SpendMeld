#!/usr/bin/env bash
set -euo pipefail
: "${STORE:?}" "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"
umask 077
export ANDROID_KEYSTORE_PATH="$RUNNER_TEMP/upload.jks" JAVA_HOME="$JAVA_HOME_21_X64"
trap 'rm -f "$ANDROID_KEYSTORE_PATH"' EXIT
printf %s "$STORE" | base64 --decode > "$ANDROID_KEYSTORE_PATH"
unset STORE
flutter config --jdk-dir="$JAVA_HOME"
for kind in apk appbundle; do
  flutter build "$kind" --no-pub --release --dart-define="API_URL=$API_URL" --dart-define="SYNC_URL=${SYNC_URL:-${SUPABASE_URL:-}}" --dart-define="SUPABASE_URL=${SUPABASE_URL:-}" --dart-define="SUPABASE_PUBLISHABLE_KEY=${SUPABASE_PUBLISHABLE_KEY:-}"
done
mkdir ../out
cp build/app/outputs/flutter-apk/app-release.apk "../out/SpendMeld-$TAG-android.apk"
cp build/app/outputs/bundle/release/app-release.aab "../out/SpendMeld-$TAG-android.aab"
signer=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
"$signer" verify ../out/*.apk
"$JAVA_HOME/bin/jarsigner" -verify ../out/*.aab | grep 'jar verified'
