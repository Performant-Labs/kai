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

## PR keywords

`Closes #232`, `Closes #129`, `Closes #245`, `Refs #243`, `Refs #163`.

## Stories
- [ ] #232 Stop for screenshot capture, OCR and grammar correction, and remove the fixed 30 s backend timeouts (#129 follow-up)
- [ ] #129 The user cannot stop a running translation: this run finishes it

Each story's own issue is the authority; its criteria are copied above.
