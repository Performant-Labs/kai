# [Run B: history (#131, #128)](https://github.com/Performant-Labs/kai/issues/214)

Run B of epic #198 (wave 1). One pipeline run, one PR.

**Area:** History window, the history store, a new log

**Needs from the owner:** none

## Stories

- [ ] #131 History: bring a translation back to the translate window with one click or a double-click
- [ ] #128 Activity log: record every user action and every translation outcome, so it can be compared with History

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #131: History: bring a translation back to the translate window with one click or a double-click

_From the story's **Acceptance** section:_

- A test that a double-click on a row emits `EventHistoryUse` with that row's payload exactly once.
- A test that a single click still only selects, and that the buttons' clicks do not bubble into the row.
- Checked on the installed app: double-click from the History window brings the entry into the translate window.

## #128: Activity log: record every user action and every translation outcome, so it can be compared with History

_From the story's **Acceptance** section:_

- A translation done through each trigger above produces a request line, per-engine result lines and a history line with a reason.
- For one day of use, every History row can be matched to a log request ID, and every request without a row has a stated skip reason.
- A tool or script (even a `sqlite3` + `grep` recipe in `docs/`) that lists requests with no matching History row.
- Log size stays within the existing retention (30 days, compressed); a test shows a burst of auto-translations does not flood the log (log the settled commit or drop, not each keystroke).
- Unit tests for the skip reasons in `saveHistory` and `CommitAutoHistory`.

Refs #198

## Source material read
- none named
