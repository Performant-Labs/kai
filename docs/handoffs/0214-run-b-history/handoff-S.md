# Handoff-S: Phase 9 - Run B: history (#131, #128)

**Date:** 2026-12-04
**Branch:** issue-0214-run-b-history
**Issue:** #214 (stories #131, #128)
**Handoff-T reviewed:** docs/handoffs/0214-run-b-history/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0214-run-b-history/handoff-A.md (plan review, PASS) and handoff-A-dup.md (anti-duplication gate, PASS)
**Handoff-F reviewed:** docs/handoffs/0214-run-b-history/handoff-F.md
**Operator-facing report:** none. This is not a visual audit (see the next two sections).

**Verdict: REWORK, test-only.** The production code meets both stories' acceptance criteria. Three branches F added have no test, and the "unit tests for the skip reasons" criterion (#128 AC5) is not met until they do. No `src/` change is required.

## A precondition
Confirmed. `handoff-A.md` returned PASS (11 warn findings, no blocks) and `handoff-A-dup.md` returned PASS (3 warn findings, no duplication).

## T precondition
Confirmed. `handoff-T-green.md` reports "Blocking issues: None", with `bash scripts/test-unit.sh` at exit 0 (Go all ok, frontend 908/908, script tests passing). I re-ran the following on HEAD and got the same results:
- `bash scripts/history-gaps.test.sh`: PASSED, 10 of 10.
- `historyListScreen.test.ts` and `translateTrigger.test.ts`: 27 of 27 passed.
- `go test ./internal/translate`: ok. This ran under the mutants described below, which pass only if the unmutated suite also does.

## Visual-diff-tool precondition
Not applicable, and I did not run a pixel diff. Reasons:
- This is a Wails desktop app. There is no served page for Playwright to capture, and the operator rule is to work headless.
- The change has no visual surface. #131 adds two event handlers to `HistoryList.svelte` and no markup or style. The Use button is deliberately untouched. #128 is a log, a script and a trigger word on a request.
- There is no reference to diff against: no `handoff-D.md`, no wireframe, no preview HTML.

The interaction itself is covered by the jsdom component tests. The one thing only a rendered app can show is #131's third acceptance criterion, which stays a hand check (see Scope check). Because this is a non-visual audit, no HTML report is written.

## Visual diff results
N/A (see above).

## Preview / spec sanity check
No source-of-truth defect, so no ADVISORY-HOLD. Two things in the issues are open or inconsistent. Neither blocks F's work:
- #131 asks the operator to confirm "single click or double-click as the main path" before building both. The acceptance criteria cover only the double-click.
- #128 spells the skip reasons with hyphens (`auto-superseded`). The repo's fixed-word style is snake_case (`sanitizeSkipReason`, `ErrorKind*`). T chose snake_case and recorded it in `decisions.md`. I accept that: use `auto_superseded` and `auto_not_committed` in any later doc or script.

## Spec compliance

