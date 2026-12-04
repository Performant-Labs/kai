#!/usr/bin/env bash
# Set Kai's minimum macOS in the generated Info.plists (#160).
#
# `wails3 update build-assets` (make build-assets, CI, release.yml) rewrites build/darwin/Info.plist
# and Info.dev.plist from Wails' templates, which hardcode LSMinimumSystemVersion 12.0.0 and offer
# no setting for it. The build-assets task runs this script right after, so the plists always carry
# Kai's real minimum. Keep MIN_MACOS equal to MIN_MACOS in pkg/swiftbridge/scripts/build.sh and to
# the -mmacosx-version-min / MACOSX_DEPLOYMENT_TARGET values in build/darwin/Taskfile.yml;
# pkg/swiftbridge/min_macos_source_test.go checks that they agree. Runs on macOS and Linux (perl).
set -euo pipefail
MIN_MACOS="27.0"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for plist in "$root/build/darwin/Info.plist" "$root/build/darwin/Info.dev.plist"; do
  [[ -f "$plist" ]] || { echo "set-min-macos: $plist not found" >&2; exit 1; }
  perl -0pi -e 's{(<key>LSMinimumSystemVersion</key>\s*<string>)[^<]*(</string>)}{${1}'"$MIN_MACOS"'${2}}g' "$plist"
  grep -q "<string>$MIN_MACOS</string>" "$plist" || { echo "set-min-macos: could not set the minimum in $plist" >&2; exit 1; }
done
echo "set-min-macos: LSMinimumSystemVersion = $MIN_MACOS"
