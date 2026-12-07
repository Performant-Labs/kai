# Handoff-F: Phase 6 - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243; ADR-0001 #163)

## Rework round 2 (U finding 1, wireframe A4)
U's only finding: in the screenshot window, Esc while engines are pending cancelled the run like "Cancel all" but showed no "Cancelled" toast, and wireframe A4 says the toast shows. I took U's preferred fix. `cancelAll()` in `frontend/src/components/ScreenshotWindow.svelte` now shows the existing `translate.cancelled` toast after its `CancelTranslate(requestId, '')` call. It still does nothing when no run is live. The Esc path calls `cancelAll()`, so the fix covers both the "Cancel all" button and Esc, and they stay identical. There is no new key, control or binding. The per-engine "Cancel" (`cancelEngine`) is unchanged and shows no toast, because A4 and the brief cover only the whole run.

## What was done

Go engine layer (`internal/engine`):
- `engine.go`: the OCR timeout is gone, following #109. `WidgetOCRTimeout` is removed, and so is the `ocr_timeout` field from both the vision and tesseract schemas. `ocrExtra.TimeoutSec` and `DefaultOCRTimeoutSec` are removed, and `parseOCRExtra` no longer fills a timeout. A stored `timeout_sec` is skipped by decoding: it is not read and not migrated. The vision seed is now `{"correct_text":true}`.
- `ocr_tesseract.go`: `ocrOptions` returns langs only. `Recognize` adds no deadline. It still runs under `exec.CommandContext(ctx`, and it returns `context.Cause(ctx)` when a stopped ctx killed the process. New sentinel `ErrCaptureCancelled`, beside `ErrEmptyImage`: `CaptureRegion` returns it when the picker exits non-zero with a live ctx, or when it writes an empty file.
- `ocr_vision_darwin.go`: `Recognize` goes through #111's seam. The new `callBridge` uses `nextAppleToken()`, `runCancellable(...)` and `swiftbridge.KaiOCRToken` / `KaiOCRCancel`. A `cancelled` payload is decided by `appleCancelOutcome`. An older dylib without the token entry gets `swiftbridge.KaiOCR(...)`, passed `olderBridgeOCRWaitSec = math.MaxInt32` (A's warn 3a). No timeout is read.
- `correct_apple_darwin.go`: `bridgeCorrect` uses the token entry through `runCancellable`, and the goroutine-and-select is gone. An older dylib falls back to `swiftbridge.KaiCorrect(...)`.
- `correct.go`: new `parseCorrectionUnder(ctx, raw)`, which routes a `cancelled` payload through `appleCancelOutcome`. `parseCorrection(raw)` keeps its signature and delegates to it. `appleCorrector.Correct` calls it.

Swift bridge (`pkg/swiftbridge`):
- `internal/swift/apple_ocr.swift`: new `kai_ocr_token(base64, token Int64, out, out_cap, correct, retry)` and `kai_ocr_cancel(token)`. `kai_ocr` stays: it ignores its `timeout_sec` and runs with token 0. The work runs in a `Task.detached` handed to a `TranslateJob` from its own `ocrRegistry = TranslateRegistry()`, through `withTaskCancellationHandler`. On cancel, `OCRRequestHolder.cancel()` calls `VNRequest.cancel()`, so Vision itself stops. The retry loop stops between attempts. The timed `sema.wait` is gone. Normalization moved unchanged into the top-level `ocrNormalizedVariant`, and the recognition into `ocrRecognize`.
- `internal/swift/apple_correct.swift`: new `kai_correct_token(instructions, text, token Int64, out, out_cap)` and `kai_correct_cancel(token)`, with `kai_correct` kept on token 0. Its own `correctRegistry`. `CORRECT_WAIT_SECONDS`, `CorrectionBox` and the timed wait are gone. A cancelled Task answers `cancelled`.
- `internal/swift/bridge_log.swift`: new keys `ocr.cancel` and `correct.cancel` in both tables. `ocr.entry` now logs the token instead of a timeout, `ocr.config` logs the retry count, and `ocr.timeout` is removed.
- `internal/swift/bridge_errors.swift` and `bridge_errors.go`: comments only. The timeout codes stay as the answers of an older dylib.
- `load.go` and `load_other.go`: `KaiOCRToken`, `KaiOCRCancel`, `KaiCorrectToken` and `KaiCorrectCancel`, registered as `kai_ocr_token`, `kai_ocr_cancel`, `kai_correct_token` and `kai_correct_cancel`.