| Requirement | Checked how | Compliant |
|---|---|---|
| #131 AC1: a double-click on a row emits `EventHistoryUse` with that row's payload exactly once | `historyListScreen.test.ts` "double-click on the row emits the Use event ... exactly once". It asserts the full payload with `toEqual` on the one `kai:history:use` call. I read `onRowDblclick` calling the existing `use(item)`: no second emit path. | YES |
| #131 AC2: a single click only selects, and the buttons' clicks do not bubble into the row | The "single click only selects" and "buttons' clicks do not bubble" tests. A third test covers a double-click on Copy, Show more and Delete: it does not use the row, and each button still does its own job. The `closest('button')` guard sits in the row handler. | YES |
| #131 AC3: checked on the installed app | Not automated. Belongs to U and the operator. | HAND CHECK, open |
| #131 "Wanted": no text selection from the double-click; Enter and the Use button keep working; the History list stays open; both the History window and Settings > History tab | `onRowMousedown` prevents the default on the second press outside a button, so a drag still selects. The test asserts the selection is cleared and Use fires once. Both screens mount `HistoryList`. | YES |
| #131 "Wanted": a clear row-sized single-click target (a larger Use button) | Not built. The issue says to confirm with the owner first, and there is no wireframe. A's finding 9 said to leave the button alone. | NOT BUILT, by design, owner decision open |
| #128 AC1: each trigger produces a request line, per-engine result lines and a history line with a reason | Tests: button, screenshot, auto, single-engine `Translate`, all four skip outcomes, a non-word trigger. Also the fill's three sources (`translateTrigger.test.ts`, hotkey tests) and `main_input_fill_event_test.go` (the Wails registration). I read the request and result lines in `activity_log.go`. The text is never logged (only `runes=`). Auto requests are at Debug, with the settled commit or drop at Info: the same split AC4's parenthetical asks for. | YES |
| #128 AC2: for a day of use, every History row matches a request id and every request without a row has a stated reason | `saveHistory` is the only History writer and the only `history=saved row=<id>` writer. Every skip path states a reason: identity, duplicate, failed, cancelled, superseded, store_failed, auto_superseded, auto_not_committed. Hand check on a real day. | CODE YES, hand check open |
| #128 AC3: a tool that lists requests with no matching History row | `scripts/history-gaps.sh` with `history-gaps.test.sh` (10 checks), wired into `scripts/test-unit.sh`. It reads rotated `.gz` days and ignores `frontend.log`. It opens History read-only and no log text reaches SQL. The line format matches the real one: the Go tests use `slog.NewTextHandler`, as the Rotator does. | YES |
| #128 AC4: within the existing retention, and a burst of auto-translations does not flood the log | `logutil` is untouched, so 30 days compressed still holds. `TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo` compares Info line counts for bursts of 2 and 12. | YES |
| #128 AC5: unit tests for the skip reasons in `saveHistory` and `CommitAutoHistory` | Covered: identity, duplicate, failed, cancelled, `auto_superseded` (both ways). **Not covered: `store_failed`, `superseded`, and the `autoLast` rule.** See Verdict. | NO |
| #128 "asks for", item 1: window shown or hidden, engine toggled, screenshot start, capture result and cancel | Not built (History opened and Settings changed are). Not in the acceptance criteria. See Scope check. | PARTIAL, advisory |
| #128 "asks for", item 2: a short text hash | Not built. My call: it is not needed. The `row=` in the history line is the join to History and is exact. A short unkeyed hash of a short text can be reversed by guessing, and kai.log "gets pasted into issues" (`manager.go:259`). | SETTLED: dropped |
| #128 "Open decision": a setting to log the full text | Not built. It would reverse #11 and #203 (never the text, only its length) with no owner decision, and the brief says "Needs from the owner: none". | SETTLED: not built |
| #128 item 5: capture failures with their cause (screenshot `signal: killed`, empty clipboard) | Not changed. Not in the acceptance criteria. | NOT BUILT, advisory |

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | `TranslateRequest.Trigger` is a typed `model.Trigger`, and the bindings generate the TS enum, so the window imports the words. `InputFillPayload` follows the `HistoryUsePayload` pattern. The `main.go` registration, both emit sites and the handler changed together, and test #14 pins the registration. |
| Error handling | PASS | A non-word trigger logs `invalid`, an empty one `none`, a bad request id or reason `invalid`. `saveHistory` now logs a refused insert instead of only the error. That `store_failed` line is untested (see Verdict). |
| UI/UX match to spec | PASS | The double-click behavior matches #131. The owner question about a larger Use button is open and is not in the acceptance criteria. |
| Accessibility | PASS | Enter on a row and the Use button still work. The `<li onclick>` without a key handler is a pre-existing Svelte a11y warning, and the row already had Enter-to-use. The double-click adds a pointer shortcut only. |
| Architecture gate | PASS | A and A-dup both PASS. I checked their five named risks against the diff and agree: no parallel log or store, one history writer, one fill event, shared request and result helpers, and regenerated bindings with no hand-written copies. I found nothing that conflicts with either verdict. |
| Code organization | PASS | `activity_log.go` is the one owner of the #128 lines. `saveHistory` and `auto_history.go` own their own skip reasons. No TODO, FIXME or `console.log` in the diff, and no commented-out code. `go.mod` and `go.sum` are unchanged. |
| Security | PASS | Never the text: only `runes=` is logged. The trigger, reason and request id are all allow-listed or length-bounded before they reach the log. `SaveConfig` logs changed JSON key names and never values. The gap tool reads History read-only and builds its row list from `SELECT id`. |
| Performance | PASS | One `slog` call per event. Auto requests log at Debug and only the settled commit at Info, so the default log does not grow per keystroke pause. |
| Visual regression | N/A | See the Visual-diff-tool precondition. |
| Naming consistency | PASS | Snake_case fixed words throughout, literal ASCII attribute keys, and i18n `log.*` messages in both locales (merged JSON regenerated). |
| Test quality (`testing/test-quality.md` §7) | FAIL | Three untested branches (below). Everything else passes: each test names one behavior and asserts attributes or payloads, never message text. Tiers are the cheapest sufficient. I found no duplicate, tautological or mock-shaped test, and the suite is proportionate to a two-story change. |

### Test-quality finding: three branches F added are not guarded

The rubric asks whether each test fails in isolation for the right reason, and whether the suite trips on every real regression in the changed behavior. To check that, I ran the translate package against three one-line mutants. I built them as copies in the session scratchpad and ran them with `go test -overlay`, so nothing was written to the worktree. Each mutant removes one of F's additions:

| Mutant | Result |
|---|---|
| `recordOutcome` no longer writes `history=skipped reason=superseded` (`activity_log.go:166`) | `ok internal/translate`: **survives** |
| `saveHistory` no longer writes `history=skipped reason=store_failed` (`service.go:1193`) | `ok internal/translate`: **survives** |
| `CommitAutoHistory` ignores `autoLast` (`newest := false`, `auto_history.go:89`) | `ok internal/translate`: **survives** |

