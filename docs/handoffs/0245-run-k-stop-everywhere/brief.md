# [Run K: Stop everywhere (#232, #129)](https://github.com/Performant-Labs/kai/issues/245)

Run K of epic #243 (wave 1). One pipeline run, one PR. Runs M (#249) and J (#250) are merged, so the server-mode walkthrough (`docs/ui-walkthrough.md`) is available.

**Area:** `internal/translate` (`service.go`, `correct.go`), `internal/engine/ocr_tesseract.go` where the OCR context is used, the Wails bindings for the new or changed calls, `frontend/src/components/ScreenshotWindow.svelte`, the grammar-correction control in `TranslateWindow.svelte`, their tests, and `CHANGELOG.md` `[Unreleased]`.

**Needs from the owner:** none. ADR-0001 (#163, decided and closed): a request has no fixed time limit of its own; the user sees progress and stops it instead.

## What exists today

- Text translation already stops: `CancelTranslate(requestID, engineName string) bool` (`internal/translate/service.go` about 711). The window calls it at `TranslateWindow.svelte` about 1587 and 1616, and `ScreenshotWindow.svelte` about 194-204 for the translate step after OCR. A cancel shows a "cancelled" toast and keeps the previous result (run A).
- **Screenshot capture and OCR cannot be stopped.**
  - `ScreenshotOCR(engineName)` (about 757) captures with `engine.CaptureScreenshot()` and then calls `TriggerOcr`.
  - `ScreenshotTranslate(session string)` (about 781) wraps its work in `context.WithTimeout(context.Background(), 30*time.Second)` (about 782).
  - `ScreenshotRetranslate` (about 953).
  - `ocrWithEngine` (about 1107) builds `context.WithTimeout(context.Background(), swiftTimeout+10 s)`, where `swiftTimeout` is `req.TimeoutSec` or a built-in 60 when unset (about 1108-1113). Nothing outside can cancel that context.
- **Grammar correction cannot be stopped.** `CorrectSource(req model.CorrectionRequest) model.Correction` (`internal/translate/correct.go` about 112) runs under `context.WithTimeout(context.Background(), s.correctTimeoutOrDefault())` (about 141), with `defaultCorrectTimeout = 30 * time.Second` (about 47). The window calls it through the `correct:` hook at `TranslateWindow.svelte` about 1292, and shows `correcting` while it runs.

## Done when

1. **Screenshot capture and OCR can be cancelled while they wait.**
   - Each capture or OCR request has a request id that the window knows before the work starts, the same way text translation does. Reuse the `CancelTranslate` registry if it fits; otherwise add one cancel entry point and say why in the handoff.
   - Cancel ends the work: the request's context is cancelled, so `Recognize` (Vision through the Swift bridge, and Tesseract's `exec.CommandContext`) stops. Ignoring a late result is not enough.
   - The window shows the same "cancelled" toast and keeps the previous result, as run A did for text. Esc and the Stop control both cancel.
2. **Grammar correction has a Stop.**
   - `CorrectSource` takes a request id (or returns one before it blocks), and its context can be cancelled by it.
   - While `correcting` is true, the translate window shows Stop for the correction, and Stop and Esc cancel it the same way as a translation.
   - A cancelled correction leaves the source text as the user typed it, and the flow does not go on to translate the half-corrected text.
3. **No fixed time limit on these paths (ADR-0001).**
   - Remove `defaultCorrectTimeout` and the `context.WithTimeout` at `correct.go` about 141; the request's own cancellable context replaces it.
   - Remove the 30 s timeout at `service.go` about 782.
   - In `ocrWithEngine`, drop the built-in 60 s default: with `TimeoutSec` unset, there is no Go-side deadline. A `TimeoutSec` the user set for the OCR engine in Settings > Engines stays: it is the user's own choice, not a fixed limit. Keep the existing ordering rule in the comment (Go waits a little longer than Swift's own Vision timeout) only for that user-set case.
   - Out of scope, keep as they are: the 3 s `tesseract --version` probe (`ocr_tesseract.go` about 88), the 5 s store lookups (for example `service.go` about 1167), network dial timeouts, and history-wrapper timeouts. They are infrastructure, not a user request.
   - Search the rest of `internal/translate` and `internal/engine` for any other fixed timeout on a user request path. Fix any found in the same way, and list each one in the handoff.
4. **History and the activity log.**
   - A cancelled capture, OCR or correction writes no History row.
   - The activity log line for it says `cancelled`, at the same level a cancelled text translation uses (`internal/translate/activity_log.go`).
