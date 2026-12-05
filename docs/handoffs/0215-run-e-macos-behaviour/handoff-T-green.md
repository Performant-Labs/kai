# Handoff-T-green: Phase 7 - Run E: native macOS behaviour (#176 only; #155 out of this run)

**Date:** 2026-12-04 (re-written for the test-only rework round)
**Branch:** issue-0215-run-e-macos-behaviour
**Issue:** #215 (story #176)
**Handoff-F reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-F.md
**Handoff-T-red:** docs/handoffs/0215-run-e-macos-behaviour/handoff-T-red.md

## Test-only rework (S findings, #678): what changed
Only `internal/execkey/capture_sequence_darwin_test.go` changed. No production file was touched (`git status` shows that one file modified).

1. **Finding 1, no test for the `current != stale` guard (`controller.go:142`):** covered by the new T2b.
   - Scenario: the step-2 clear does not land, so `before` is the old text. The target app then writes that same old text after the key post, so the count moves but the text is unchanged.
   - Expected `("", ErrStaleClipboard)`.
2. **Finding 2, T2's second subtest ("a clipboard manager restores the old text after each write") took the same branch as the first:** the base is read after the clear, so the manager's extra count bumps were already inside the base. It could not fail alone.
   - Removed it. T2 is now the single "writes do not land" scenario (no table, no `t.Parallel`), and its comment no longer claims the clipboard-manager case.
   - Net test count: T2 had 2 subtests, now T2 (1 scenario) plus T2b (1 test), so 2 in total, no net change.

**Mutation check (throwaway `go -overlay`, copy kept outside the worktree, removed after):** deleting only `&& current != stale` from `pollCopiedText`:
- `TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection` FAILS with `CopySelection returned "old clipboard text, put back after the key 4tRw8Lz": the old text coming back after the key was taken as the selection`.
- No other test fails, so T2b alone pins the guard.
- On F's real code T2b PASSES (1.24s).

## GREEN confirmation
Authoritative command, run under the build env and process guard: `bash scripts/test-unit.sh` -> **exit 0** (re-run after the rework).
- One earlier run in this round exited 1: `scripts/install-release.test.sh` check "... and the image is unmounted again" (`hdiutil info | grep -c image-path` differs before and after). `hdiutil info` is machine-global and showed a system CoreSimulator image come and go, so this is an environment race, not a result of this change (test-only change in `internal/execkey`; no script touched). The immediate re-run exited 0 with every check ok. Go and frontend stages were green in both runs.
- Go stage: every package `ok` (execkey 8.7s, hotkey, i18n, doublecopy, selection, translate, service, settings, engine, and the rest). No FAIL line anywhere in the log.
- Frontend: `Test Files 82 passed (82)`, `Tests 895 passed (895)`.
- Release-script tests: all `ok`, ending in `PASS`.

