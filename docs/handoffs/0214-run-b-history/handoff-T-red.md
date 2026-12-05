# Handoff-T-red: Phase 4 - Run B: history (#131, #128)

**Date:** 2026-12-04
**Branch:** issue-0214-run-b-history
**Brief / wireframe reviewed:** docs/handoffs/0214-run-b-history/brief.md (wireframe: N/A, no handoff-D). I also read issues #131 and #128 (`gh issue view`) and A's plan review, docs/handoffs/0214-run-b-history/handoff-A.md (PASS, 11 warn findings). The tests follow A's Reuse map.

## A precondition
Confirmed: A returned PASS on the plan (Phase 3) with 11 warn findings and no blocks. The tests below build in findings 2, 3, 4, 5, 6, 7, 8, 9 and 11. Finding 1 (no parallel log) and finding 10 (regenerated bindings) concern how F builds it, and no test pins them. A-dup checks them at Phase 8.

## The contract these tests fix (F implements to this)

The tests have to name concrete words, so this run settles the choices A left open. They are recorded in decisions.md.

**kai.log lines.** All of them go through `slog` with the #16 pattern: an i18n message, literal ASCII keys, and `buildinfo.LogAttrs()` on the request line. Tests match attributes and never the message text. The text is never logged.

| Line | Attributes | Level |
|---|---|---|
| request | `request=<id> trigger=<word> from=<lang> to=<lang> engines=<a,b> runes=<n>` + version/commit | Info for a request the user asked for, Debug for `auto` |
| per-engine result | `request=<id> engine=<name> outcome=ok\|failed\|cancelled\|identity` (failed also `error_kind=<model.ErrorKind*>`) | same as the request line |
| history | `request=<id> engine=<name> history=saved row=<history.db id>` or `history=skipped reason=<word>` (duplicate also `row=<existing id>`) | Info, except an auto stash replaced by another auto stash. That one must be Debug or not logged at all: the flood test (#8) fails if it reaches Info |

- **Skip reasons** are snake_case, the repo's fixed-word style (`sanitizeSkipReason`, `ErrorKind*`): `duplicate`, `identity`, `cancelled`, `failed`, `auto_superseded`, `auto_not_committed`. The issue's hyphenated spelling is not used.
- **Triggers** travel as the request's JSON field `trigger` (`model.TranslateRequest`), and the backend sanitizes them. Words: `button`, `cmd_enter`, `auto`, `copy_key`, `auto_clipboard`, `double_copy` (from the fill's source) and `screenshot` (set in the backend by `ScreenshotTranslate`). Swap, translate-original and retranslate are not pinned, so F picks those words.
- **Fill payload:** `EventInputFill` carries `events.InputFillPayload{Text, Source}` with JSON `{text, source}`. `main.go` registers that type.
- **Window decision:** `TranslateWrapper.ReportHistorySkipped(requestID, reason string)` writes one Info line `request=<id> history=skipped reason=<word>`. The reason goes through `sanitizeSkipReason`. The request id gets its own bounded id check, so garbage is never logged raw.
- **Action lines:** `WindowWrapper.ShowHistory` logs `action=history_opened`. `ConfigWrapper.SaveConfig` logs `action=settings_changed`, naming the JSON keys that changed, never their values, and never keys that did not change.
- **Gap tool:** `scripts/history-gaps.sh --logs <dir> --db <history.db>`. It reads `kai.log` and `kai-*.log.gz` (never `frontend.log`) and prints one line per request id that has no `history=saved row=N` whose row N is in History. The line includes the skip reason(s) when the log gives any. It exits 0. **F must add `bash scripts/history-gaps.test.sh` to `scripts/test-unit.sh`**: that file is in the production path set, so T did not edit it.

## Tests authored

