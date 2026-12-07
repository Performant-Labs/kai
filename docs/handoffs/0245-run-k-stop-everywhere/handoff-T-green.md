# Handoff-T-green: Phase 7 (rework round 2) - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243)
**Handoff-F reviewed:** `docs/handoffs/0245-run-k-stop-everywhere/handoff-F.md` (round 2: `cancelAll()` now shows the `translate.cancelled` toast, U finding 1 / wireframe A4)
**Handoff-T-red:** `docs/handoffs/0245-run-k-stop-everywhere/handoff-T-red.md`

## This round
F's round-2 change is one production edit in `frontend/src/components/ScreenshotWindow.svelte`: `cancelAll()` (the "Cancel all" button and Esc while engines are pending) now shows the existing `translate.cancelled` toast. F noted that no authored test asserted the toast on that path. I added that coverage (test only, no production code touched):
- `frontend/src/components/mountedScreenshotStop.test.ts`, describe "Esc while the screenshot window translates (wireframe A4)":
  - "is Cancel all for the run, and the Cancelled toast shows": no toast before the Stop; Esc sends exactly one `CancelTranslate(<run id>, '')`; the toast shows and goes away after its 1.5 s.
  - "the Cancel all button cancels the same run and shows the same toast": same assertions through the button, so the button and Esc stay identical.
  - Header comment updated. Staged by explicit path.
- The Phase-4 and Phase-7 round-1 repairs (the `WithTimeout` count in `service_json_shape_test.go`, now 1) are unchanged and still in the tree.

## GREEN confirmation
Command (under the run's build env and process guard): `bash scripts/test-unit.sh`, exit 0.
- Swift bridge build OK; `go test -vet=off ./internal/... ./pkg/... -count=1`: 632 `ok` lines, no FAIL.
- `pnpm --dir frontend test`: `Test Files 91 passed (91)`, `Tests 1000 passed (1000)` (999 + the one new test; the A4 describe went from one test to two).
- Release-script tests: `PASSED`.
- Every Phase-4 test still passes (Go `stop_everywhere_test.go`, `ocr_timeout_removed_test.go`, `stop_seam_source_test.go`, `TestCorrectEntryPoints`; frontend `mountedScreenshotStop`, `mountedCorrectionStop`, `sourceCorrectionFlow`, `noTimeLimit`).

Mutation spot-check for this round: I removed the `showToast(...)` line from `cancelAll()` and ran `mountedScreenshotStop.test.ts`: both new A4 tests failed with `no "Cancelled" toast: expected 0 to be greater than 0`, the other two stayed green. Production restored from a copy; `git status` then showed only my test file. (The round-1 mutations on OCR ctx, correction ctx and correction status still apply; production there is unchanged this round.)

## Tier 1 results
| Check | Result |
|---|---|
| `bash scripts/test-unit.sh` | exit 0, PASS |
| F's round-2 commands re-run (suite, prettier on `ScreenshotWindow.svelte`) | same as F; no discrepancy (F: 999 tests, now 1000 with my addition) |
| `prettier --check` on `ScreenshotWindow.svelte` and `mountedScreenshotStop.test.ts` | clean, PASS |
| `frontend/node_modules/.bin/tsc --noEmit` | clean, PASS |
| `gofmt -l internal pkg` | clean, PASS |
| `scripts/changelog-check.sh` | ok |
| `svelte-check` | does not start (TypeScript 7 check; toolchain, as F reported, not this change) |

## Tier 2 results
- **Coverage per criterion:** PASS (below). Wireframe A4 (toast on Esc and Cancel all) is now pinned by a test.
- **Test quality (`test-quality.md` section 7):** PASS. The two new tests each name one behaviour (Esc path, button path), fail alone for the right reason (shown by the mutation), sit at the cheapest sufficient tier (the #217 render harness; the toast is client behaviour), and assert behaviour (cancel call plus visible toast), not implementation. They share a `translating()` helper and do not duplicate the per-engine Cancel or the OCR Stop tests. Proportionate: one test became two.
- **Type safety, error handling, data integrity, API contract, security, migration safety:** unchanged from round 1 and untouched by this round's one-line UI change. PASS. The Go side and bindings were not edited this round.
- **Playwright:** none in the unit suite; nothing skipped.

## Acceptance criteria status
| Criterion | Status | Backed by |
|---|---|---|
| 1 Capture and OCR can be cancelled (ctx, toast, previous result, Esc and Stop) | PASS | `TestScreenshotOCRStopsWhenItsRequestIsCancelled`, `TestARegionPickerEscIsACancelNotAFailure`, `mountedScreenshotStop` (4, incl. A4 toast) |
| 2 Correction has a Stop | PASS | `TestCorrectionIsCancelledByItsRequestID`, `mountedCorrectionStop` (2), `sourceCorrectionFlow` (2) |
| 3 No fixed time limit | PASS | `TestScreenshotFlowHasNoFixedDeadline`, `TestOcrHasNoFixedDeadline`, `TestCorrectionContextHasNoDeadline`, `ocr_timeout_removed_test.go` (5), `stop_seam_source_test.go` (3), `TestCorrectEntryPoints`, `TestServiceHasNoTranslationDeadlineOrTimeoutCopy`, `noTimeLimit.test.ts` |
| 4 History and activity log | PASS | the Go tests above |
| 5 Tests | PASS | all pass |
| 6 Changelog | PASS | `changelog-check.sh` ok |
| U finding 1 (A4 toast on Esc in the translating phase) | PASS | the two new A4 tests |

## Blocking issues
None.

## Advisory notes
- Hand checks a headless run cannot reach (for U and the 0.7.1 smoke matrix): the real `screencapture -i` Esc exit shape, `VNRequest.cancel()` stopping a real Vision run, and a cancelled Foundation Models task unwinding.
- The "Cancel all" button now shows a toast it did not show before; this is a visible change to an existing control, accepted by F's decision and required by A4. S should confirm the wording in review.
- The per-engine "Cancel" still shows no toast (A4 covers only the whole run); not tested either way.
- UI surface: yes. Ready for U to re-walk A4.
