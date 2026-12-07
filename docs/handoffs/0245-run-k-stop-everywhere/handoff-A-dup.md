# Handoff-A-dup: Phase 7 - Run K: Stop everywhere (#232, #129)  (anti-duplication gate)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Diff base:** b0f468560c8cca5b8bd537ab60c1724f7f73b524 (A's Phase 3 PASS)   **Diff head:** 30f3255 (round 2; round 1 head was 6c1c258a2d2226a3de88c8bef0903f389fe2341b)
**Reuse map:** none (no survey.md); the "Reuse path" section of `handoff-A.md` (round 2) is the map this gate checks against.
**Verdict:** PASS

## Summary
F extended the analogous objects the Reuse path named and built no parallel path. Cancel goes through the one `CancelTranslate(requestID, "")` entry and the one `requestRegistry`; the Swift side reuses `TranslateJob`/`TranslateRegistry` as new instances; the Go side reuses `runCancellable`/`appleCancelOutcome`/`nextAppleToken`; the correction copies the `RetranslateWithContext`/`BackTranslate` shape; the windows reuse `isStopShortcut`, the ghost Cancel markup, the toast and the id-guard pattern. The new objects (`ErrCaptureCancelled`, `sessionCorrect`, `OCRRequestHolder`, `CorrectionCancelled`) were each named or justified by the brief or by the Reuse path. Warns 1, 2, 3, 6 and 8 of the Phase 3 review were taken in.

## Checks against the Reuse path
- **One cancel entry, no second registry:** no new binding in `translate_wrapper.go` (comments only); `CorrectSource` uses `s.requests.open(sessionCorrect, ...)`/`start`/`defer finish`; OCR runs under `ar.ctx` of the screenshot run's existing request. PASS.
- **Screenshot OCR:** `ar.ctx` -> `TriggerOcr` -> `ocrWithEngine` -> `Recognize`; cause decided before the failure branch; `logEngineEnded(ocrName, ar, cause)`; returns `(nil, nil)`. `ScreenshotOCR`/`Ocr` get `context.Background()` and no registry entry. The old goroutine-and-select in `ocrWithEngine` is removed, not kept beside the new path. PASS.
- **Capture:** sentinel `ErrCaptureCancelled` beside `ErrEmptyImage`; `logEngineResult` with `newRequestID()`; `(nil, nil)` so no hotkey/recapture caller logs an Error. Supersede rule unchanged. PASS.
- **Correction:** default id, `sessionCorrect`, one run, `defer finish`, cause first, `logEngineEnded`, status `cancelled`; `correctTimeout`/`correctTimeoutOrDefault`/`defaultCorrectTimeout` removed; the "must not collide" comments updated in `requests.go`, `context_translate.go`, `back_translate.go`. PASS.
- **Go-side Swift stop:** `bridgeCorrect` and `VisionOCR.callBridge` use `runCancellable`; the hand-rolled goroutine-and-select in `bridgeCorrect` is replaced, not duplicated. Old-dylib fallbacks via nil-symbol checks (separate symbols, #10's rule), with a named `olderBridgeOCRWaitSec`. PASS.
- **Swift-side stop:** `ocrRegistry = TranslateRegistry()` and `correctRegistry = TranslateRegistry()` reuse #111's class with `job.attach`/`begin`/`end`/`cancel`; no hand-copied job or registry class (the only `TranslateJob`/`TranslateRegistry` definitions remain in `apple_translate.swift`, which is untouched). `kai_ocr_cancel`/`kai_correct_cancel` follow `kai_translate_cancel`. `OCRRequestHolder` is a new small object, not a job/registry duplicate: it guards the in-flight `VNRequest` for `cancel()`, as the Reuse path asked. PASS.
- **OCR timeout removal:** follows #109's `llmExtra`/`EnginesTab` precedent (schema widget, `parseOCRExtra`, seed, `EnginesTab.svelte`, i18n keys). No second timeout path left on `OcrRequest`. PASS.
- **Frontend:** the correction's stop goes through the existing `stopRequest`/Esc guard (`awaiting || correcting`) and `CancelTranslate`; `stopCorrection()` is a small helper called from `stopRequest`, not a second Stop path. The stop-the-flow rule has one owner, `sourceSwitchFlow.ts` (`arrive()`), with the window's stale-id guard turning a late answer into the cancelled one (warn 8). `ScreenshotWindow.svelte` Esc reuses `isStopShortcut` and `cancelAll()`; `stopOcr()` follows the `abandonedRequestId` pattern. PASS.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `frontend/bindings/cnb.cool/dtapp/kai/internal/{model,engine}/models.ts` | Generated Wails bindings were edited by hand (F's handoff says so). Not duplication; they may differ in formatting from a real `wails3 generate bindings` run. | Regenerate the bindings in the next run that has the generator, and confirm no diff. Not blocking. |
| 2 | warn | `pkg/swiftbridge/internal/swift/apple_ocr.swift` (about 410 lines changed) | Large rewrite of the OCR file: the normalization and recognition were lifted into top-level `ocrNormalizedVariant`/`ocrRecognize`. The brief put the file in scope and the lift is a move, so it is no parallel path, but the review surface is large. | None; U/S and the 0.7.1 hand checks cover Vision behaviour (real `VNRequest.cancel()` is unreachable headlessly, as F and T state). |

No duplication; extension is clean. No unplanned drive-by edit of shared or other-agent-owned code: every changed file is in the brief's Files or in Amendment 1's added list (the i18n locale and `bridge_log.swift`/`bridge_errors.swift` additions were A's Phase 3 warn 5, which F followed).

## Notes for F
None (PASS).

## Round 2 (after U's REWORK, finding 1: wireframe A4 toast)

**Delta reviewed:** `6c1c258..30f3255`. Production change is one file: `frontend/src/components/ScreenshotWindow.svelte` (`cancelAll()` now returns early with no live run, else calls `CancelTranslate(requestId, '')` and `showToast(t('translate.cancelled'))`). Test change: `mountedScreenshotStop.test.ts` (Esc and the Cancel all button both assert one cancel call and the toast). Everything else in the delta is handoff/decision files.

**Verdict:** PASS

- No parallel path: the toast reuses the file's existing `showToast` and the existing `translate.cancelled` key (same key `stopOcr()` and the translate window use). No new control, key, binding or registry; Esc already routed to `cancelAll()` via `isStopShortcut`, so the one function covers the button and Esc.
- No drift: the round-1 architecture (one `CancelTranslate` entry, one `requestRegistry`) is unchanged; no Go, Swift, binding or shared-file edit in this delta.
- Per-engine `cancelEngine` is untouched, as the brief and A4 cover only the whole run.
- Warns 1 and 2 from round 1 still stand (hand-edited generated bindings; large `apple_ocr.swift` move); neither is blocking.

No duplication; extension is clean.

## Notes for F
None (PASS).
