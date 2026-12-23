#!/bin/sh
# Optional localhost HTTPS bridge. No system trust-store changes on the computer.
set -eu
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then sh scripts/setup.sh; fi
debug=application/android/app/src/debug
manifest="$debug/AndroidManifest.xml"
network="$debug/res/xml/outlay_dev_network.xml"
cert="$debug/res/raw/outlay_dev_ca.crt"
for file in "$manifest" "$network"; do
  if [ -e "$file" ] && ! cmp -s "$file" "deploy/simulator/$(basename "$file")"; then
    echo "Existing custom file at $file. Merge the debug configuration manually." >&2
    exit 1
  fi
done
stack() {
  docker compose -f compose.yaml -f compose.sms-dev.yaml -f compose.simulator.yaml "$@"
}
stack up --build -d --wait
mkdir -p "$debug/res/raw" "$debug/res/xml"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
for n in 1 2 3 4 5 6 7 8 9 10; do
  if stack exec -T simulator cat /tmp/data/caddy/pki/authorities/local/root.crt > "$tmp" 2>/dev/null &&
    curl -fsS --noproxy localhost --cacert "$tmp" https://localhost:8443/api/options >/dev/null; then
    cp "$tmp" "$cert"
    cp deploy/simulator/AndroidManifest.xml "$manifest"
    cp deploy/simulator/outlay_dev_network.xml "$network"
    printf '%s\n' "Local HTTPS API ready. Choose https://localhost:8443 in your debug build." \
     "Android   adb reverse tcp:8443 tcp:8443" \
     "iOS       xcrun simctl keychain booted add-root-cert $cert" \
     "Test SMS  http://localhost:8025"
    exit 0
  fi
  sleep 1
done
echo "Check the simulator container logs and local certificate." >&2
exit 1