| # | Test (file) | Criterion / behavior pinned | Tier, and why |
|---|---|---|---|
| 1 | `TestAButtonTranslationLogsItsRequestTheEngineResultAndTheSavedRow` (internal/translate/activity_log_test.go) | #128 AC1 for the button trigger: request line (trigger, pair, engines, runes, commit), result line `outcome=ok`, history line `history=saved row=<real db id>`. The text appears nowhere in the log. | Integration in the package: the real `TranslateMulti` with a fake engine and in-memory history.db, log captured. The cheapest tier where all three lines exist together. |
| 2 | `TestEveryHistorySkipReasonIsLoggedWithTheRequest` (4 subtests: identity, duplicate, failed, cancelled) | #128 AC5, the saveHistory skip reasons, each driven through the entry point that produces it. Also the result outcomes `identity`, `failed error_kind=<ClassifyEngineError>` and `cancelled` (AC1 per-engine line). The duplicate line names the existing `row=`. | Same as #1. Driving through `TranslateMulti` keeps the test independent of `saveHistory`'s signature, which A finding 5 says will change. |
| 3 | `TestASingleEngineTranslationLogsARequestTheHistoryLineJoins` | A finding 5: the single-engine `Translate` generates an id, and its history line and a request line share it. | Same. |
| 4 | `TestAScreenshotTranslationLogsItsRequestResultAndSavedRow` | AC1 for the screenshot trigger: `trigger=screenshot`, `outcome=ok` and `history=saved row=` under the id the pushes carry. | Same. Uses the existing `captureRegion` seam and a fake OCR. |
| 5 | `TestATriggerThatIsNotAFixedWordIsNotLogged` | A finding 2 and the privacy guard: a free-text trigger never reaches the log, and the request line is still written with a `trigger=` attribute. | Same. |
| 6 | `TestAnAutomaticTranslationLogsItsRequestAndResultAndTheCommitLogsTheRow` | AC1 for `auto`, at Debug: request and result lines, with no `history=saved` before the commit and `history=saved row=` after it. | Same. |
| 7 | `TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded` (2 subtests) | AC5, the CommitAutoHistory skip reasons: a pending auto request dropped by a manual one, and a commit of a replaced id, each logs `history=skipped reason=auto_superseded` at Info. | Same. |
| 8 | `TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo` | AC4 (no flood): at Info, a burst of 12 auto requests writes as many lines as a burst of 2, and the settled commit's `history=saved` line is among them. | Same. |
| 9 | `TestReportHistorySkippedWritesTheWindowsDecisionAsAHistoryLine` (internal/service/activity_log_test.go) | A finding 3: one Info line `request=<id> history=skipped reason=auto_not_committed` with the build. | Unit on the wrapper, the #16 test pattern (`captureSkipLog`). |
| 10 | `TestReportHistorySkippedNeverLogsText` | Privacy: text sent as id or reason never reaches the log, and the reason is logged as `invalid`. | Unit. |
| 11 | `TestShowHistoryLogsThatHistoryWasOpened` | #128 item 1, "History opened". | Unit: `(&WindowWrapper{}).ShowHistory()` runs with no app. |
| 12 | `TestSaveConfigLogsTheChangedKeyNamesNotTheValues` | #128 item 1 and A finding 8: changed key names, no values, no unchanged keys. | Unit with a temp-dir settings service, like the font-size tests. |
| 13 | hotkey `manager_test.go`: 4 existing tests updated, 3 rewritten (`TestDeliverAutoClipboard_*` ×2, `TestDeliverDoubleCopy_*`) | A finding 2: each fill names its source (`copy_key`, `auto_clipboard`, `double_copy`). The `fillOf` helper reads the payload as JSON, the way the window gets it, so the test does not depend on the Go type name. The two direct `showAndFill` tests were moved to `deliverAutoClipboard`, so they survive the signature change F will make. The empty-text test is kept and stays green. | Unit, the existing harness. |
| 14 | `TestInputFillIsRegisteredWithItsStructPayload` (main_input_fill_event_test.go) | A finding 2: Wails panics on an emit whose type differs from the registration, so `main.go` must register `events.InputFillPayload`. The test reads the registered type from RegisterEvent's duplicate-registration panic. | Unit in package `main`. No suite runs it. `scripts/test-unit.sh` and CI's `make test-go` test only `./internal/... ./pkg/...`, and CI only compiles the root package (lint and build). T runs it explicitly at RED and at GREEN, with the command shown below. |
| 15 | historyListScreen.test.ts, describe "double-click to use (issue #131)", 5 tests | #131 AC1: a double-click on the row text emits `kai:history:use` with that row's exact payload, once, and the list stays open. #131 AC2 (guards): a single click only selects; Copy and Show more clicks do not bubble into the row; a double-click on Copy, Show more or Delete does not use the row (A finding 9). "Must not trigger text selection": either preventing the second mousedown's default or clearing the selection passes, and doing neither fails. | Component, the real HistoryScreen + HistoryList in jsdom with the existing harness. |
| 16 | translateTrigger.test.ts (new), 8 tests | The window sends `trigger`: button, `cmd_enter`, a fill's `source` (×3), and `auto`, which does not stick to the next button request. The declined auto commit calls `ReportHistorySkipped(id, 'auto_not_committed')`. A commit that goes ahead reports nothing (guard). | Component, the real TranslateWindow in jsdom, harness copied from mountedAutoTranslate.test.ts. |
| 17 | mountedSourceSwitch.test.ts, mountedSourceCorrection.test.ts: the 14 `kai:input:fill` fire sites migrated | The new wire shape: `{ text, source: 'copy_key' }`, and `double_copy` for the #199 test. No assertion changed. | Existing component tests. |
| 18 | scripts/history-gaps.test.sh (new), 10 checks | #128 AC3, the gap tool. Not listed: a saved row that is in History, a request with a row from one of its engines, and a saved row from a rotated `.gz` day. Listed: a request with no history line, a skipped request with its reason (one log line has a Chinese message), a request whose logged row is missing from History, a settle line with no request line (`auto_superseded`), and a failed request from a `.gz` day. Not read: `frontend.log`. | Integration: the real script against fixture logs and a real sqlite3 db, in the `install-release.test.sh` style. |