5. **Tests.**
   - Go: for each new cancel path (capture, OCR, correction), a test that starts the work on a stub engine that blocks until its context ends, cancels by request id, and asserts the stub saw `ctx.Done()`, that no History row was written, and that the log line says `cancelled`.
   - Go: a test that proves the 30 s timers are gone, for example that the context handed to a stub OCR engine and to the correction engine has no deadline when `TimeoutSec` is unset (`ctx.Deadline()` returns false). Do not write a test that waits 30 real seconds.
   - Frontend: render tests on the harness from #217 (`frontend/vitest.config.ts`) for the screenshot window's Stop and Esc during OCR, and for the grammar Stop and Esc while `correcting`. Each asserts the cancel call with the right request id, the toast, and that the previous result stays. Extend `frontend/src/components/noTimeLimit.test.ts` if it covers these paths.
   - Keep every existing test green.
6. **Changelog.** `CHANGELOG.md` `[Unreleased]` gets Features lines for #232 (Stop for screenshot capture, OCR and grammar correction) and #129 (every running request can now be stopped), and a Changed line that the fixed 30 s limits are gone.

## UI check

uiSurface is true. U follows `docs/ui-walkthrough.md`: a temp `HOME`, `go build -tags server .`, headless Chromium only.
- A server build cannot capture the screen or run Vision. Walk as far as the server build goes: the grammar Stop on `/translate.html` (with correction on), and the screenshot window's Stop and Esc on whatever page serves it, with any injected or stubbed result marked "stubbed result".
- Say plainly in the U handoff which steps a server build could not reach. Those become hand checks for the 0.7.1 smoke matrix.

## Files

**In:** the files under **Area**, their tests, `CHANGELOG.md` `[Unreleased]`, the generated Wails bindings for changed Go signatures, and this run's handoff directory.

**Out:**
- `frontend/package.json` and any lockfile. A change there stops the runner with `deps-install-failed`: the Aftersight runner installs with npm only, and Kai uses pnpm.
- `HistoryList.svelte` and `resultPane.ts` (run J just changed them) beyond what a signature change strictly needs.
- Settings UI for timeouts: the OCR `TimeoutSec` field stays as it is.

## Amendment 1 (after A's BLOCK, `handoff-A.md`)

This amendment wins over anything above it that disagrees. It takes every BLOCK finding and the warns into the brief.

**Decisions:**
- **Vision cancel: option (a).** Vision OCR gets #111's Swift cancel seam: a token-taking `kai_ocr` form and a cancel entry, the Go side run through `engine.runCancellable` with `BridgeErrCancelled`, as a separate symbol so an older dylib falls back to today's `KaiOCR`. Do not hand-roll a goroutine-and-select in the engine.
- **The stored and seeded OCR `timeout_sec:60` is not a user choice.** Follow ADR-0001 and #109's precedent (`internal/engine/llm_timeout_removed_test.go`):
  - the OCR timeout setting goes from both OCR engines' schemas (the `ocr_timeout` widget) and from `EnginesTab.svelte`;
  - `parseOCRExtra` no longer fills `DefaultOCRTimeoutSec`; that constant goes;
  - a `timeout_sec` an older version stored is left in the row and ignored, not migrated;
  - the seeded vision Extra no longer writes `timeout_sec`.
  This replaces the earlier bullet that kept a user-set `TimeoutSec`.
- **Correction's Swift wait goes too.** `CORRECT_WAIT_SECONDS = 45` (`apple_correct.swift`) is removed, and the Apple corrector gets the same token-plus-cancel entry as translation and OCR, so a Stop ends the Swift task.
- **One cancel entry point: reuse `CancelTranslate(requestID, "")`.** No new cancel binding and no second registry. Update the doc comments that say "translation request" (`service.go` about 706, `internal/service/translate_wrapper.go` about 127) to name every registry request.

**Replacements for Done-when items:**
1. **Capture and OCR** (replaces the first bullet of item 1):
   - OCR runs under the screenshot request's own context. `ScreenshotTranslate` already opens its request before OCR, and the window adopts the id from the image push and cancels it from `cancelAll`/`abandonRun`. Pass `ar.ctx` through `TriggerOcr` -> `ocrWithEngine` -> `Recognize` instead of `context.Background()`.
   - Capture has no window. Its stop is the native picker's Esc. The 30 s `WithTimeout` at `service.go` about 782 becomes a context with no deadline. The request still opens only after the region is chosen, so the supersede rule in `requests.go` is unchanged.
   - A picker Esc is classified as cancelled through an engine sentinel next to `ErrEmptyImage` in `CaptureRegion`. It is logged `outcome=cancelled` through `activity_log.go`, not as `log.screenshot_capture_region_failed` at Error.
   - `ScreenshotOCR(engineName)` and the `Ocr` binding have no window that can hold an id. They get only the no-fixed-deadline change, with no registry entry and no cancel-by-id test.
   - A cancel is decided from `context.Cause` before any failure branch, as `RetranslateWithContext` does. A cancelled OCR pushes nothing and returns no error; the window has already shown the toast and restored its result.