Why each one matters:
1. **`superseded`.** F added it because without it a manual request replaced by another would appear in the gap tool with no reason. That is AC2 ("every request without a row has a stated skip reason"). No test drives a superseded manual request to a history line, and none checks the `outcome=superseded` result line stays below Info.
2. **`store_failed`.** It is the third skip reason `saveHistory` can state, after identity and duplicate, which are tested. AC5 names the skip reasons in `saveHistory`. `handoff-T-green.md` lists "a failed save logs `store_failed`" under error paths as PASS, but no test drives it, so that line is wrong. A grep for the word finds only production code.
3. **`autoLast`.** F added a field and a method so that committing the newest automatic request, when every engine of it failed or was cancelled, does not log a false `auto_superseded` at Info. That is a rule inside `CommitAutoHistory`, which AC5 names. Only the positive case (a replaced id logs the reason) is tested.

## Scope check
- **Delivered as scoped.** Both stories' automatable acceptance criteria are built and tested. The extra pieces (`Translate` gets a request id, `logEngineEnded` is now a wrapper, `ReportHistorySkipped` and `sanitizeRequestID`) are what A's plan prescribed. Not over-delivered.
- **One F pass over the scope cap, across Go, the window and a script.** F explained why: one run, one PR, A passed it whole, and T's RED covered all of it. I accept that.
- **Under-delivered against the issue body, not the acceptance criteria.** The brief copies each story's acceptance as its criteria, and that is what I gated on. #128's wider list is partly unbuilt: window shown or hidden, engine toggled, screenshot start, capture result and cancel, the capture-failure causes of item 5, and the text hash. I settled the hash and the full-text setting above. The rest I treat as follow-up, and the pull request must say `Refs #128`, not `Closes`. If the operator wants those action lines in this PR, that is a production rework, and the operator should say so.
- **Hand checks.** #131 AC3 and #128 AC2 are checks on the installed app. The pull request says `Refs #131` and `Refs #128`. U and the operator own them, and `scripts/history-gaps.sh` is the tool for #128 AC2.

## Verdict

REWORK. TEST-ONLY: no `src/` change is required. Add three tests to `internal/translate/activity_log_test.go`. Each must fail when its mutant above is applied, and fail for the right reason. Touch no production file.

1. **`superseded`.** A manual request replaced while it runs logs `history=skipped reason=superseded` with its request id and engine, at Info. Its result line is `outcome=superseded` and does not appear at Info. Follow `TestSupersededRequestEmitsNothing` in `service_cancel_test.go` (about line 534): a first request blocked in the engine, then a second manual request on the same session. A fifth subtest in `TestEveryHistorySkipReasonIsLoggedWithTheRequest` fits.
2. **`store_failed`.** Close the history store that `newCancelService` returns (`hist.Close()`) before a translation. Assert an Info `history=skipped reason=store_failed` line with the request id and engine, and no `history=saved` line for it. This is saveHistory's third skip reason.
3. **`autoLast`.** An automatic request whose only engine fails (`failingEngine`), then `CommitAutoHistory(id)` at Info logs no `auto_superseded` line for that id. Keep the existing replaced-id test as the positive case. Put the new one beside `TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded` as a third subtest.

After the repair, T should re-run `bash scripts/test-unit.sh` and also correct the "error paths" line in `handoff-T-green.md`.

## Advisory notes
- **PR text.** `Refs #131` and `Refs #128`. Suggested body note for #128: built are the request, result and history lines, `trigger=`, History opened, Settings changed and the gap tool. Left for a follow-up: window shown or hidden, engine toggled, screenshot start, capture result and cancel, capture-failure causes (item 5), and the undecided full-text setting. For #131: double-click is done; the larger single-click target waits on the owner's choice.
- **Reverse direction of AC2.** `history-gaps.sh` lists requests with no row. It does not list a History row that has no log line. For new rows that cannot happen, because `saveHistory` is the only writer and always logs. A `--rows-without-log` mode would still make AC2's first half mechanical for the hand check. Optional.
- **Auto requests at the default level.** An automatic request whose engines all failed or were cancelled leaves no line at Info (F's known issue). The gap tool sees no request for it either, so the two agree. A settled auto commit or drop shows `trigger=-` in the gap tool's output, because only the Debug request line carries `trigger=auto`. The skip reason (`auto_superseded`, `auto_not_committed`) still says it was automatic.
- **Doc pointer.** The gap tool's usage is in its header comment only. A one-line mention in a `docs/` page the next time one is touched would help someone who finds a gap, but AC3 does not require it.
- **Pre-existing, not from this run.** `sessionRetention.test.ts` fails `prettier --check` on unrelated lines. svelte-check cannot start here (TypeScript 7 and 6 mismatch), so the window was compiled with `vite build` and not type-checked. Other TranslateWindow test files mock `translatewrapper.ts` without `ReportHistorySkipped`, and none reaches a declined commit today.
