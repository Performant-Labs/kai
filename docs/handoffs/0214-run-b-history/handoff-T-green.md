# Handoff-T-green: Phase 7 - Run B: history (#131, #128)

**Date:** 2026-12-04 (rework round: test-only, from S)
**Branch:** issue-0214-run-b-history
**Issue:** #214 (stories #131, #128)
**Handoff-F reviewed:** docs/handoffs/0214-run-b-history/handoff-F.md
**Handoff-T-red:** docs/handoffs/0214-run-b-history/handoff-T-red.md

## Test repair (T owns tests)

F flagged five existing source-text tests that pinned the old no-argument call shape of `translateWithSwitch`. The intent of each still holds (the button, Cmd+Enter and the fill go through the switch-aware wrapper, never `doTranslate`). I changed only the literal each one matches, in 4 files, 5 assertions:

- `frontend/src/components/autoSourceSwitch.test.ts`: the button markup is now `onclick={() => translateWithSwitch(Trigger.TriggerButton)}`.
- `frontend/src/components/sessionRetention.test.ts`: the fill handler calls `translateWithSwitch(fill.source)`.
- `frontend/src/components/sourceUndo.test.ts`: the order check anchors on `translateWithSwitch(`; `setSource(text, 'program')` must still come first.
- `frontend/src/components/translateShortcut.test.ts` (2): Cmd+Enter calls `translateWithSwitch(Trigger.TriggerCmdEnter)`; the hint-markup anchor is the new button literal.

No assertion was loosened beyond the call shape. The new patterns also pin the trigger word for the button and Cmd+Enter. I ran prettier on these files, found it reformatted unrelated, pre-existing lines in `sessionRetention.test.ts`, and reverted that file to a minimal one-line change. The files are staged by explicit path. No production code was changed.

## Test-only rework (S findings: three skip branches had no test)

S built three one-line mutants and all survived. I added three subtests, all in `internal/translate/activity_log_test.go` (no production code changed; two imports added, `fmt` and `sync/atomic`):

1. `TestEveryHistorySkipReasonIsLoggedWithTheRequest/superseded`: a manual request replaced by a second one while it runs logs `history=skipped reason=superseded` with its request id and engine at Info, and its `outcome=superseded` result line is absent at Info (it is Debug).
2. `TestEveryHistorySkipReasonIsLoggedWithTheRequest/store_failed`: the history store from `newCancelService` is closed before the translation; an Info `history=skipped reason=store_failed` line names the request and engine, and no `history=saved` line exists for it.
3. `TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded/the commit of the newest request that failed`: an auto request whose only engine fails (`failingEngine`), then `CommitAutoHistory(id)` returns 0 and logs no `auto_superseded` line for that id at Info.

Mutation check (copies in the scratchpad, applied with `go test -overlay`; nothing written to the worktree). Each mutant now fails exactly the new subtest and nothing else:

| Mutant | Result |
|---|---|
| `recordOutcome` drops the `superseded` history line | FAIL `.../superseded` |
| `saveHistory` drops the `store_failed` line | FAIL `.../store_failed` |
| `CommitAutoHistory` sets `newest := false` | FAIL `.../the_commit_of_the_newest_request_that_failed` |

The three subtests pass 20 times under `-race` (no flake). `bash scripts/test-unit.sh` (process-guarded) exits 0 after the change.

## GREEN confirmation