Not automated, on purpose:
- #131 AC3 (checked on the installed app) belongs to U and the operator.
- #128 AC2 ("one day of use, every row matched") is an operational check. The gap tool (#18) is how it is done.
- The action lines for window shown/hidden, engine toggled, and screenshot start/cancel are not pinned. `ToggleEngineEnabled` dereferences `w.app.Event` with no app, so testing it would need a production seam. S checks these lines against #128 item 1.
- The text-hash and full-text setting are left to S, per A finding 8.

## RED confirmation

**Re-verified in a second pass on 2026-12-04 at 3:58 PM MST.** The first T pass authored the suite and wrote this record, but it ended before it returned its verdict. This pass reviewed every staged test file against the brief, A's map and the contract above. It then re-ran every command below, all process-guarded, and got the same results:
- Go: hotkey 6 failures, service build failure (`ReportHistorySkipped` undefined), translate 8 failures. The file:line and messages are identical to the ones below. The translate package took 73 s while RED.
- Service under a scratch `-overlay` stub: exactly the 4 new tests fail, at lines 35, 53, 67 and 93.
- Root package under a scratch dist overlay: the registered type is `string`.
- Frontend: the same 22 failures in the same 4 files.
- Release-script tests: exit 0. `history-gaps.test.sh`: exit 1, `FAIL scripts/history-gaps.sh exists`.

The scratch overlays were deleted, and no untracked file is left in the worktree.

This pass corrected two statements in this record. The history-line row in the contract table now says the flood test pins the auto-replaced stash below Info. Test #14's row now says that no suite or CI step runs it.


The authoritative command, `bash scripts/test-unit.sh`, exits 1 at its go step, because the suite's script uses `set -e`. So each part was also run on its own (process-guarded):

**Go, `go test -vet=off ./internal/... ./pkg/... -count=1`.** Every package passes except these:
```
--- FAIL: TestCopyKeyOutcome_CapturedText_EmitsInputFill
    manager_test.go:28: EventInputFill payload is "the captured selection", want an object {text, source} (issue #128): json: cannot unmarshal string into Go value of type struct {...}
--- FAIL: TestEmitCopyKeyOutcome_CapturedText            (payload is "hello", same message)
--- FAIL: TestTriggerCopyKey_CapturedText_ShowsWindowAndEmitsFill   (payload is "sel")
--- FAIL: TestTriggerCopyKey_OverlappingCallIsSkipped    (payload is "first")
--- FAIL: TestDeliverAutoClipboard_ShowsThenFillsNamingTheAutoClipboard (payload is "hola mundo")
--- FAIL: TestDeliverDoubleCopy_UsesTheSharedFillPathOnTheTranslateWindow (payload is "bonjour")
FAIL	cnb.cool/dtapp/kai/internal/hotkey

internal/service/activity_log_test.go:32:24: (&TranslateWrapper{}).ReportHistorySkipped undefined
FAIL	cnb.cool/dtapp/kai/internal/service [build failed]

activity_log_test.go:149: no Info request line with request=req-act-button trigger=button
--- FAIL: TestAButtonTranslationLogsItsRequestTheEngineResultAndTheSavedRow
activity_log_test.go:191: no result line outcome=identity / :194 no history line history=skipped reason=identity
activity_log_test.go:208: the first translation's line lacks history=saved row=1 / :211 no history line history=skipped reason=duplicate naming the existing row=1
activity_log_test.go:222: no result line outcome=failed error_kind=engine / :225 no history line history=skipped reason=failed
activity_log_test.go:238: no result line outcome=cancelled / :241 no history line history=skipped reason=cancelled
--- FAIL: TestEveryHistorySkipReasonIsLoggedWithTheRequest (identity, duplicate, failed, cancelled)
activity_log_test.go:257: no history=saved line with a request id
--- FAIL: TestASingleEngineTranslationLogsARequestTheHistoryLineJoins
activity_log_test.go:290/293/296: no request line ... trigger=screenshot / no result line ... outcome=ok / no history line ... history=saved
--- FAIL: TestAScreenshotTranslationLogsItsRequestResultAndSavedRow
activity_log_test.go:309: no request line for request=req-bad-trigger
--- FAIL: TestATriggerThatIsNotAFixedWordIsNotLogged
activity_log_test.go:329/332/341: no request line request=req-auto-1 trigger=auto / no result line / the commit logged no history=saved line
--- FAIL: TestAnAutomaticTranslationLogsItsRequestAndResultAndTheCommitLogsTheRow
activity_log_test.go:357/372: no Info line request=req-auto-drop|req-auto-old history=skipped reason=auto_superseded
--- FAIL: TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded (both subtests)
activity_log_test.go:400/401: burst of 2 / burst of 12: the settled commit has no Info history=saved line
--- FAIL: TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo
FAIL	cnb.cool/dtapp/kai/internal/translate
```
Each translate RED waits up to 2 s for a line, so the package takes about 57 s while RED. At GREEN the lines are found at once.

