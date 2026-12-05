#!/usr/bin/env bash
# Tests for scripts/history-gaps.sh (issue #128): it reads kai.log and its rotated, gzipped days,
# and History (history.db), and lists every translation request that has no History row, with the
# skip reason the log gives for it, so a missing row can be told apart from a skip. It never
# touches ~/.kai: the logs and the database are throwaway fixtures. Needs sqlite3 and gzip.
#   bash scripts/history-gaps.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
tool="$here/history-gaps.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fail=0; out=""; code=0
# line_has NAME ID PATTERN: the output line naming request ID also matches PATTERN.
line_has() {
  local line
  line="$(printf '%s\n' "$out" | grep -E -- "(^|[^[:alnum:]_-])$2([^[:alnum:]_-]|$)" | head -1)"
  if [[ -n "$line" ]] && printf '%s' "$line" | grep -q -- "$3"; then echo "ok   $1"; else echo "FAIL $1 (wanted a line for $2 matching /$3/)"; fail=1; fi
}
listed()     { line_has "$1" "$2" "$2"; }
not_listed() { if printf '%s\n' "$out" | grep -qE -- "(^|[^[:alnum:]_-])$2([^[:alnum:]_-]|$)"; then echo "FAIL $1 (did not want $2 listed)"; fail=1; else echo "ok   $1"; fi; }
exit_is()    { if [[ "$code" == "$2" ]]; then echo "ok   $1"; else echo "FAIL $1 (exit $code, wanted $2)"; fail=1; fi; }

logs="$tmp/logs"; mkdir -p "$logs"
db="$tmp/history.db"

# History holds rows 1, 2 and 3. Row 99 was never there (or was deleted).
sqlite3 "$db" <<'SQL'
CREATE TABLE history (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, result TEXT NOT NULL,
  from_lang TEXT NOT NULL DEFAULT '', to_lang TEXT NOT NULL DEFAULT '', engine_id INTEGER NOT NULL DEFAULT 0,
  from_ocr INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
INSERT INTO history (id, text, result, created_at) VALUES (1, 'a', 'b', 0), (2, 'c', 'd', 0), (3, 'e', 'f', 0);
SQL

# The lines as slog's TextHandler writes them: a localized, quoted message (here one of them in
# Chinese, as when the UI language is Chinese), then literal key=value attributes.
v='version=0.7.0 commit=abc1234'
cat >"$logs/kai.log" <<EOF
time=2026-12-01T09:00:00.000-07:00 level=INFO msg="[translate] request" request=req-saved trigger=button from=es to=en engines=google runes=12 $v
time=2026-12-01T09:00:01.000-07:00 level=INFO msg="[translate] engine result" request=req-saved engine=google outcome=ok $v
time=2026-12-01T09:00:01.001-07:00 level=INFO msg="[history] saved" request=req-saved engine=google history=saved row=1 $v
time=2026-12-01T09:01:00.000-07:00 level=INFO msg="[翻译] 请求" request=req-identity trigger=copy_key from=en to=en engines=google runes=9 $v
time=2026-12-01T09:01:01.000-07:00 level=INFO msg="[历史] 跳过" request=req-identity engine=google history=skipped reason=identity $v
time=2026-12-01T09:02:00.000-07:00 level=INFO msg="[translate] request" request=req-silent trigger=double_copy from=es to=en engines=google runes=20 $v
time=2026-12-01T09:03:00.000-07:00 level=INFO msg="[translate] request" request=req-row-gone trigger=button from=es to=en engines=google runes=7 $v
time=2026-12-01T09:03:01.000-07:00 level=INFO msg="[history] saved" request=req-row-gone engine=google history=saved row=99 $v
time=2026-12-01T09:04:00.000-07:00 level=INFO msg="[translate] request" request=req-two-engines trigger=button from=es to=en engines=google,deepl runes=7 $v
time=2026-12-01T09:04:01.000-07:00 level=INFO msg="[history] saved" request=req-two-engines engine=google history=saved row=3 $v
time=2026-12-01T09:04:02.000-07:00 level=INFO msg="[history] skipped" request=req-two-engines engine=deepl history=skipped reason=failed $v
time=2026-12-01T09:05:00.000-07:00 level=INFO msg="[history] skipped" request=req-auto-replaced history=skipped reason=auto_superseded $v
EOF
# A rotated day, gzipped.
cat <<EOF | gzip -c >"$logs/kai-2026-11-30.log.gz"
time=2026-11-30T18:00:00.000-07:00 level=INFO msg="[translate] request" request=req-old-saved trigger=screenshot from=auto to=en engines=google runes=30 $v
time=2026-11-30T18:00:01.000-07:00 level=INFO msg="[history] saved" request=req-old-saved engine=google history=saved row=2 $v
time=2026-11-30T18:01:00.000-07:00 level=INFO msg="[translate] request" request=req-old-failed trigger=auto_clipboard from=es to=en engines=google runes=5 $v
time=2026-11-30T18:01:01.000-07:00 level=INFO msg="[history] skipped" request=req-old-failed engine=google history=skipped reason=failed $v
EOF
# Other logs in the same folder are not kai.log.
echo "time=2026-12-01T09:06:00.000-07:00 level=INFO msg=x request=req-frontend-decoy history=skipped reason=failed" >"$logs/frontend.log"

if [[ ! -f "$tool" ]]; then
  echo "FAIL scripts/history-gaps.sh exists"
  echo "FAILED"; exit 1
fi

out="$(bash "$tool" --logs "$logs" --db "$db" 2>&1)"; code=$?
exit_is   "it runs" 0
not_listed "a request whose saved row is in History is not listed" req-saved
listed     "a request with no History row is listed" req-silent
line_has   "a skipped request is listed with its reason" req-identity identity
listed     "a request whose logged row is not in History is listed" req-row-gone
not_listed "a request with a row from one of its engines is not listed" req-two-engines
line_has   "a settle line with no request line is listed with its reason" req-auto-replaced auto_superseded
not_listed "a rotated, gzipped day is read: its saved request is matched" req-old-saved
line_has   "a rotated, gzipped day is read: its skipped request is listed" req-old-failed failed
not_listed "only kai.log is read, not the other logs" req-frontend-decoy

# An empty History: every request is listed, and the log lines are still read as log lines.
empty="$tmp/empty.db"
sqlite3 "$empty" 'CREATE TABLE history (id INTEGER PRIMARY KEY);'
out="$(bash "$tool" --logs "$logs" --db "$empty" 2>&1)"; code=$?
exit_is    "it runs on an empty History" 0
listed     "with an empty History, a saved request is listed" req-saved
line_has   "with an empty History, a skipped request keeps its reason" req-identity identity

# A History far past the argument-list limit (about 1 MiB on macOS): 200,000 ids. The ids never go
# through argv, so the tool still runs and still matches.
big="$tmp/big.db"
sqlite3 "$big" 'CREATE TABLE history (id INTEGER PRIMARY KEY);
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200000)
  INSERT INTO history (id) SELECT i FROM n;'
out="$(bash "$tool" --logs "$logs" --db "$big" 2>&1)"; code=$?
exit_is    "it runs on a History of 200,000 rows" 0
not_listed "with 200,000 rows, a saved request is matched" req-saved
listed     "with 200,000 rows, a request with no row is listed" req-silent

if [[ $fail -ne 0 ]]; then echo "FAILED"; exit 1; fi
echo "PASSED"
