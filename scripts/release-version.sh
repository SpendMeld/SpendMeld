#!/usr/bin/env bash
set -euo pipefail
tag=${1:?Pass the release tag}
[[ $tag =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || exit 1
version=$(awk '/^version:/{print $2}' application/pubspec.yaml)
[[ ${version%+*} == "${tag#v}" && $version == *+* && ${version##*+} =~ ^[1-9][0-9]*$ ]] || exit 1
for manifest in package.json apps/web/package.json apps/api/package.json; do
  [[ $(node -p "require('./$manifest').version") == "${tag#v}" ]] || exit 1
done
