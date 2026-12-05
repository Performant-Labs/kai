#!/usr/bin/env bash
# List the translation requests kai.log records that have no row in History (issue #128).
#
#   scripts/history-gaps.sh [--logs DIR] [--db FILE]
#
#   --logs DIR   the log folder (default ~/.kai/logs): kai.log and its rotated days, kai-*.log and
#                kai-*.log.gz. Other logs in it (frontend.log) are not read.
#   --db FILE    History (default ~/.kai/data/history.db). It is only read.
#
# kai.log writes, for every request, a request line (request=<id> trigger=<word> ...) and, per
# engine, a history line: history=saved row=<id> or history=skipped reason=<word>. A request is
# matched when one of its saved rows is still in History. Every other request is printed, one line
# each, with its trigger and the skip reasons the log gives, so a translation that left no row can
# be told apart from one that was skipped for a reason. The text is not in the log, so it is not in
# the output either. Exits 0 when it could read both; a printed request is a finding, not an error.
#
# Only the lines at the log level written are seen: at the default level (info) an automatic
# translation shows up only when it settled (its commit or its drop), by design (no flood).
set -euo pipefail

logs="$HOME/.kai/logs"
db="$HOME/.kai/data/history.db"

usage() { sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --logs) logs="${2:?--logs needs a folder}"; shift 2 ;;
    --db) db="${2:?--db needs a file}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "history-gaps: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

[[ -d "$logs" ]] || { echo "history-gaps: no log folder at $logs" >&2; exit 2; }
[[ -f "$db" ]] || { echo "history-gaps: no History database at $db" >&2; exit 2; }
command -v sqlite3 >/dev/null || { echo "history-gaps: sqlite3 is needed" >&2; exit 2; }

# The rows History holds now, one id per line, in a temp file awk reads first. Not through
# `awk -v`: History only grows, and argv is capped (about 1 MiB on macOS).
rowsfile="$(mktemp "${TMPDIR:-/tmp}/history-gaps.XXXXXX")"
trap 'rm -f -- "$rowsfile"' EXIT
sqlite3 -readonly "$db" 'SELECT id FROM history;' >"$rowsfile"

# The rotated days, then the current kai.log; a missing kind of file is simply skipped.
read_logs() {
  local f
  shopt -s nullglob
  for f in "$logs"/kai-*.log.gz; do gzip -dc -- "$f"; done
  for f in "$logs"/kai-*.log; do cat -- "$f"; done
  [[ -f "$logs/kai.log" ]] && cat -- "$logs/kai.log"
  shopt -u nullglob
  return 0
}

# The attributes are literal key=value tokens after the quoted, localized message, so the lines
# are read by their keys only. A request is any id that has a request line (trigger=) or a history
# line (history=).
read_logs | awk -v rowsfile="$rowsfile" '
  FILENAME == rowsfile { if ($1 != "") inhistory[$1] = 1; next }
  {
    id = ""; trig = ""; hist = ""; row = ""; reason = ""
    for (i = 1; i <= NF; i++) {
      if ($i ~ /^request=/) id = substr($i, 9)
      else if ($i ~ /^trigger=/) trig = substr($i, 9)
      else if ($i ~ /^history=/) hist = substr($i, 9)
      else if ($i ~ /^row=/) row = substr($i, 5)
      else if ($i ~ /^reason=/) reason = substr($i, 8)
    }
    if (id == "" || (trig == "" && hist == "")) next
    if (!(id in seen)) { seen[id] = 1; order[++count] = id }
    if (trig != "") trigger[id] = trig
    if (hist == "saved" && row != "") {
      if (row in inhistory) matched[id] = 1
      else if (index(" " missing[id] " ", " " row " ") == 0) missing[id] = missing[id] (missing[id] == "" ? "" : " ") row
    }
    if (hist == "skipped" && reason != "" && index("," reasons[id] ",", "," reason ",") == 0)
      reasons[id] = reasons[id] (reasons[id] == "" ? "" : ",") reason
  }
  END {
    for (i = 1; i <= count; i++) {
      id = order[i]
      if (id in matched) continue
      line = id "  trigger=" (id in trigger ? trigger[id] : "-")
      if (reasons[id] != "") line = line "  skipped=" reasons[id]
      if (missing[id] != "") line = line "  saved_row_not_in_history=" missing[id]
      if (reasons[id] == "" && missing[id] == "") line = line "  no_history_line"
      print line
    }
  }
' "$rowsfile" -