Model and service:
- `internal/model/model.go`: `OcrRequest.TimeoutSec` is removed (A's warn 4). `CorrectionRequest.RequestID` is added (`json:"request_id"`), and so is `CorrectionCancelled = "cancelled"`. The status comment now says that cancelled means "do not translate".
- `internal/translate/service.go`:
  - `ScreenshotTranslate`: the 30 s `WithTimeout` is gone. A picker Esc (`engine.ErrCaptureCancelled`) logs `logEngineResult("capture", newRequestID(), false, cancelled)` and returns `(nil, nil)`.
  - OCR now runs under `ar.ctx`. The cause is decided before the failure branch: if the user cancelled or a newer run superseded this one, it calls `logEngineEnded(ocrName, ar, cause)` and returns `(nil, nil)`.
  - `TriggerOcr(ctx, ...)`, an internal method and not a binding, now takes the ctx. `ocrWithEngine(ctx, ...)` calls `Recognize` directly, with no goroutine-and-select and no deadline. `Ocr` and `ScreenshotOCR` pass `context.Background()`.
  - The `correctTimeout` field is removed. The `CancelTranslate` doc names every kind of registry request.
  - `showScreenshotWindow` now runs only when an app is wired (see Design decisions).
- `internal/translate/correct.go`: `CorrectSource` defaults `RequestID` to `newRequestID()`. It opens a request in the new `sessionCorrect` session with one run named after the corrector, and `defer requests.finish`. The cause is decided first: `logEngineEnded`, then `CorrectionCancelled`. `defaultCorrectTimeout`, the `WithTimeout` and `correctTimeoutOrDefault` are removed.
- `requests.go`, `context_translate.go`, `back_translate.go`: the "must not collide" comments now name `sessionCorrect`, and the registry comment names the single-call requests.
- `internal/service/translate_wrapper.go`: doc comments for `CancelTranslate` and `CorrectSource`.
- `internal/i18n/locales/{en-US,zh-CN}.json` and `split/*/{errors,logs}.json`: removed `err.ocr_timeout` and `log.screenshot_ocr_timeout`, which can no longer be reached. `err.apple_ocr_timeout` is kept, because an older dylib can still answer that code.

Frontend:
- `frontend/src/components/ScreenshotWindow.svelte`:
  - While OCR runs (`ocrRunning`), a "✕ Cancel" shows under "Recognizing text…". `stopOcr()` calls `CancelTranslate(requestId, '')`, marks the run abandoned, and restores `previousResult`, the snapshot taken when the run's first push arrived. With no snapshot, it shows the cancelled pane (`screenshot.cancelled` and `screenshot.retryHint`, not styled as an error). The `translate.cancelled` toast shows either way.
  - Esc: stops OCR while OCR runs; while engines are pending it acts as Cancel all; otherwise it does nothing.
  - Round 2: `cancelAll()` (the "Cancel all" button and Esc while engines are pending) shows the `translate.cancelled` toast, per wireframe A4.
- `frontend/src/components/TranslateWindow.svelte`:
  - The `correct:` hook names each call with `newRequestID()` (`correctRequestId`). An answer for a stale id becomes the cancelled answer (A's warn 8).
  - `stopRequest` and the Esc guard widen to `awaiting || correcting`, and the new `stopCorrection()` cancels by id. The Cancel button shows `{#if awaiting || correcting}`, with the new status line `translate.correcting` (`data-testid="correcting-status"`).
  - `onCorrecting(false)` is ignored while a newer correction runs.
- `frontend/src/components/sourceSwitchFlow.ts`: the stop rule. A `cancelled` answer makes `workingText` return `STOPPED`, and the internal `arrive()` then ends the arrival: no plan, no translate, nothing applied, not memoized, and the skip reason is `correction_cancelled`. `autoSwitch`, `translateWithSwitch` and `translateIfSwitched` go through `arrive()`. New export `CORRECTION_CANCELLED`.
- `frontend/src/components/settings/EnginesTab.svelte`: the OCR timeout field and the `ocrTimeoutSec` state are removed, and `timeout_sec` is no longer written. A stored one is left in the row.
- `frontend/src/i18n/en-US.ts`, `zh-CN.ts`, `keys.ts`: added `translate.correcting` ("Correcting grammar and wording…" / "正在纠正语法和用词…"). Removed `settings.engineOcrTimeout` and `settings.engineOcrTimeoutDesc`.
- `frontend/bindings/.../internal/model/models.ts` and `.../internal/engine/models.ts`: the generated bindings, edited by hand to match the Go changes. This adds `request_id` and `CorrectionCancelled`, and removes `timeout_sec` and `WidgetOCRTimeout`.

Docs:
- `CHANGELOG.md` `[Unreleased]`: two Added lines (#232, #129) and a Changed line saying every fixed limit is gone, including the OCR timeout setting.

## Design decisions
- **Scope cap not invoked.** The run touches about 35 files across Go, Swift and Svelte. That is over the cap, but this is one brief-defined run ("One pipeline run, one PR"), its plan passed A at Phase 3, and T's RED suite covers all three surfaces. A split now would leave RED tests red in every sub-phase. I implemented it in one pass, with no polish beyond the brief.
- **Picker Esc covers both exit shapes.** The Esc exit status of `screencapture -i` is unverified headlessly (A's and T's hedge). `CaptureRegion` therefore treats both a non-zero exit (with a live ctx) and an empty output file as `ErrCaptureCancelled`. The empty-file case used to return `ErrEmptyImage`, which then logged at Error. With nothing chosen, a cancel is the honest reading.
- **No goroutine-and-select in `ocrWithEngine`.** Every OCR engine now honours ctx itself, so the service calls `Recognize` directly. An older-dylib Vision call cannot be cancelled and finishes by itself, and the same holds for the older `KaiCorrect` within its own 45 s. Both happen only in a stale dev build, because the dylib is embedded and rebuilt by `test-unit.sh`.
- **Swift reuse.** Each new entry point creates its own `TranslateRegistry()` and `TranslateJob`, per A's warn 1, with no hand copies and no edit to `apple_translate.swift`. The job's cancel detail text reads "cancelled by kai_translate_cancel". It is technical detail only and is never shown. `noteTaskEnded` is not called, so no `translate.drain` line is logged for OCR or correction.
- **Correction run name.** The run is named `s.corrector.Name()` (`apple-foundation-models`), so the cancelled line reads `engine=apple-foundation-models`. Capture uses `engine=capture`.
- **`showScreenshotWindow` only with an app.** The service built without an app (the tests, or before `SetApp`) used to log the Error `log.screenshot_window_nil` on every image push. `TestScreenshotOCRStopsWhenItsRequestIsCancelled` asserts that no Error line is logged. It now skips the summon when `s.app == nil`, as `emit` already does. An app without the window still logs through `screenshotWindow()`.
- **Changelog heading.** I used `### Added`, which is 0.7.0's heading, for the brief's "Features lines".

## Reuse / extend-vs-new
- One cancel entry point: `CancelTranslate(requestID, "")`. There is no new binding and no second registry. OCR uses the screenshot run's own `activeRequest`. The correction copies `RetranslateWithContext` and `BackTranslate`: a default id, its own session, one run, the cause first, then `logEngineEnded`.
- Go-side Swift stop: `runCancellable`, `appleCancelOutcome` and `nextAppleToken` in `apple_cancel.go`, unchanged. The separate-symbol rule follows #10's `KaiTranslateStrategy`, with nil-symbol fallback to `KaiOCR` and `KaiCorrect`.
- Swift side: `TranslateJob` and `TranslateRegistry`, reused as new instances.
- OCR timeout removal mirrors #109's `llmExtra` and `EnginesTab` precedent.
- The window reuses `isStopShortcut`, the ghost "✕ Cancel" markup, the toast, `abandonedRequestId`, and the `backRequestId` id-guard pattern.
- New objects: `ErrCaptureCancelled` (the brief asked for an engine sentinel next to `ErrEmptyImage`), `OCRRequestHolder` (it guards the in-flight `VNRequest` for A's `VNRequest.cancel()` note, which is not a job or registry concern), and `sessionCorrect` (the brief asked for it).

## Architecture notes for A
- New bridge ABI: four new C symbols (`kai_ocr_token`, `kai_ocr_cancel`, `kai_correct_token`, `kai_correct_cancel`) and four new function pointers. The old symbols are unchanged in signature.
- Changed public contract:
  - `model.CorrectionRequest` gains `request_id`.
  - New status `"cancelled"`.
  - `model.OcrRequest.timeout_sec` is removed.
  - `engine.WidgetOCRTimeout` and `engine.DefaultOCRTimeoutSec` are removed.
  - `translate.Service.TriggerOcr` takes a ctx. It is internal and has no binding.
  - Exported `engine.ErrCaptureCancelled`.
- Dependency direction is unchanged.

## Deviations from spec / wireframe
- None remaining for wireframe A4. Round 1 had listed the missing "Cancelled" toast on Esc in the translating phase as a deviation. Round 2 adds it to `cancelAll()`, so the toast now also shows on the existing "Cancel all" button. That is a small visible change to an existing control, and it matches A4's "the toast 'Cancelled' shows".
- The wireframe's section C items on capture getting a request id and a user-set `TimeoutSec` staying are superseded by Amendment 1, which I followed.

## Tier 1 self-check (incl. tests now GREEN)
Round 2 (after the `cancelAll()` toast change), under the run's build env and process guard:
- `bash scripts/test-unit.sh`: `EXIT=0`. 632 Go `ok` lines; frontend `Test Files 91 passed (91)`, `Tests 999 passed (999)`; the release-script tests `PASS`.
- `prettier --check src/components/ScreenshotWindow.svelte`: "All matched files use Prettier code style!"
- `svelte-check` still does not start: its TypeScript 7 check throws "TypeScript 7 support currently requires both TypeScript 7 and TypeScript 6 installed" before it reads any project file. That is the toolchain, not this change.

Round 1:
All commands ran under the run's build env and process guard.
- `pkg/swiftbridge/scripts/build.sh`: OK, with no warnings after one fix. `nm` shows `_kai_ocr_token`, `_kai_ocr_cancel`, `_kai_correct_token` and `_kai_correct_cancel`.
- Builds:
  - `go build ./internal/... ./pkg/...`: OK.
  - `GOOS=windows go build ./internal/... ./pkg/...`: OK.
  - `GOOS=linux go build ./internal/engine ./pkg/swiftbridge ./internal/model`: OK. The whole Linux tree needs cgo for Wails and was not built.
  - `gofmt -l internal pkg`: clean.
- `go test -vet=off ./internal/... ./pkg/... -count=1`: every package `ok` except `internal/translate`, which has exactly one failure. That failure is the pre-existing test flagged below:
  ```
  --- FAIL: TestServiceHasNoTranslationDeadlineOrTimeoutCopy
      service_json_shape_test.go:84: service.go has 1 WithTimeout calls, want exactly 3 (region capture, OCR, history write)
  ```
  All of T's RED tests now pass: the six in `stop_everywhere_test.go`, the five in `ocr_timeout_removed_test.go`, the three in `stop_seam_source_test.go`, and `TestCorrectEntryPoints`.
- `bash scripts/server-mode.test.sh`: ok.
- `pnpm --dir frontend test`: `Test Files 91 passed (91)`, `Tests 999 passed (999)`. This includes `mountedScreenshotStop` (3), `mountedCorrectionStop` (2), `sourceCorrectionFlow` (the 2 new tests), and `noTimeLimit`.
- Frontend checks:
  - `pnpm run tsc`: clean.
  - `pnpm run build`: OK.
  - `prettier --check` is clean on the changed files except `en-US.ts`. Its one warning (line 486) was already there before this run.
  - `svelte-check` does not start in this environment (its TypeScript 7 version check). That is not related to this change.
- `scripts/release.test.sh`, `release-ask-ai.test.sh`, `install-release.test.sh`, `history-gaps.test.sh`: PASS.
- `scripts/changelog-check.sh`: ok.
- `git status`: only the production files and this run's handoff files. No stray build output; the dylib is gitignored.

## Evidence appendix
`docs/handoffs/0245-run-k-stop-everywhere/evidence.md` covers:
- the registry cancel with no engines started;
- `release`;
- the Info level of the result line;
- the hotkey logging a returned error at Error;
- `runCancellable` with a ctx already done;
- `appleCancelOutcome`;
- `TranslateRegistry.begin`;
- `TranslateJob.attach`.

## Tests that look wrong (for T)
- `internal/translate/service_json_shape_test.go:83-85` (`TestServiceHasNoTranslationDeadlineOrTimeoutCopy`) pins "exactly 3 `WithTimeout` calls (region capture, OCR, history write)" in `service.go`. This run removes the region-capture and OCR deadlines, as the brief's item 3 and Amendment 1 item 3 require, so the right count is now 1: the 5 s history write. Nothing in production code should change. Please update the expected count and message to 1 (history write).

## Known issues
- Hand checks a headless run cannot reach, for the 0.7.1 smoke matrix:
  - the real Esc exit shape of `screencapture -i` (both shapes are handled);
  - that `VNRequest.cancel()` stops a real Vision recognition promptly;
  - that a cancelled Foundation Models Task unwinds.
- An older dylib, in a stale dev build only, falls back to calls that cannot be cancelled. The window still ends its wait at once, but the backend goroutine runs until that call returns.

## Files changed
- CHANGELOG.md
- frontend/bindings/cnb.cool/dtapp/kai/internal/engine/models.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/model/models.ts
- frontend/src/components/ScreenshotWindow.svelte
- frontend/src/components/TranslateWindow.svelte
- frontend/src/components/settings/EnginesTab.svelte
- frontend/src/components/sourceSwitchFlow.ts
- frontend/src/i18n/en-US.ts
- frontend/src/i18n/keys.ts
- frontend/src/i18n/zh-CN.ts
- internal/engine/correct.go
- internal/engine/correct_apple_darwin.go
- internal/engine/engine.go
- internal/engine/ocr_tesseract.go
- internal/engine/ocr_vision_darwin.go
- internal/i18n/locales/en-US.json
- internal/i18n/locales/zh-CN.json
- internal/i18n/locales/split/en-US/errors.json
- internal/i18n/locales/split/en-US/logs.json
- internal/i18n/locales/split/zh-CN/errors.json
- internal/i18n/locales/split/zh-CN/logs.json
- internal/model/model.go
- internal/service/translate_wrapper.go
- internal/translate/back_translate.go
- internal/translate/context_translate.go
- internal/translate/correct.go
- internal/translate/requests.go
- internal/translate/service.go
- pkg/swiftbridge/bridge_errors.go
- pkg/swiftbridge/load.go
- pkg/swiftbridge/load_other.go
- pkg/swiftbridge/internal/swift/apple_correct.swift
- pkg/swiftbridge/internal/swift/apple_ocr.swift
- pkg/swiftbridge/internal/swift/bridge_errors.swift
- pkg/swiftbridge/internal/swift/bridge_log.swift