Targeted `go test -vet=off -count=1 -v ./internal/execkey/ ./internal/hotkey/`: all PASS. This includes:
- T1 `TestCopySelection_CopyArrives_ReturnsTheSelectionAndRestoresTheUsersClipboard`
- T2 `TestCopySelection_ClipboardNeverChanges_ReportsAStaleCopyNotTheOldText` (one scenario since the test-only rework below)
- T2b `TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection` (added in the rework, replaces T2's second subtest)
- T3 `TestCopySelection_TextChangesWithoutTheChangeCountMoving_IsNotTakenAsTheSelection`
- T4 `TestCopySelection_CopyKeyGetsNothing_IsAnEmptySelectionNotAStaleCopy`
- T5 `TestCopySelection_ChangeCountUnknown_StillReturnsTheCopiedSelection`
- T6 `TestGuardedCopy_PermissionPresent_PassesTheCapturesStaleErrorThrough`
- T7 the three existing `TestGuardedCopy_*`
- T8 `TestTriggerCopyKey_StaleCopy_EmitsCopyKeyFailedNotTheOldTextOrThePermissionMessage`
- T9 `TestEveryOwnKeyTapIsMarkedFirst`
- the six unchanged `TestPollClipboardText_*`

**Spot-check that the tests fail when the behavior is removed** (mutations of F's code in a throwaway copy outside the worktree, since removed):
- M1: `moved := count() > base` replaced by `moved := true` -> `TestCopySelection_TextChangesWithoutTheChangeCountMoving_IsNotTakenAsTheSelection` FAILS.
- M2: `staleCopy` returns `nil` instead of `ErrStaleClipboard` -> T2 and T3 FAIL.
The Phase-4 mutations (stale log at Debug, stale log carrying the text, unknown count failing closed) were already shown caught against the sketch. Under F's real code the log-level and text-leak assertions in T2 and the fail-closed assertion in T5 are GREEN.

## Tier 1 results
| Check | Result |
|---|---|
| `bash scripts/test-unit.sh` (F's reported command, re-run) | exit 0, matches F |
| `gofmt -l internal/execkey internal/hotkey` | no output, PASS |
| `go vet ./internal/execkey/ ./internal/hotkey/ ./internal/i18n/` | ok, PASS |
| `GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go vet ./internal/execkey/ ./internal/hotkey/` (checks the `!darwin` stub `copy_other.go` compiles) | ok, PASS |
| i18n merged-vs-split and parity tests | pass in the suite (the key is in both split files and both merged files) |
| Diff scope (against the merge base `8e1027f`) | only `internal/execkey`, one test in `internal/hotkey`, the i18n log key in 4 JSON files and the run's handoffs. `main.go`, `TranslateWindow.svelte`, translate-window i18n, `scripts/test-unit.sh` and `.github/workflows/*` are untouched, and nothing was done for #155. |
| Build / server / API smoke | N/A: no HTTP surface and no UI. `go build ./...` stops on the `frontend/dist` embed in a worktree with no frontend build, as F reported, and is unrelated. Not re-run. |
| `golangci-lint` | Not run (the local binary is older than the Go toolchain, as F reported). Not a finding about the code. |

Discrepancies with F's results: none.

## Tier 2 results
- **Test coverage per criterion:** PASS. Each criterion has a test (see the next section).
- **Test quality:** PASS. Each test names one behavior.
  - T2/T3 are the two RED-bearing tests. T1, T4 and T5 are guards for the neighbouring outcomes (arrived, empty, unknown count), each pinned once.
  - The fakes sit only at the 4 seams, so the real `copyAndRestore`/`copySelection`/poll run.
  - T9 is a source pin, the only automatable tier for an order that needs a live main thread, and it is retargeted to the single seam default, not loosened.
  - The suite is proportionate: 1 new file, about 300 lines, and about 5 s of added runtime, for one behavior change.
- **Type safety:** PASS. There are no `any` casts introduced, and the `[]any` in `defaultPostKey` is robotgo's variadic signature. The signature changes are consistent across `copy_darwin.go`, `copy_other.go` (checked by the Windows cross-vet) and `controller.go`.
- **Error handling:** PASS. The stale path, the empty path, the unknown-count path and the permission-missing path are each tested. Not tested, and unchanged behaviour: a failing key post (`("", nil)` plus a Warn). Advisory only.
- **Data integrity (clipboard):** PASS. The restore (clear, then write back the backup) always runs, including after a stale round (T1, T2 assert the exact write order).
- **API contract:** PASS. `CopySelection() (string, error)` keeps its signature. The new `ErrStaleClipboard` is distinct from `ErrAccessibilityMissing`. `hotkey` maps it to exactly one `EventCopyKeyFailed` with no payload (T8).
- **Security / privacy (#11):** PASS. The new Warn log carries `len(leftover)` only. T2 asserts that the stale text appears in no log message or attribute.
- **Migration safety:** N/A, no schema.
- **Playwright / e2e:** N/A, no UI surface in this run.

## Acceptance criteria status
- **#176 Wanted 1: "never translate text that was not the current selection; if the copy did not arrive, show that it failed":** PASS. T2, T3 and T8 back it. Scope is the copy-key branch only, as the brief says; the auto-clipboard branch is unchanged.
- **#176 Wanted 2: "a test with a fake clipboard that never changes after the simulated copy":** PASS. T2 (both subtests) is that test.
- **#176 Wanted 3: "checked in WhatsApp on a real Mac":** NOT AUTOMATABLE. It is the owner's hand check, and the PR says `Refs #176`.
- **Brief test seam, count-gated check, reuse of the failure path, one i18n log line in both locales, no new event:** PASS. T1 to T9, plus the i18n parity tests.
- **#155:** out of this run, nothing changed (confirmed from the diff).

## Blocking issues
None.

## Advisory notes
- **T1-T5 are `_darwin_test.go`**, so ubuntu CI does not run them. They ran and passed here on macOS.
- **As A warn 5 and F's Known issues say,** on a real NSPasteboard the count gate gives the same answer as the old text check in the cases the issue describes. This hardens the copy key and names the outcome. It is not a proven WhatsApp fix, and the new Warn line `[CopyKey] Copy key sent but the copy did not arrive...` in kai.log is what the hand check should look for.
- **The Arrived rule also requires `text != before`.** F chose this, and it fails safe: it shows the failure toast only when the step-2 clear did not land and the selection equals the old clipboard text.
- **Lint did not run** in this environment (toolchain mismatch). CI will run it.
- **UI hand-off:** no UI surface, so U is N/A. Ready for S.
