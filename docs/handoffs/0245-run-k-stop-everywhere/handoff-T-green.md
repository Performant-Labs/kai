# Handoff-T-green: Phase 7 - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243)
**Handoff-F reviewed:** `docs/handoffs/0245-run-k-stop-everywhere/handoff-F.md`
**Handoff-T-red:** `docs/handoffs/0245-run-k-stop-everywhere/handoff-T-red.md`

## Test repaired in this phase
F flagged one test as wrong. I agree and fixed it (test only, no production code touched):
- `internal/translate/service_json_shape_test.go` `TestServiceHasNoTranslationDeadlineOrTimeoutCopy`: the expected `WithTimeout` count in `service.go` was 3 (region capture, OCR, history write). This run removes the first two (brief item 3, Amendment 1 item 3), so the right count is 1 (the 5 s history write, `service.go:1169`). I changed the expectation and the message, and added a comment naming #245/ADR-0001. The test still pins "no new fixed deadline sneaks into service.go". Staged by explicit path.

## GREEN confirmation
Command: `bash scripts/test-unit.sh` (the authoritative suite from `CLAUDE.md`), full run, exit 0.
- Swift bridge build: OK.
- `go test -vet=off ./internal/... ./pkg/... -count=1`: every package `ok` (`internal/engine`, `internal/translate` 20 s, `pkg/swiftbridge`, `internal/service`, and the rest). No FAIL line.
- `pnpm --dir frontend test`: `Test Files 91 passed (91)`, `Tests 999 passed (999)`.
- `server-mode.test.sh`, the release-script tests: all `ok`, final `PASSED`.
- Every Phase-4 test passes: the six in `stop_everywhere_test.go`, the five in `ocr_timeout_removed_test.go`, the three in `stop_seam_source_test.go`, `TestCorrectEntryPoints`, `sourceCorrectionFlow` (2), `mountedCorrectionStop` (2), `mountedScreenshotStop` (3), `noTimeLimit` additions.
- `go test -race` on the stop/cancel/deadline/correction tests in `internal/translate`: ok.

Mutation spot-checks (production edited temporarily, then restored byte for byte from a copy; `git status` shows only my test fix):
- OCR run with `context.Background()` instead of `ar.ctx`: `TestScreenshotOCRStopsWhenItsRequestIsCancelled` fails ("the OCR engine never saw its context end").
- Correction run with `context.Background()` instead of `run.ctx`: `TestCorrectionIsCancelledByItsRequestID` fails ("the corrector never saw its context end").
- Correction returning `unchanged` instead of `cancelled` after a stop: the same test fails (`Status = "unchanged", want "cancelled"`).
So the tests pin behaviour, not implementation.

## Tier 1 results
| Check | Result |
|---|---|
| `gofmt -l internal pkg` | clean, PASS |
| `go build ./internal/... ./pkg/...` | PASS |
| `GOOS=windows go build ./internal/... ./pkg/...` | PASS |
| `go vet` on the changed packages | only the existing "non-constant format string" notes (`fmt.Errorf(i18n.T(...))`, in lines F did not add, and why the suite runs `-vet=off`); nothing new |
| `go build -tags server .` and `go build .` (inside `server-mode.test.sh`) | PASS |
| `frontend` `node_modules/.bin/tsc --noEmit` | clean, PASS |
| `prettier --check` on the changed Svelte/TS files and the two new tests | clean, PASS |
| `scripts/changelog-check.sh` | ok |
| F's reported commands re-run (suite, builds, gofmt, release scripts) | same results as F, except that F's one failing test is now fixed. No discrepancy. |

Environment note: `pnpm run tsc` through the Homebrew node failed late in this phase with a `dyld` error (`libllhttp.9.4.dylib` missing after a Homebrew `llhttp` 9.5.0 update). That is the machine, not the change. The same suite had passed `pnpm --dir frontend test` earlier in the phase, and `tsc` from `frontend/node_modules/.bin` under the nvm node is clean.