2. **Correction contract** (replaces "`CorrectSource` takes a request id (or returns one before it blocks)"):
   - `CorrectionRequest` (`internal/model/model.go`) gains `RequestID`, and a new status `CorrectionCancelled = "cancelled"` means "do not translate". Update the model comment that says every other value means translate the text as it came.
   - Copy `RetranslateWithContext` and `BackTranslate`: a default id from `newRequestID()`, its own session constant (`sessionCorrect`, with the "must not collide" comments updated), one run with `defer requests.finish`, the cause decided before the error branch, `logEngineEnded`, and status `cancelled`.
   - The window holds a `correctRequestId` from `newRequestID()`, as it holds `backRequestId`. `stopRequest` and the Esc guard widen from `awaiting` to `awaiting || correcting`.
   - The stop-the-flow rule lives in `frontend/src/components/sourceSwitchFlow.ts`, the one owner of correct -> switch -> translate, not in a flag in `TranslateWindow.svelte`.
3. **Fixed limits** (replaces the `ocrWithEngine` bullet and widens the search):
   - Remove the deadline at the engine layer where it is resolved: `parseOCRExtra`/`DefaultOCRTimeoutSec` (`internal/engine/engine.go`), both engines' `ocrOptions`, Tesseract's own `timeoutSec+10` deadline (`ocr_tesseract.go` about 156-162), and the timeout sent to Swift's OCR semaphore wait (`apple_ocr.swift` about 259).
   - Search `internal/translate`, `internal/engine` and `pkg/swiftbridge` for any other fixed limit on a user request path. List each one in the handoff.
4. **Activity log:** use `logEngineEnded(name, ar, cause)` for OCR (the run name is the OCR engine) and for correction. For a capture cancel, which has no `ar`, use `logEngineResult` with an id from `newRequestID()`. Add no new `slog` line. A cancelled OCR or correction has no `logRequest` line, consistent with context and back translation.
5. **Tests:**
   - Put the no-deadline tests at the engine seam: Tesseract's ctx has no deadline when Extra has no timeout, Vision sends the bridge no fixed wait, and a stored `timeout_sec` is ignored (as in #109's test).
   - Add bridge source tests for the new Swift symbols and the nil-symbol fallback, following #111's.
   - `correct_test.go` about 359 pins the 30 s path that this run removes. It is replaced by the cancel and no-deadline tests, and the test-only `Service.correctTimeout` field goes with `correctTimeoutOrDefault`.
6. **Changelog:** the Changed line says that every fixed limit on screenshot, OCR and correction requests is gone, including the OCR timeout setting.

**Files:** these are added to **In**:
- `internal/model/model.go`;
- `internal/engine/engine.go`, `internal/engine/ocr_vision_darwin.go`, `internal/engine/apple_cancel.go` (if extended), and the Apple corrector's engine file;
- `pkg/swiftbridge/load.go`, `pkg/swiftbridge/load_other.go`, `pkg/swiftbridge/bridge_errors.go`, `pkg/swiftbridge/internal/swift/apple_ocr.swift`, `pkg/swiftbridge/internal/swift/apple_correct.swift`, and the bridge source tests;
- `internal/service/translate_wrapper.go`;
- `frontend/src/components/sourceSwitchFlow.ts`, and `frontend/src/utils/sourceCorrection.ts` if touched;
- `frontend/src/components/settings/EnginesTab.svelte` (only to remove the OCR timeout field);
- `main.go` only if a hotkey call site's signature changes;
- all of these with their tests.

The **Out** line "Settings UI for timeouts: the OCR `TimeoutSec` field stays as it is" is struck.

**Housekeeping:** `ireframe.html` in this directory was a truncated stray copy of `wireframe.html`. It is removed in this amendment.

## PR keywords

`Closes #232`, `Closes #129`, `Closes #245`, `Refs #243`, `Refs #163`.

## Stories
- [ ] #232 Stop for screenshot capture, OCR and grammar correction, and remove the fixed 30 s backend timeouts (#129 follow-up)
- [ ] #129 The user cannot stop a running translation: this run finishes it

Each story's own issue is the authority; its criteria are copied above.
