#!/usr/bin/env bash
set -euo pipefail
if [[ -z "$CERT$PROFILE$PASSWORD" && "$REQUIRE_IOS" != true && "$TESTFLIGHT" != true ]]; then
  echo 'signed=false' >> "$GITHUB_OUTPUT"
  exit 0
fi
: "${CERT:?}" "${PROFILE:?}" "${PASSWORD:?}"
umask 077
tmp=$(mktemp -d "$RUNNER_TEMP/sign.XXXXXX")
keychain="$tmp/release.keychain-db"
pass=$(openssl rand -hex 32)
installed=''
cleanup() {
  if [[ -n "$installed" ]]; then rm -f "$installed"; fi
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
printf %s "$CERT" | base64 -D > "$tmp/dist.p12"
printf %s "$PROFILE" | base64 -D > "$tmp/dist.mobileprovision"
unset CERT PROFILE
security create-keychain -p "$pass" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$pass" "$keychain"
security import "$tmp/dist.p12" -k "$keychain" -P "$PASSWORD" -T /usr/bin/codesign >/dev/null
unset PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
security cms -D -i "$tmp/dist.mobileprovision" > "$tmp/profile.plist"
python3 - "$tmp" <<'PY'
import datetime, pathlib, plistlib, sys, uuid
tmp=pathlib.Path(sys.argv[1])
p=plistlib.loads((tmp/'profile.plist').read_bytes())
bundle='com.spendmeld.app'
team=p['TeamIdentifier'][0]
ident=str(uuid.UUID(p['UUID'])).upper()
if (p['Entitlements']['application-identifier'] != p['ApplicationIdentifierPrefix'][0]+'.'+bundle
    or p['ExpirationDate'] <= datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    or p['Entitlements'].get('get-task-allow') or p.get('ProvisionsAllDevices') or 'ProvisionedDevices' in p):
    sys.exit('Expected an unexpired App Store profile for SpendMeld')
(tmp/'uuid').write_text(ident)
(tmp/'team').write_text(team)
(tmp/'export.plist').write_bytes(plistlib.dumps(dict(method='app-store-connect',teamID=team,
    signingStyle='manual',signingCertificate='Apple Distribution',manageAppVersionAndBuildNumber=False,
    provisioningProfiles={bundle:ident})))
PY
export PROFILE_ID=$(cat "$tmp/uuid")
export TEAM_ID=$(cat "$tmp/team")
profiles="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profiles"
test ! -e "$profiles/$PROFILE_ID.mobileprovision"
installed="$profiles/$PROFILE_ID.mobileprovision"
cp "$tmp/dist.mobileprovision" "$installed"
mkdir out
cd application
ruby -rxcodeproj <<'RUBY'
p = Xcodeproj::Project.open('ios/Runner.xcodeproj')
target = p.targets.find { |t| t.name == 'Runner' }
target.build_configurations.each do |config|
  next unless config.name == 'Release'
  config.build_settings.merge!({'CODE_SIGN_STYLE'=>'Manual','DEVELOPMENT_TEAM'=>ENV.fetch('TEAM_ID'),
    'CODE_SIGN_IDENTITY[sdk=iphoneos*]'=>'Apple Distribution','PROVISIONING_PROFILE_SPECIFIER'=>ENV.fetch('PROFILE_ID')})
end
p.save
RUBY
flutter build ipa --release --no-pub --dart-define="API_URL=$API_URL" --dart-define="SYNC_URL=${SYNC_URL:-${SUPABASE_URL:-}}" --dart-define="SUPABASE_URL=${SUPABASE_URL:-}" --dart-define="SUPABASE_PUBLISHABLE_KEY=${SUPABASE_PUBLISHABLE_KEY:-}" --export-options-plist="$tmp/export.plist"
cp build/ios/ipa/*.ipa "../out/SpendMeld-$TAG-ios.ipa"
unzip -q "../out/SpendMeld-$TAG-ios.ipa" -d "$tmp/verify"
codesign --verify --deep --strict "$tmp/verify/Payload/"*.app
echo 'signed=true' >> "$GITHUB_OUTPUT"
