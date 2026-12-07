# Handoff-T-red: Phase 4 - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Brief / wireframe reviewed:** `docs/handoffs/0245-run-k-stop-everywhere/brief.md` (with Amendment 1), `wireframe.html`, `handoff-D.md`, `handoff-A.md` (round 2)

## A precondition
Confirmed: A returned PASS on the plan (round 2, commit b0f4685). I took A's warns 2, 3, 6 and 8 into the tests (see "Contract the tests set").

## Tests authored

The tests use only names that exist before the change, so every Go package compiles at RED (run C and run F did the same). There are three cases:
- The correction id goes in the request's JSON field `request_id`, so the Go test builds the request from JSON.
- The cancelled status is the literal `"cancelled"`.
- The token-taking Swift entries are found by their `Int64` parameter, so their names are F's choice.

| # | Test | File | Criterion it pins | Tier, and why |
|---|---|---|---|---|
| 1 | `TestScreenshotOCRStopsWhenItsRequestIsCancelled` | `internal/translate/stop_everywhere_test.go` | AC1, AC4, AC5 (OCR). The image push carries the id. `CancelTranslate(id, "")` ends the OCR engine's ctx. `ScreenshotTranslate` returns `(nil, nil)`. No push after the image, no translation, no History row. `request=<id> engine=<ocr> outcome=cancelled` at INFO. No request line and no ERROR line. The registry is empty afterwards. | Integration through the service. The ctx has to cross `ScreenshotTranslate` -> `TriggerOcr` -> `ocrWithEngine` -> `Recognize`, so a unit test of one function would not prove it. |
| 2 | `TestScreenshotFlowHasNoFixedDeadline` | same | AC3. Neither the capture ctx (today 30 s) nor the OCR ctx (today 60+10 s) has a deadline. | Service-level, read with `ctx.Deadline()`. Nothing waits 30 s. |
| 3 | `TestOcrHasNoFixedDeadline` | same | AC3 for the `Ocr` binding (no registry entry, deadline change only). | Same tier as 2. |
| 4 | `TestARegionPickerEscIsACancelNotAFailure` | same | AC1 (capture), AC4, AC5, A warn 2. The real `engine.CaptureRegion` runs against a stand-in `screencapture` that exits 1. The flow returns `(nil, nil)`. No push, no OCR, no request, no History row. An INFO `outcome=cancelled` line with a request id, and no ERROR line. | Integration, real engine plus service. This needs no new symbol: the engine sentinel's name is F's. Runs on darwin only, and skips elsewhere. |
| 5 | `TestCorrectionIsCancelledByItsRequestID` | same | AC2, AC4, AC5 (correction). `CancelTranslate("corr-stop-1", "")` returns true. The provider sees ctx done. Status is `"cancelled"`, and the text comes back as typed with no changes. No History row. INFO `outcome=cancelled`. No WARN or ERROR line. The registry is empty afterwards. | Service-level, with a stub provider that blocks until its ctx ends. |
| 6 | `TestCorrectionContextHasNoDeadline` | same | AC3. The correction ctx has no deadline (today the 30 s `defaultCorrectTimeout`). | Service-level. |
| 7 | `TestOCRSchemasHaveNoTimeoutField` | `internal/engine/ocr_timeout_removed_test.go` | Amendment 1 item 3. Neither OCR schema has the `ocr_timeout` widget. | Behaviour of `GetEngineSchema`. |
| 8 | `TestParseOCRExtraIgnoresStoredTimeout` | same | A stored `timeout_sec` is ignored, not migrated. Langs and retry still parse, and `ocrExtra` has no timeout field. | Unit plus reflection (#109's pattern). |
| 9 | `TestSeededVisionExtraHasNoTimeout` | same | The seed writes no `timeout_sec` and keeps `correct_text`. | Behaviour of `DefaultEngineConfigs`. Skips off macOS. |
| 10 | `TestOCREnginesHaveNoFixedDeadline` | same | AC3. `DefaultOCRTimeoutSec` and `WidgetOCRTimeout` are gone. `TesseractOCR.Recognize` has no `WithTimeout`/`timeoutSec` and still uses `exec.CommandContext(ctx`. Vision reads no OCR timeout. | Source text check. Tesseract's deadline lives inside a process that a test cannot see from outside, and Vision needs the bridge. Same tier as `llm_timeout_removed_test.go`. |
| 11 | `TestAppleOCRAndCorrectionRunThroughTheCancelSeam` | same | Amendment 1: #111's seam. Each Apple call uses `runCancellable(`, `appleCancelOutcome(` and `nextAppleToken()`, calls the token entry that `load.go` registers, checks it for nil and falls back to `KaiOCR`/`KaiCorrect`. No `case <-ctx.Done()` select is left in `correct_apple_darwin.go`. | Source text check. There is no Swift framework in a unit test. |
| 12 | `TestOCRHasATokenFormAndACancelEntry` | `pkg/swiftbridge/stop_seam_source_test.go` | Swift half for OCR. `kai_ocr` stays. There is `kai_ocr_cancel(Int64)` and exactly one other `kai_ocr_*` entry that takes the `Int64` token and no timeout. `load.go` registers all three and `load_other.go` stubs them. | Swift text check (#111's tier, since CI has no Swift). |
| 13 | `TestCorrectHasATokenFormAndACancelEntry` | same | The same for `kai_correct` (A warn 3b: a separate symbol, not a wider `kai_correct`). | Same. |
| 14 | `TestOCRWaitHasNoTimer` | same | The `.wait(timeout:` in `apple_ocr.swift` is gone. | Same. |
| 15 | `TestCorrectEntryPoints` (inverted) | `pkg/swiftbridge/correct_source_test.go` | A warn 6a. #208's "exactly one wait, with a timeout" becomes no `CORRECT_WAIT_SECONDS` and no timed wait. `BridgeErrCorrectTimeout` leaves the required-codes list. | Same. |
| 16 | `a stopped correction (#245)` (2 tests) | `frontend/src/components/sourceCorrectionFlow.test.ts` | Amendment 1 item 2, A warn 8. A `'cancelled'` answer ends the arrival: no plan, no translate, nothing applied, busy `[true,false]`, and it is not memoized, so the model is asked again next time. The same holds for `translateIfSwitched`. | Unit. `sourceSwitchFlow.ts` is the one owner of correct -> switch -> translate. |
| 17 | `mountedCorrectionStop.test.ts` (2 tests) | `frontend/src/components/` | AC2, wireframe B1-B3. Covers the arrival path and the typed-text path. While correcting, Cancel and the `translate.correcting` line show. Cancel or Esc calls `CancelTranslate(<request_id sent to CorrectSource>, '')`. The toast reads "Cancelled". The wait ends at once and Translate is enabled. The source stays as typed and the previous result stays. Nothing is translated, even when the model's answer lands after the Stop (A warn 8). The next Translate asks again under a new id. | Render, on the #217 harness with the real `TranslateWindow.svelte`. |
| 18 | `mountedScreenshotStop.test.ts` (3 tests) | `frontend/src/components/` | AC1, wireframe A1/A2/A4. During OCR, Cancel shows under "Recognizing text…". Cancel or Esc calls `CancelTranslate('<push id>', '')`. On a first capture the image stays, with `screenshot.cancelled` and `retryHint` and never `ocrError`. With an earlier result, the earlier image, text and card come back. The "Cancelled" toast is transient. Late pushes of the stopped run are ignored. Esc while idle does nothing. Esc in the translating phase is Cancel all. | Render, with the real `ScreenshotWindow.svelte`. There was no mounted test of this window before. |
| 19 | `noTimeLimit.test.ts`: `OCR timeout setting removed (#245)` (2 tests), plus `translate.correcting` in the i18n key list | `frontend/src/components/` | EnginesTab has no `ocr_timeout` and no `ocrTimeoutSec`. The catalogs drop `engineOcrTimeout*`. `translate.correcting` exists in en-US and zh-CN. | Source and catalog check (the file's existing tier for #109's LLM field). |

Maintenance edits that keep existing tests valid against a correct implementation (none of them is RED):
- `internal/translate/correct_test.go`: removed `TestCorrectSourceTimeoutTranslatesTheOriginal`, which pinned the 30 s path this run removes, and the now-unused `block` field of `fakeCorrector` (brief Amendment 1, item 5). Tests 5 and 6 replace it. The test-only field `Service.correctTimeout` is no longer referenced by any test, so F can delete it.
- `noTimeLimit.test.ts`: the request-level Cancel regex accepts `{#if awaiting || correcting}`.

Contract the tests set, which F implements against:
- The correction is a registry request named by `CorrectionRequest` JSON `request_id`. The answer to a stopped correction has status `"cancelled"`. The window sends `request_id` with every `CorrectSource` call and uses a new id for each call.
- A picker Esc reaches the service as an error from `CaptureRegion`, when `screencapture` exits non-zero. The flow then returns `(nil, nil)` and logs an INFO `outcome=cancelled` result line with a `request=` id. A's hedge leaves the real Esc exit status to a hand check. The existing `CaptureRegion` comment says "screencapture exits non-zero when the user presses ESC", and the stand-in follows it. If the hand check shows otherwise, T repairs the stand-in.
- Swift: `kai_ocr_cancel(Int64)` and `kai_correct_cancel(Int64)`, plus one token-taking entry per family with no timeout parameter. `kai_ocr`/`kai_correct` stay declared and registered, because `registerAll` reports a missing symbol as a load error and they are the fallback for an older dylib.
- The screenshot window's toast is a separate element that leaves after about 1.5 s. The test counts elements whose own text is "Cancelled", so a pane heading and a toast with the same word are told apart by the toast leaving.

Not tested here, by design: `CHANGELOG.md` (S checks it, and a release empties `[Unreleased]`); `keys.ts` and the Go locales (`keys.test.ts` and `locales_merged_test.go` already keep them in step); the doc comments at `service.go:706` and `translate_wrapper.go:127` (A at Phase 7); reuse of `TranslateJob`/`TranslateRegistry` (A at Phase 7); the real Vision/Foundation Models cancel (it needs the framework, so it is a hand check for the 0.7.1 smoke matrix).

## RED confirmation

Command: `bash scripts/test-unit.sh`, run step by step under the run's build environment and process guard. The Swift bridge build exited 0, then `go test -vet=off ./internal/... ./pkg/... -count=1`, then `pnpm --dir frontend test`. The script's later steps (`server-mode.test.sh` and the release-script tests) do not run after a failed step (`set -e`), and this phase changed no file they cover.

Go: 18 packages `ok`. Three packages FAIL, each only on the new or inverted tests, with no compile error:

```
--- FAIL: TestOCRSchemasHaveNoTimeoutField
    ocr_timeout_removed_test.go:50: vision schema still declares the OCR timeout field: {... Widget:ocr_timeout ...}
    ocr_timeout_removed_test.go:50: tesseract schema still declares the OCR timeout field: {... Widget:ocr_timeout ...}
--- FAIL: TestParseOCRExtraIgnoresStoredTimeout
    ocr_timeout_removed_test.go:70: ocrExtra still has TimeoutSec (json "timeout_sec"); a stored timeout_sec must impose nothing
--- FAIL: TestSeededVisionExtraHasNoTimeout
    ocr_timeout_removed_test.go:84: the seeded vision Extra still writes timeout_sec: {"correct_text":true,"timeout_sec":60}
--- FAIL: TestOCREnginesHaveNoFixedDeadline
    ocr_timeout_removed_test.go:102: engine.go still contains "DefaultOCRTimeoutSec"
    ocr_timeout_removed_test.go:102: engine.go still contains "WidgetOCRTimeout"
    ocr_timeout_removed_test.go:109: TesseractOCR.Recognize still contains "WithTimeout": with no timeout set it must add no deadline
    ocr_timeout_removed_test.go:109: TesseractOCR.Recognize still contains "timeoutSec": with no timeout set it must add no deadline
    ocr_timeout_removed_test.go:116: ocr_tesseract.go still reads DefaultOCRTimeoutSec
    ocr_timeout_removed_test.go:121: ocr_vision_darwin.go still contains "DefaultOCRTimeoutSec"
    ocr_timeout_removed_test.go:121: ocr_vision_darwin.go still contains "e.TimeoutSec"
--- FAIL: TestAppleOCRAndCorrectionRunThroughTheCancelSeam
    ocr_timeout_removed_test.go:162: ocr_vision_darwin.go does not call runCancellable(: the Apple call must stop through #111's seam
    (also appleCancelOutcome(, nextAppleToken(); the same three for correct_apple_darwin.go + correct.go)
    ocr_timeout_removed_test.go:166: correct_apple_darwin.go still has a goroutine-and-select on ctx.Done(); runCancellable replaces it
    ocr_timeout_removed_test.go:170: load.go registers no token-taking kai_ocr_* entry for ocr_vision_darwin.go
    ocr_timeout_removed_test.go:170: load.go registers no token-taking kai_correct_* entry for correct_apple_darwin.go
FAIL	cnb.cool/dtapp/kai/internal/engine

--- FAIL: TestScreenshotOCRStopsWhenItsRequestIsCancelled (5.01s)
    stop_everywhere_test.go:224: the OCR engine never saw its context end: the cancel did not reach Recognize (OCR must run under the request's ctx)
--- FAIL: TestScreenshotFlowHasNoFixedDeadline
    stop_everywhere_test.go:275: the region capture's ctx has a deadline; the screenshot flow must have no fixed time limit (ADR-0001)
    stop_everywhere_test.go:281: the OCR engine's ctx has a deadline with TimeoutSec unset; there must be no Go-side deadline
--- FAIL: TestOcrHasNoFixedDeadline
    stop_everywhere_test.go:298: Ocr hands its engine a ctx with a deadline (the built-in 60 s + 10 s); want none
--- FAIL: TestARegionPickerEscIsACancelNotAFailure
    stop_everywhere_test.go:329: ScreenshotTranslate after a picker Esc = <nil>, Region capture failed (possibly cancelled): ...: exit status 1; want nil, nil (a cancel, not a failure)
    stop_everywhere_test.go:345: no outcome=cancelled line for the picker Esc: ... level=ERROR msg="[screenshot] region capture failed" ...
    stop_everywhere_test.go:349: a ERROR line was logged; a cancel is not a failure: ...
--- FAIL: TestCorrectionIsCancelledByItsRequestID (2.28s)
    stop_everywhere_test.go:389: CancelTranslate("corr-stop-1", "") = false while the correction runs; the correction must be a request named by its request_id
    stop_everywhere_test.go:392: the corrector never saw its context end: the cancel did not reach the correction
--- FAIL: TestCorrectionContextHasNoDeadline
    stop_everywhere_test.go:428: the corrector's ctx has a deadline; a correction has no fixed time limit (ADR-0001)
FAIL	cnb.cool/dtapp/kai/internal/translate

--- FAIL: TestCorrectEntryPoints
    correct_source_test.go:48: apple_correct.swift still declares CORRECT_WAIT_SECONDS; the correction has no fixed limit
    correct_source_test.go:52: apple_correct.swift still waits with a timeout: "if sema.wait(timeout: .now() + CORRECT_WAIT_SECONDS) == .timedOut {"
--- FAIL: TestOCRHasATokenFormAndACancelEntry
    stop_seam_source_test.go:124: apple_ocr.swift does not declare @_cdecl("kai_ocr_cancel")
    stop_seam_source_test.go:124: apple_ocr.swift declares 0 token-taking kai_ocr_* entries [], want exactly 1 (a separate symbol beside kai_ocr)
    stop_seam_source_test.go:124: load.go does not register "kai_ocr_cancel"
--- FAIL: TestCorrectHasATokenFormAndACancelEntry
    stop_seam_source_test.go:128: (the same three for kai_correct)
--- FAIL: TestOCRWaitHasNoTimer
    stop_seam_source_test.go:136: apple_ocr.swift still waits with a timeout: "if sema.wait(timeout: .now() + Double(timeout)) == .timedOut {"
FAIL	cnb.cool/dtapp/kai/pkg/swiftbridge
```

(The picker message is localized. In the full run it printed in the default locale as `区域截图失败(可能已取消)`, the same `err.ocr_region_capture_failed`.)

Frontend: `Test Files 4 failed | 87 passed (91)`, `Tests 10 failed | 989 passed (999)`. The 10 failures are exactly the new tests:

```
× EnginesTab has no ocr_timeout widget and no ocrTimeoutSec state      expected '<script lang="ts">…' not to contain 'ocr_timeout'
× the catalogs drop both OCR timeout strings                          expected [ 'settings.engineOcrTimeout', …(1) ] to deeply equal []
× translate.correcting exists, non-empty, in en-US and zh-CN          expected 'undefined' to be 'string'
× Translate stops at the correction: …                                expected [ 'correct', 'plan', 'translate' ] to deeply equal [ 'correct' ]
× an arrival that translates only when it switched stops too          expected [ 'correct', 'plan', 'translate' ] to deeply equal [ 'correct' ]
× shows Cancel and the correcting line while the model works; …       CorrectSource must be sent a request_id: expected 'undefined' to be 'string'
× Esc stops a correction of typed text; …                             CorrectSource must be sent a request_id: expected 'undefined' to be 'string'
× first capture: Cancel under the spinner stops OCR by the run id; …  no Cancel while OCR runs: expected null not to be null
× with an earlier result: Esc stops OCR by the run id and …           expected "vi.fn()" to be called with arguments: [ 'srv-1', '' ]  Number of calls: 0
× is Cancel all for the run                                           expected "vi.fn()" to be called with arguments: [ 'srv-2', '' ]  Number of calls: 0
```

Why these are the right reasons:
- Each failure is the feature assertion: the ctx never ends, a deadline is present, the cancel finds nothing, a symbol is missing, the stop does not stop.
- No failure is a compile, import or setup error. The harness preconditions pass before each failing line. The image push is received and "Recognizing text…" renders. The pending card and "Cancel all" render. The seeded previous result `R0` lands. The stand-in picker is the one that ran (`exit status 1` in the message).
- No new test passes at RED. A memo check that already held today was folded into a failing test, and an Esc-while-idle test that duplicated `mountedStop.test.ts` was dropped.

Formatting: `gofmt -l` is clean on the three Go packages. `prettier --check` is clean on the two new TS files and on `sourceCorrectionFlow.test.ts`. `noTimeLimit.test.ts` already failed `prettier --check` before this run, and I left its existing lines as they were.

## Ready for F
RED is valid. F may implement against these tests. The test files are staged by explicit path.
