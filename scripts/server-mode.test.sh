#!/usr/bin/env bash
# Tests for kai's Wails server mode (issue #242), the build a UI walkthrough serves to headless
# Chromium when no native input reaches the app (#138):
#   1. the main package builds with -tags server;
#   2. on macOS the desktop build (no tag) still builds, so the build-tag split keeps both sides;
#   3. docs/ui-walkthrough.md says how to serve and walk the UI, and AGENTS.md links it.
# The main package embeds all:frontend/dist. When a checkout has none, the builds use a
# placeholder that is removed on every exit path; an existing frontend/dist is used as it is and
# never touched. The binaries go to a temp dir, never into the tree.
#   bash scripts/server-mode.test.sh
set -uo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root" || exit 2
tmp="$(mktemp -d)"
placeholder=""
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  rm -rf "$tmp"
  if [[ -n "$placeholder" ]]; then rm -rf "$root/frontend/dist"; fi
}
trap cleanup EXIT

fail=0
ok() { echo "ok   $1"; }
bad() {
  echo "FAIL $1"
  fail=1
}

if [[ ! -e frontend/dist ]]; then
  placeholder=1
  mkdir frontend/dist && : >frontend/dist/index.html
fi

# 1. The server build compiles (#242: main_about.go used application.DefaultApplicationMenu, which
#    Wails' server build does not define).
if out="$(go build -tags server -o "$tmp/kai-server" . 2>&1)"; then
  ok "go build -tags server . compiles"
else
  bad "go build -tags server . does not compile:"
  printf '%s\n' "$out" | grep -v 'ld: warning' | sed 's/^/       /'
fi

# 2. The desktop build still compiles (the Mac app; Linux CI has no desktop toolchain for it).
if [[ "$(uname -s)" == "Darwin" ]]; then
  if out="$(go build -o "$tmp/kai" . 2>&1)"; then
    ok "go build . (desktop) compiles"
  else
    bad "go build . (desktop) does not compile:"
    printf '%s\n' "$out" | grep -v 'ld: warning' | sed 's/^/       /'
  fi
else
  echo "skip go build . (desktop): not macOS"
fi

# 3. The walkthrough guide.
doc="docs/ui-walkthrough.md"
if [[ ! -f "$doc" ]]; then
  bad "$doc exists"
else
  ok "$doc exists"
  has() { # has NAME PATTERN: the guide matches the extended regex PATTERN, case-insensitively.
    if grep -qiE -- "$2" "$doc"; then ok "$doc: $1"; else bad "$doc: $1 (wanted /$2/)"; fi
  }
  has "names the server build" '-tags server'
  has "names the existing wails3 task build:server" 'build:server'
  has "runs the server with HOME set to a fresh temp dir" 'HOME=.*(mktemp|temp|tmp)'
  has "stops the server afterwards" 'kill'
  has "the readiness wait is bounded and stops when the server exits" 'kill -0'
  has "a taken port aborts the start" 'is taken"; exit 1'
  has "names the default port 8080" '8080'
  has "names the WAILS_SERVER_PORT override" 'WAILS_SERVER_PORT'
  has "walks the pages in headless Chromium" 'headless'
  has "says global hotkeys cannot be exercised" 'hotkey'
  has "says the pasteboard cannot be exercised" 'pasteboard'
  has "says the tray cannot be exercised" 'tray'
  has "says window reactivation cannot be exercised" 'reactivat'
  has "says the System (Apple) engine never answers outside an app bundle" 'app bundle'
  has "marks a step with a stubbed engine result" 'stubbed result'
  # Every page the guide serves is a real page of the frontend, and the three the brief names are
  # all there.
  for page in translate history settings; do
    has "serves /$page.html" "/$page\\.html"
  done
  while IFS= read -r page; do
    if [[ -f "frontend$page" ]]; then ok "$doc: $page is a frontend page"; else bad "$doc: $page is not a page in frontend/"; fi
  done < <(grep -oE '/[a-z]+\.html' "$doc" | sort -u)
fi
if grep -q 'docs/ui-walkthrough\.md\|(ui-walkthrough\.md)' AGENTS.md; then
  ok "AGENTS.md links docs/ui-walkthrough.md"
else
  bad "AGENTS.md links docs/ui-walkthrough.md"
fi

exit "$fail"
