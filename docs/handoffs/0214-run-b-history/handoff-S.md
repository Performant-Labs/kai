# Handoff-S: Phase 9 - Run B: history (#131, #128)

**Date:** 2026-12-04 (round 2: after the test-only repair that S asked for in round 1)
**Branch:** issue-0214-run-b-history
**Issue:** #214 (stories #131, #128)
**Handoff-T reviewed:** docs/handoffs/0214-run-b-history/handoff-T-green.md (rework round, with handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0214-run-b-history/handoff-A.md (plan review, PASS) and handoff-A-dup.md (anti-duplication gate, PASS in round 1 and in round 2)
**Handoff-F reviewed:** docs/handoffs/0214-run-b-history/handoff-F.md
**Operator-facing report:** none. This is not a visual audit (see the visual-diff section).

**Verdict: PASS.** Both stories' automatable acceptance criteria are built and tested, and the one round-1 finding (three skip branches with no test) is repaired. The pull request must say `Refs #131` and `Refs #128`, not `Closes`: each story still has a hand check on the installed app.

## A precondition
Confirmed. `handoff-A.md` returned PASS (11 warn findings, no blocks). `handoff-A-dup.md` returned PASS for the production diff (7a86481..c0977c9) and again for the repair (c0977c9..cea527e), with warn findings only and no duplication.

## T precondition
Confirmed. `handoff-T-green.md` reports "Blocking issues: None", with `bash scripts/test-unit.sh` at exit 0 after the repair (Go all ok, frontend 908 of 908, release and gap-tool script tests passing). Its "Error paths" line now matches the code: the round-1 version claimed a `store_failed` test that did not exist, and the corrected line lists the tests that drive it.

## Visual-diff-tool precondition
Not applicable, and I ran no pixel diff. Reasons:
- This is a Wails desktop app. There is no served page for Playwright to capture, and the operator rule is to work headless.
- The change has no visual surface. #131 adds two event handlers to `HistoryList.svelte` and no markup or style. #128 is a log, a script and a trigger word on a request.
- There is no reference to diff against: no `handoff-D.md`, no wireframe, no preview HTML.

The interaction itself is covered by the jsdom component tests. The one thing only a rendered app can show is #131's third acceptance criterion, which stays a hand check. Because this is a non-visual audit, no HTML report is written.

## Visual diff results
N/A (see above).

## Preview / spec sanity check
No source-of-truth defect, so no ADVISORY-HOLD. Two things in the issues are open or inconsistent. Neither blocks F's work:
- #131 asks the operator to confirm "single click or double-click as the main path" before building both. The acceptance criteria cover only the double-click.
- #128 spells the skip reasons with hyphens (`auto-superseded`). The repo's fixed-word style is snake_case (`sanitizeSkipReason`, `ErrorKind*`). T chose snake_case and recorded it in `decisions.md`. I accept that: use `auto_superseded` and `auto_not_committed` in any later doc or script.

## What changed since round 1
`git diff c0977c9..HEAD` touches five files: `internal/translate/activity_log_test.go` (+63 lines) and four handoff documents. No production file moved, so my round-1 reading of the production diff stands. `gofmt -l internal/translate` is clean and the worktree has no stray files.

## Spec compliance

| Requirement | Checked how | Compliant |
|---|---|---|
| #131 AC1: a double-click on a row emits `EventHistoryUse` with that row's payload exactly once | `historyListScreen.test.ts` "double-click on the row emits the Use event ... exactly once". It asserts the full payload with `toEqual` on the one `kai:history:use` call. The row handler calls the existing `use(item)`: no second emit path. | YES |
| #131 AC2: a single click only selects, and the buttons' clicks do not bubble into the row | The "single click only selects" and "buttons' clicks do not bubble" tests, plus a test that a double-click on Copy, Show more and Delete does not use the row. The `closest('button')` guard sits in the row handler. | YES |
| #131 AC3: checked on the installed app | Not automated. Belongs to U and the operator. | HAND CHECK, open |
| #131 "Wanted": no text selection from the double-click; Enter and the Use button keep working; both the History window and Settings > History tab | `onRowMousedown` prevents the default on the second press outside a button. The test asserts the selection is cleared and Use fires once. Both screens mount `HistoryList`. | YES |
| #131 "Wanted": a row-sized single-click target (a larger Use button) | Not built. The issue says to confirm with the owner first, and there is no wireframe. A's finding 9 said to leave the button alone. | NOT BUILT, by design, owner decision open |
| #128 AC1: each trigger produces a request line, per-engine result lines and a history line with a reason | Go tests for the button, screenshot, auto and single-engine `Translate` triggers, all the skip outcomes, and a non-word trigger. The fill's three sources (`translateTrigger.test.ts`, hotkey tests) and `main_input_fill_event_test.go` (the Wails registration). The text is never logged, only `runes=`. | YES |
| #128 AC2: for a day of use, every History row matches a request id and every request without a row has a stated reason | `saveHistory` is the only History writer and the only `history=saved row=<id>` writer. Every skip path states a reason: identity, duplicate, failed, cancelled, superseded, store_failed, auto_superseded, auto_not_committed. | CODE YES, hand check open |
| #128 AC3: a tool that lists requests with no matching History row | `scripts/history-gaps.sh` with `history-gaps.test.sh` (10 checks), wired into `scripts/test-unit.sh`. It reads rotated `.gz` days and ignores `frontend.log`, opens History read-only, and no log text reaches SQL. | YES |
| #128 AC4: within the existing retention, and a burst of auto-translations does not flood the log | `logutil` is untouched, so 30 days compressed still holds. `TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo` compares Info line counts for bursts of 2 and 12. | YES |
| #128 AC5: unit tests for the skip reasons in `saveHistory` and `CommitAutoHistory` | Identity, duplicate, failed, cancelled, `auto_superseded` (both ways) from round 1, and now `superseded`, `store_failed` and the `autoLast` rule. Each is shown to fail under a mutant (next section). | YES (was NO in round 1) |
| #128 "asks for", item 1: window shown or hidden, engine toggled, screenshot start, capture result and cancel | Not built (History opened and Settings changed are). Not in the acceptance criteria. See Scope check. | PARTIAL, advisory |
| #128 "asks for", item 2: a short text hash | Not built. My call: it is not needed. The `row=` in the history line is the exact join to History, and a short unkeyed hash of a short text can be reversed by guessing while kai.log gets pasted into issues. | SETTLED: dropped |
| #128 "Open decision": a setting to log the full text | Not built. It would reverse #11 and #203 (never the text, only its length) with no owner decision, and the brief says "Needs from the owner: none". | SETTLED: not built |
| #128 item 5: capture failures with their cause | Not changed. Not in the acceptance criteria. | NOT BUILT, advisory |

## Test-quality audit (`testing/test-quality.md` §7), round 2

The round-1 finding was that three branches F added were not guarded: a mutant that removed any one of them left `go test ./internal/translate` green. T added three subtests to `internal/translate/activity_log_test.go` and touched no production file. I did not take T's mutation table on trust. I rebuilt the mutants as copies in `$TMPDIR` and ran them with `go test -overlay`, so nothing was written to the worktree (`git status` is clean after each run).

| Mutant (production line) | Result on HEAD |
|---|---|
| `recordOutcome` drops the `superseded` history line (`activity_log.go:166`) | FAIL `TestEveryHistorySkipReasonIsLoggedWithTheRequest/superseded`, nothing else |
| `saveHistory` drops the `store_failed` line (`service.go:1193`) | FAIL `.../store_failed`, nothing else |
| `CommitAutoHistory` sets `newest := false` (`auto_history.go:89`) | FAIL `TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded/the_commit_of_the_newest_request_that_failed`, nothing else |
| A superseded result line is no longer downgraded to Debug (`activity_log.go:111`), which is the second assertion in the `superseded` subtest | FAIL `.../superseded` at `activity_log_test.go:271`, with the Info line quoted |

Unmutated, the two test functions pass. The three subtests pass 10 times under `-race` with no flake, and the full `internal/translate` package passes (24.7 s).

Per-test review:
- **`superseded` (`activity_log_test.go:247`).** One behavior: a manual request another one replaces while it runs states `superseded` at Info with its request id and engine, and its result line stays below Info. Both assertions are about the same request outcome, and the second is the only guard on the Debug downgrade (mutant 4). It follows `TestSupersededRequestEmitsNothing` (blocked first request, then a second on the same session). It fails for the right reason: the mutant 1 failure is the "no Info history line" message, and the mutant 4 failure quotes the Info line.
- **`store_failed` (`activity_log_test.go:277`).** One behavior: when History refuses the row, the log says `store_failed` and does not say `saved`. Closing the store is a faithful way to reach the branch, because the ignored `FindByKey` error leaves `dup` at 0 and `InsertHistory` is reached. The `history=saved` check is a real guard against a false "saved" line.
- **`the commit of the newest request that failed` (`activity_log_test.go:424`).** One behavior: committing the newest automatic request, whose only engine failed, returns 0 and is not called superseded. `CommitAutoHistory` is synchronous, so the "no line" assertion cannot pass because the line has not been written yet. Mutant 3 confirms it is not vacuous. The positive case (a replaced id logs `auto_superseded`) stays as its sibling subtest.
- **Tier and style.** All three sit in the existing package-integration tests at the cheapest sufficient tier. They assert attributes (request, engine, history, reason), not message text. The diff defines no new helper, fixture or test file. A-dup noted that the blocked-first-request setup is now written twice, and a third copy would justify a shared helper. That is advisory only.
- **Proportionality.** Three subtests for three branches that each have a mutant that survived. No duplicate, tautological, unreachable-outcome or mock-shaped test, and no "delete or merge" finding. The suite as a whole is proportionate to a two-story change.

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | `TranslateRequest.Trigger` is a typed `model.Trigger`, and the bindings generate the TS enum, so the window imports the words. `InputFillPayload` follows the `HistoryUsePayload` pattern. The `main.go` registration, both emit sites and the handler changed together, and test #14 pins the registration. |
| Error handling | PASS | A non-word trigger logs `invalid`, an empty one `none`, a bad request id or reason `invalid`. `saveHistory` logs a refused insert with `store_failed`, and that line is now tested. |
| UI/UX match to spec | PASS | The double-click behavior matches #131. The owner question about a larger Use button is open and is not in the acceptance criteria. |
| Accessibility | PASS | Enter on a row and the Use button still work. The `<li onclick>` without a key handler is a pre-existing Svelte a11y warning, and the row already had Enter-to-use. The double-click adds a pointer shortcut only. |
| Architecture gate | PASS | A and A-dup both PASS, round 2 included. I checked A's five named risks against the diff and found nothing that conflicts with either verdict: no parallel log or store, one history writer, one fill event, shared request and result helpers, and regenerated bindings with no hand-written copies. |
| Code organization | PASS | `activity_log.go` is the one owner of the #128 lines. `saveHistory` and `auto_history.go` own their skip reasons. No TODO, FIXME or `console.log` in the diff, and no commented-out code. `go.mod` and `go.sum` are unchanged. |
| Security | PASS | Only `runes=` is logged, never the text. The trigger, reason and request id are allow-listed or length-bounded before they reach the log. `SaveConfig` logs changed JSON key names and never values. The gap tool reads History read-only. |
| Performance | PASS | One `slog` call per event. Auto requests log at Debug and only the settled commit at Info, so the default log does not grow per keystroke pause. |
| Visual regression | N/A | See the visual-diff section. |
| Naming consistency | PASS | Snake_case fixed words, literal ASCII attribute keys, and i18n `log.*` messages in both locales (merged JSON regenerated). |
| Test quality (`testing/test-quality.md` §7) | PASS | Round-1 finding repaired and verified with four mutants (above). |

## Scope check
- **Delivered as scoped.** Both stories' automatable acceptance criteria are built and tested. The extra pieces (`Translate` gets a request id, `logEngineEnded` is a wrapper, `ReportHistorySkipped` and `sanitizeRequestID`) are what A's plan prescribed. The round-2 change is test-only and in scope: it is exactly the three subtests I asked for, with no production edit.
- **One F pass over the scope cap, across Go, the window and a script.** F explained why: one run, one PR, A passed it whole, and T's RED covered all of it. I accept that.
- **Under-delivered against the issue body, not the acceptance criteria.** The brief copies each story's acceptance as its criteria, and that is what I gated on. #128's wider list is partly unbuilt: window shown or hidden, engine toggled, screenshot start, capture result and cancel, the capture-failure causes of item 5, and the text hash. I settled the hash and the full-text setting above. The rest is follow-up, so the pull request says `Refs #128`. If the operator wants those action lines in this PR, that is a production rework and the operator should say so.
- **Hand checks.** #131 AC3 and #128 AC2 are checks on the installed app. The pull request says `Refs #131` and `Refs #128`. U and the operator own them, and `scripts/history-gaps.sh` is the tool for #128 AC2.

## Verdict

PASS — all automatable acceptance criteria are met, the implementation is spec-compliant, and the quality gate is satisfied. Ready for O to commit and open the pull request with `Refs #131` and `Refs #128`.

## Advisory notes
- **PR text.** `Refs #131` and `Refs #128`. Suggested body note for #128: built are the request, result and history lines, `trigger=`, History opened, Settings changed and the gap tool. Left for a follow-up: window shown or hidden, engine toggled, screenshot start, capture result and cancel, capture-failure causes (item 5), and the undecided full-text setting. For #131: double-click is done; the larger single-click target waits on the owner's choice.
- **Reverse direction of AC2.** `history-gaps.sh` lists requests with no row. It does not list a History row that has no log line. For new rows that cannot happen, because `saveHistory` is the only writer and always logs. A `--rows-without-log` mode would still make AC2's first half mechanical for the hand check. Optional.
- **Auto requests at the default level.** An automatic request whose engines all failed or were cancelled leaves no line at Info (F's known issue). The gap tool sees no request for it either, so the two agree. A settled auto commit or drop shows `trigger=-` in the gap tool's output, because only the Debug request line carries `trigger=auto`. The skip reason still says it was automatic.
- **Doc pointer.** The gap tool's usage is in its header comment only. A one-line mention in a `docs/` page the next time one is touched would help, but AC3 does not require it.
- **Test helper.** The blocked-first-request setup now appears in `service_cancel_test.go` and in the `superseded` subtest. Fold it into one helper if a third copy is needed.
- **Pre-existing, not from this run.** `sessionRetention.test.ts` fails `prettier --check` on unrelated lines. svelte-check cannot start here (TypeScript 7 and 6 mismatch), so the window was compiled with `vite build` and not type-checked. Other TranslateWindow test files mock `translatewrapper.ts` without `ReportHistorySkipped`, and none reaches a declined commit today.