- `bash scripts/test-unit.sh` (process-guarded): exit 0. It covers the Swift bridge build, Go (all 20 packages ok, including `internal/translate` 13.5 s, `internal/service`, `internal/hotkey`, `internal/i18n`), `pnpm --dir frontend test` (`Test Files 83 passed (83)`, `Tests 908 passed (908)`), `release.test.sh`, `release-ask-ai.test.sh`, `install-release.test.sh` and `history-gaps.test.sh` (PASSED, 10/10).
- Frontend run again alone after the last test edit: 83 files, 908 tests, all passed.
- Root package test (#14, outside the suite): `go test -vet=off . -run InputFillIsRegistered -count=1` gives `ok cnb.cool/dtapp/kai` (after `pnpm --dir frontend build`, so the embed exists).
- Spot-check that tests pin behavior (mutation, reverted afterwards, worktree clean of them):
  - Deleting the row's `ondblclick` in `HistoryList.svelte`: 2 tests fail (exactly-once Use payload, no leftover selection).
  - Making `triggerWord` treat no trigger as known: `TestAButtonTranslationLogsItsRequestTheEngineResultAndTheSavedRow` fails.

## Tier 1 results

| Check | Result |
|---|---|
| Swift bridge build, Go tests (`-vet=off ./internal/... ./pkg/...`) | PASS |
| Frontend tests (908) | PASS |
| `pnpm --dir frontend build` | PASS (vite built) |
| `gofmt -l internal main.go` | PASS (clean) |
| Release-script tests and `history-gaps.test.sh` | PASS |
| Root-package `InputFillIsRegistered` | PASS |
| svelte-check | NOT RUN: it cannot start here (TypeScript 7/6 install mismatch), as F reported. The window compiled under `vite build`. |
| Server start / curl API smoke | N/A: desktop (Wails) app, no HTTP server. The wrappers are exercised by the Go unit tests. |

I reproduced the commands F reported and got the same results, except F's 5 flagged failures, which are now repaired.

## Tier 2 results

- **Coverage per criterion:** every #131 and #128 criterion that is automatable has a test (below). PASS.
- **Test quality:** each test names one behavior and asserts attributes or payloads, not message text. Tiers are cheapest sufficient (unit for wrappers and hotkey, package integration for the log, component for the window, script test for the gap tool). No duplicates found. The suite is proportionate to a two-story change. PASS.
- **Type safety:** the trigger is a typed `model.Trigger` with generated bindings, so the window does not re-declare the words. No `any` casts added in changed frontend files that I saw. PASS (svelte-check not runnable).
- **Error paths:** an unknown trigger logs `invalid`, an empty one logs `none`, a bad request id or reason logs `invalid` (tests 5, 10). Every skip reason of `saveHistory`, `recordOutcome` and `CommitAutoHistory` is now driven by a test: identity, duplicate, failed, cancelled, superseded, store_failed (a closed store), auto_superseded (both paths), and the newest failed auto request is not called superseded. Each of the three added branches was shown to fail under a mutant (see the rework section). PASS.
- **Data integrity:** `history.db` schema unchanged (no migration). `history-gaps.sh` opens History read-only and builds its row list from `SELECT id`; no log text reaches SQL. PASS.
- **Security / privacy:** text, trigger free text, and setting values never reach the log (tests 1, 5, 10, 12). The request id and reason are allow-listed. PASS.
- **API contract:** the new `trigger` field, `InputFillPayload`, `ReportHistorySkipped` binding and the `main.go` registration agree (test 14 passes, so Wails will not panic on a fill).
- **Migration safety:** N/A.
- **Playwright:** the project has none in this suite. N/A.
- **Evidence appendix:** `evidence.md` (F's) lists the unchanged-code facts my tests rely on (`InsertHistory`/`FindByKey` ids, request-id shapes, log naming, Wails registration). I added nothing: the tests depend on nothing else outside the diff.

## Acceptance criteria status

- #131 AC1 (double-click emits `EventHistoryUse` once with the row's payload): PASS, `historyListScreen.test.ts` "double-click to use".
- #131 AC2 (single click only selects; button clicks do not bubble): PASS, same block (guards).
- #131 AC3 (checked on the installed app): not automated. Belongs to U and the operator, so the PR should say `Refs #131` unless that is done.
- #128 AC1 (request line, per-engine results, history line with reason, per trigger): PASS, tests 1-8 (Go), 16 (window sends the trigger), 13 (hotkey sources).
- #128 AC2 (a day of use, every row matched): operational check with `scripts/history-gaps.sh`; not automated. Hand check, so `Refs #128`.
- #128 AC3 (gap tool): PASS, `scripts/history-gaps.test.sh` (10 checks), now wired into `scripts/test-unit.sh`.
- #128 AC4 (no flood, within retention): PASS, `TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo`. Retention itself is the existing rotator.
- #128 AC5 (unit tests for the skip reasons in `saveHistory` and `CommitAutoHistory`): PASS, tests 2 and 7, plus the three subtests added in the rework (superseded, store_failed, newest failed auto commit).

## Blocking issues

None.

## Advisory notes

- U/S must judge: the action lines F did not build (window shown or hidden, engine toggled, screenshot start or cancel) against #128 item 1.
- #131 AC3 and #128 AC2 are hand checks (see above).
- The U surface is the History window (double-click) and the translate window (triggers); the e2e suite does not cover them, so U should walk both live.
- Pre-existing: `sessionRetention.test.ts` does not pass `prettier --check` (unrelated lines); I left it as it was.
- Other TranslateWindow test files mock `translatewrapper.ts` without `ReportHistorySkipped`; none hits a declined commit today.