**`internal/service` build failure.** Go reports a missing method as a compile error, as #96 and #112 did. To show the per-test reasons, the package was run with a stub `ReportHistorySkipped` (empty body), supplied through `go test -overlay` from the session scratchpad. Nothing was written to the tree, and the stub was then deleted. With the stub, every existing service test passed, and exactly the four new tests failed on their assertions:
```
activity_log_test.go:35: want exactly one line, got:          --- FAIL: TestReportHistorySkippedWritesTheWindowsDecisionAsAHistoryLine
activity_log_test.go:53: want a history=skipped line with reason=invalid   --- FAIL: TestReportHistorySkippedNeverLogsText
activity_log_test.go:67: want an Info line with action=history_opened      --- FAIL: TestShowHistoryLogsThatHistoryWasOpened
activity_log_test.go:93: want an Info line with action=settings_changed    --- FAIL: TestSaveConfigLogsTheChangedKeyNamesNotTheValues
```

**Package main**, outside the suite. The command, from the worktree, after `pkg/swiftbridge/scripts/build.sh`: `go test -vet=off -overlay <overlay with a placeholder frontend/dist/index.html> . -run InputFillIsRegistered`. Package main embeds `frontend/dist`, which the worktree has not built.
```
main_input_fill_event_test.go:22: EventInputFill registration: event 'kai:input:fill' is already registered with data type string; want it registered with events.InputFillPayload
```

**Frontend (`pnpm --dir frontend test`): `Test Files 4 failed | 79 passed (83); Tests 22 failed | 886 passed (908)`.** The 22 failures:
- historyListScreen, 2 tests:
  - row double-click: `expected [] to deeply equal [ [ 'kai:history:use', {…} ] ]`
  - text selection: `expected false to be true`, because the stand-in browser selection stayed.
  - The 3 guards in that block pass, as intended.
- translateTrigger, 7 tests:
  - button, Cmd+Enter and auto: `expected { text: …, …(5) } to match object { …trigger: 'button' | 'cmd_enter' | 'auto' }`, with no `trigger` in the request.
  - 3 fills: `expected '' to be 'Hello my good friend'`. Today's handler takes the object payload as the text, so nothing is filled.
  - Declined commit: `expected "vi.fn()" to be called 1 times, but got 0 times` for `ReportHistorySkipped`. Its `commit` not-called assertion before it passes.
  - The "commit that goes ahead reports nothing" guard passes.
- mountedSourceSwitch (4 tests) and mountedSourceCorrection (9 tests): the migrated fill payload reaches today's string handler. The errors are `TypeError: get(...).trim is not a function` / `text.trim is not a function` and the knock-on `expected 'en' to be 'es-MX'` / `called 1 times, but got 0 times`. They turn GREEN when the handler reads `{text, source}`. None of their assertions changed.

The one harness error found was fixed before this record. The button test clicked before the DOM had re-enabled the button. It now flushes after typing, and fails for the right reason: no `trigger`.

**Scripts:** `release.test.sh`, `release-ask-ai.test.sh` and `install-release.test.sh` exit 0. `history-gaps.test.sh` exits 1 with `FAIL scripts/history-gaps.sh exists`, which is the feature's absence. The test was also checked in the scratchpad:
- With a throwaway correct implementation, all 10 checks passed.
- With a broken one, 6 of them failed.

The throwaway copies were deleted.

**No collateral:** every other Go package, the other 79 frontend test files and the existing release-script tests are green.

## Ready for F
RED is valid. F may implement against these tests. Notes for F:
1. Add `bash scripts/history-gaps.test.sh` to `scripts/test-unit.sh`.
2. Change `main.go:95`'s registration together with the payload, or test #14 fails and Wails panics at runtime.
3. The window's mock for `translatewrapper.ts` in other TranslateWindow test files has no `ReportHistorySkipped`. If a declined commit happens in one of those files, vitest throws on the missing export. T repairs any such test at GREEN.
4. Regenerate `frontend/bindings` with `make bindings` (A finding 10).