## Tier 2 results
- **Coverage per criterion:** PASS, see the next section.
- **Test quality (`test-quality.md` section 7):** PASS. Each test names a behaviour and fails alone for the right reason (shown by RED and by the three mutations). Tiers: Go service-level for the ctx crossing, source-text checks only where the Swift framework or a process interior cannot be seen from a unit test (the same tier as `llm_timeout_removed_test.go` and #111's tests), render tests for the two windows. No duplicates found: `TestScreenshotFlowHasNoFixedDeadline`, `TestOcrHasNoFixedDeadline` and `TestCorrectionContextHasNoDeadline` cover three different call paths. The suite is proportionate to the change (about 25 new tests for a three-surface change); no deletion or merge needed.
- **Type safety:** PASS. `tsc` is clean. The hand-edited generated bindings match the Go changes (`request_id`, `CorrectionCancelled` added; `timeout_sec`, `WidgetOCRTimeout` removed). No `any` casts were added in changed non-test TS.
- **Error handling:** PASS. A picker Esc (both exit shapes), a stopped OCR, a stopped or replaced correction and a late answer for a stale id are all tested. The cause is decided from `context.Cause` before any failure branch, so a stop never becomes an error toast or an Error log line. A real OCR failure still reaches the window (`screenshot.ocrError`).
- **Data integrity:** PASS. A cancelled capture, OCR or correction writes no History row (asserted). The registry is empty afterwards (asserted). A stopped correction is not memoized (asserted). The race run is clean.
- **API contract:** PASS. `CancelTranslate(requestID, "")` stays the one cancel entry. `CorrectionRequest.request_id` and the `"cancelled"` status are the contract the tests set, and the window sends a fresh id per call. `OcrRequest.timeout_sec` is gone with no remaining reader (grep of non-test Go found none).
- **Security:** PASS. No new input surface. The user's text is still never logged (only its length).
- **Migration safety:** PASS. No schema change. A stored `timeout_sec` is left in the row and ignored (`TestParseOCRExtraIgnoresStoredTimeout`). The old Swift symbols stay, so an older dylib still loads; the nil-symbol fallback is source-tested.
- **Playwright:** the project has none in the unit suite. Not run, and no skipped surface to report. The two windows are covered by the vitest render harness (#217).

## Acceptance criteria status
| Criterion | Status | Backed by |
|---|---|---|
| 1 Capture and OCR can be cancelled: OCR ctx is the request's, the cancel reaches `Recognize`, toast and previous result kept, Esc and Stop | PASS | `TestScreenshotOCRStopsWhenItsRequestIsCancelled`, `TestARegionPickerEscIsACancelNotAFailure`, `mountedScreenshotStop` (3) |
| 2 Correction has a Stop (id, ctx, Cancel and Esc, source stays as typed, flow does not translate) | PASS | `TestCorrectionIsCancelledByItsRequestID`, `mountedCorrectionStop` (2), `sourceCorrectionFlow` (2) |
| 3 No fixed time limit (correction, screenshot flow, OCR engines, OCR setting, Swift waits) | PASS | `TestScreenshotFlowHasNoFixedDeadline`, `TestOcrHasNoFixedDeadline`, `TestCorrectionContextHasNoDeadline`, `ocr_timeout_removed_test.go` (5), `stop_seam_source_test.go` (3), `TestCorrectEntryPoints`, `TestServiceHasNoTranslationDeadlineOrTimeoutCopy`, `noTimeLimit.test.ts` |
| 4 History and activity log: no History row, `outcome=cancelled` at Info, no Error line | PASS | the same tests that assert it for each path |
| 5 Tests (Go cancel per path, no-deadline, frontend render tests) | PASS | as authored in Phase 4; all pass |
| 6 Changelog | PASS | `scripts/changelog-check.sh` ok; F's lines are in `[Unreleased]` (S checks the wording) |

## Blocking issues
None.

## Advisory notes
- **Coverage hole for U and the 0.7.1 hand checks (headless cannot reach):** the real Esc exit status of `screencapture -i` (both shapes are handled; the stand-in follows the existing code comment), that `VNRequest.cancel()` stops a real Vision recognition promptly, and that a cancelled Foundation Models task unwinds. A server build cannot capture the screen or run Vision.
- **Wireframe deviation F named (A4):** Esc in the translating phase is the existing Cancel all and shows no toast. The RED test pins Cancel all, not a toast, so it is consistent. U should note it.
- An older dylib (a stale dev build only) falls back to calls that cannot be cancelled; the window still ends its wait at once. Accepted in F's handoff.
- Evidence: the tests rely on no unchanged-code fact beyond those F listed in `evidence.md`, so I added nothing.
- UI surface: yes (`ScreenshotWindow.svelte`, `TranslateWindow.svelte`, `EnginesTab.svelte`). Ready for U.
