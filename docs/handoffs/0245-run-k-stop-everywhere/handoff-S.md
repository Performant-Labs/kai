# Handoff-S: Phase 10 - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243; ADR-0001 #163)
**Brief / spec:** docs/handoffs/0245-run-k-stop-everywhere/brief.md with Amendment 1 (commit 6d9aeea), and the issue bodies of #232 and #129 (read with `gh`; the brief copies their criteria)
**Handoff-T reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-T-green.md (round 2) and handoff-T-red.md
**Handoff-A reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-A.md (plan, round 2) and handoff-A-dup.md (diff, rounds 1 and 2)
**Handoff-F reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-F.md (round 2)
**Also read:** handoff-D.md and wireframe.html, handoff-U.md (round 2), decisions.md, and the production diff `568a1c6~1..HEAD` (45 files outside the handoff directory)
**Operator-facing report:** none. See "Visual-diff-tool precondition": I ran no pixel diff, so there is no HTML report.

## A precondition
Confirmed. handoff-A.md (plan, round 2, after Amendment 1) returned PASS with eight warns and no block. handoff-A-dup.md returned PASS in both rounds (the second after the A4 toast fix), with two non-blocking warns (hand-edited generated bindings; a large `apple_ocr.swift` move) and no parallel path.

## T precondition
Confirmed. handoff-T-green.md (round 2) reports no blocking issues. I re-ran the authoritative suite myself at HEAD, under the run's build environment and process guard: `bash scripts/test-unit.sh` exits 0. Swift bridge build OK, 632 Go `ok` lines and no FAIL, frontend `Test Files 91 passed (91)`, `Tests 1000 passed (1000)`, release-script tests `PASSED`. `git status` is clean afterwards. `gofmt -l internal pkg` is clean, `prettier --check` is clean on the five changed frontend source and test files I checked, and `scripts/changelog-check.sh` says ok. U (handoff-U.md, round 2) also returned PASS with no findings.

## Visual-diff-tool precondition
**Not met as written, and I ran no pixel diff.** I did not fall back to a cascade-only reading; the reasons are checked, and I flag the gap for O below.
- **The surface is visual, but the only reference is a deliberately low-fi wireframe.** `wireframe.html` says of itself "Low-fi. Structure, controls and per-state copy only; no final visuals". Its CSS is a schematic (system font, grey boxes, dashed image placeholder). A pixel diff of the live windows against it would measure the wireframe's own drawing, not this change. There is no earlier baseline, and the repo ships no Playwright (`frontend/node_modules/playwright` is absent). The wireframe's approval line in handoff-D.md is still the unfilled placeholder.
- **What the change adds visually is small and reuses existing markup.** A ghost "✕ Cancel" button under the OCR spinner, a "Cancelled" pane, a muted "Correcting grammar and wording…" line, the footer Cancel now also shown while correcting, one toast on "Cancel all", and a settings field removed. Idle layouts of both windows are unchanged: the new blocks sit behind `{#if ocrRunning}`, `{:else if ocrCancelled}`, `{#if correcting}` and `{#if awaiting || correcting}`.
- **Rendered verification exists, and I rely on it.** U drove the real pages (`translate.html`, `screenshot.html`) in headless Chromium through the Wails server-mode build, with the real Apple Foundation Models correction, and recorded 28 checks, all PASS, at desktop and 360 px: Cancel controls inside the viewport, no horizontal overflow (360 = 360), clean console, no dead component or blocking overlay. U's screenshot files are no longer on disk (the run's e2e artifact folder is empty), so I read U's written record and did not re-render.
- **Session tooling.** The `mcp__Claude_in_Chrome__*` tools are not in my tool list. `compare` is on the PATH. The operator's standing rule is to work headless and not capture the desktop.
- This is the same call S made on run J (`0244-run-j-ui-fixes`) and run A (`0211-run-a-translate-window`). The new fact here is that a rendering path now exists (server mode), and U used it.

If O wants a before/after pixel baseline of the two windows anyway, the expected delta in the idle states is zero, and in the new states it is the controls listed above. I did not run one.

## Visual diff results
Not run (see above). No diff PNGs, no composites, no HTML report.

## Preview / spec sanity check
No source-of-truth defect, so no ADVISORY-HOLD. Two stale spots in the wireframe, both already known and neither a defect in the intent:
- Wireframe section C still says capture "gets a request id" (`wireframe.html:147`), that "a user-set `TimeoutSec` stays" (`:239`), and that the correction id is "issued before it blocks" (`:159`). Amendment 1 replaced all three (capture's stop is the picker's Esc; the OCR timeout setting is removed; the correction id comes from the window). A's warn 7 asked for one line saying so. F followed Amendment 1, and U and T read the wireframe with that caveat. The file itself was not edited.
- The wireframe's approval line is unfilled (O's step). U treated the wireframe as the target, as the pipeline does.

## Spec compliance

### Done-when 1: capture and OCR can be cancelled while they wait
| Requirement | What I checked | Compliant |
|---|---|---|
| OCR runs under the screenshot request's own context; the window knows the id before the work starts, and `CancelTranslate` is the one entry point | `service.go`: `ScreenshotTranslate` opens its request, pushes the image with the id, then `TriggerOcr(ar.ctx, ...)` -> `ocrWithEngine(ctx, ...)` -> `ocr.Recognize(ctx, ...)`. No new binding, no second registry (`translate_wrapper.go` is comments only). `TestScreenshotOCRStopsWhenItsRequestIsCancelled`: the engine sees `ctx.Done()`, `ScreenshotTranslate` returns `(nil, nil)`, one push only, no translation, no History row, registry empty. | YES |
| Cancel ends the work, not only the wait (Vision through the Swift bridge, Tesseract's `exec.CommandContext`) | Vision: `ocr_vision_darwin.go` runs through `runCancellable` with `kai_ocr_token`/`kai_ocr_cancel`; Swift cancels the `VNRequest` through `OCRRequestHolder.cancel()` and the job. The old goroutine-and-select in `ocrWithEngine` is gone. Tesseract: no deadline is added, and the process runs under `exec.CommandContext(ctx` (a `context.Cause` return on a killed process). | YES for Go and the Swift source; the real `VNRequest.cancel()` is a hand check (see "Hand checks") |
| Capture has no window; its stop is the native picker's Esc; the 30 s `WithTimeout` becomes no deadline; the request opens only after a region is chosen | `ScreenshotTranslate` calls `captureRegion(context.Background())` and opens the request afterwards, so the supersede rule is unchanged. A picker Esc is `engine.ErrCaptureCancelled` next to `ErrEmptyImage`, logged `outcome=cancelled` through `logEngineResult` with `newRequestID()`, and `(nil, nil)` is returned so `manager.go:335` and `main.go:441` log nothing at Error. `TestARegionPickerEscIsACancelNotAFailure` runs the real `CaptureRegion` against a stand-in `screencapture` that exits 1. | YES |
| `ScreenshotOCR` and `Ocr` get only the no-fixed-deadline change | Both pass `context.Background()`, no registry entry. `TestOcrHasNoFixedDeadline`. | YES |
| A cancel is decided from `context.Cause` before any failure branch; a cancelled OCR pushes nothing and returns no error | `service.go`: `if cause := context.Cause(ar.ctx); errors.Is(cause, errUserCancelled) || errors.Is(cause, errSuperseded)` precedes `if err != nil`. | YES |
| The window shows the same "Cancelled" toast and keeps the previous result; Esc and the Stop control both cancel | `ScreenshotWindow.svelte`: `ocrRunning`, a "✕ Cancel" under "Recognizing text…", `stopOcr()` (cancel by id, `abandonedRequestId`, restore `previousResult` or show the cancelled pane, toast), Esc through `isStopShortcut`. `mountedScreenshotStop.test.ts` (4 tests) and U's walk (Cancel and Esc, first capture and earlier result, 360 px). | YES |

### Done-when 2: grammar correction has a Stop
| Requirement | What I checked | Compliant |
|---|---|---|
| `CorrectionRequest.RequestID` and `CorrectionCancelled = "cancelled"`; the model comment says cancelled means do not translate | `model.go`: both added, comment rewritten, `OcrRequest.TimeoutSec` removed. Bindings edited by hand to match (A-dup warn 1). | YES |
| Copy the `RetranslateWithContext` / `BackTranslate` shape: default id, own `sessionCorrect`, one run, `defer finish`, cause first, `logEngineEnded`, status `cancelled`; "must not collide" comments updated | `correct.go`: matches line for line. Comments updated in `requests.go`, `context_translate.go`, `back_translate.go`. `TestCorrectionIsCancelledByItsRequestID`. | YES |
| The window holds `correctRequestId`; `stopRequest` and the Esc guard widen to `awaiting \|\| correcting`; a footer Stop shows while correcting | `TranslateWindow.svelte`: `correctRequestId` from `newRequestID()`, `stopCorrection()`, the widened guard, the Cancel button under `{#if awaiting \|\| correcting}`, the new `translate.correcting` line. | YES |
| The stop-the-flow rule lives in `sourceSwitchFlow.ts`; a cancelled correction leaves the source as typed and does not translate; A's warn 8 (a late answer after Stop) | `sourceSwitchFlow.ts`: `arrive()` ends the arrival on `STOPPED` (no plan, no translate, not memoized, skip reason `correction_cancelled`); the window's `correct:` hook turns an answer for a stale id into the cancelled answer. `sourceCorrectionFlow.test.ts` (2), `mountedCorrectionStop.test.ts` (2, one with a late answer). U ran it on the real model: source byte-identical, 0 `TranslateMulti` calls, 0 History rows. | YES |
| The Apple corrector gets the same token-plus-cancel entry; `CORRECT_WAIT_SECONDS = 45` is removed | `apple_correct.swift`: `kai_correct_token` and `kai_correct_cancel` on a separate symbol, own `correctRegistry`, no timed wait (`job.sema.wait()` only). `correct_apple_darwin.go` goes through `runCancellable`. | YES |

### Done-when 3: no fixed time limit (ADR-0001)
| Requirement | What I checked | Compliant |
|---|---|---|
| `defaultCorrectTimeout`, the `WithTimeout` at `correct.go` about 141, `correctTimeoutOrDefault` and the test-only `Service.correctTimeout` | All four gone. `TestCorrectionContextHasNoDeadline`. | YES |
| The 30 s timeout at `service.go` about 782 | Gone. `service.go` now has one `WithTimeout`, the 5 s history write (`TestServiceHasNoTranslationDeadlineOrTimeoutCopy`, count updated to 1). `TestScreenshotFlowHasNoFixedDeadline`. | YES |
| OCR timeout removed where resolved: `parseOCRExtra` / `DefaultOCRTimeoutSec`, both `ocrOptions`, Tesseract's `+10`, the Swift OCR wait, the seed, both schemas, `EnginesTab.svelte`, `OcrRequest.TimeoutSec`; a stored `timeout_sec` ignored | All done (`engine.go`, `ocr_tesseract.go`, `ocr_vision_darwin.go`, `apple_ocr.swift`, `EnginesTab.svelte`, `model.go`, bindings, `en-US.ts`/`zh-CN.ts`/`keys.ts`). The seed is `{"correct_text":true}`. `ocr_timeout_removed_test.go` (5 tests) and `noTimeLimit.test.ts` pin it. The old-dylib fallback passes `olderBridgeOCRWaitSec = math.MaxInt32` (A's warn 3a). | YES |
| Out of scope stays as it was: the 3 s `tesseract --version` probe, the 5 s store lookups, network dial timeouts, history-wrapper timeouts | Untouched (see the sweep below). | YES |
| Search the rest of `internal/translate`, `internal/engine` and `pkg/swiftbridge` for any other fixed timeout on a user request path, fix each and list each in the handoff | I re-ran the sweep (below). F's handoff names the removed limits but has no list of what the search found and kept. I add that list here. No fixed limit is left on a user request path. | YES (list supplied by S) |

**S's sweep for fixed limits** (`grep` for `WithTimeout`, `WithDeadline`, `time.After`, `Timeout`, `context.With`, `time.Second`, and `wait(timeout`, `asyncAfter`, `deadline` in the Swift sources):
- Removed by this run: the 30 s screenshot-flow `WithTimeout`; the OCR `swiftTimeout+10` deadline and its built-in 60 s; Tesseract's `timeoutSec+10`; Vision's timed `sema.wait` in `apple_ocr.swift`; the 30 s `defaultCorrectTimeout`; `CORRECT_WAIT_SECONDS = 45` and its timed wait; the stored and seeded OCR `timeout_sec`.
- Kept, and not a user request: `ocr_tesseract.go:93` (3 s `tesseract --version` probe, named in the brief); `service.go:1169` (5 s history write); `internal/service/history_wrapper.go` and `engine_wrapper.go` (5 s store and settings lookups); `apple_translate.swift:646` (30 s wait on `kai_available_languages`, a Settings query for installed languages); `apple_doublecopy.swift:194` (1 s teardown wait of the event tap); `apple_accessibility.swift:115` (3 s `asyncAfter` that opens a settings pane); `internal/engine/enginelimits/plan.go` (the opt-in limits probe, not a request); `internal/hotkey/manager.go:32` (a 3-minute notice interval). The frontend timers I found are a debounce, a toast and an animation (`ScreenshotWindow.svelte:158,307,453`, `TranslateWindow.svelte:1685`).
- Kept for an older dylib only, with a comment saying so: `BridgeErrOcrTimeout`, `BridgeErrCorrectTimeout`, `BRIDGE_ERR_*_TIMEOUT`, and `err.apple_ocr_timeout`. `err.ocr_timeout` and `log.screenshot_ocr_timeout` are removed, because nothing can reach them (A's warn 4).

### Done-when 4: History and the activity log
| Requirement | What I checked | Compliant |
|---|---|---|
| A cancelled capture, OCR or correction writes no History row | `historyRows(...) == 0` in the three cancel tests. U: History DB count 0 after the real correction Stops, plus `[history] skipped ... reason=cancelled` on the translate-phase cancel. | YES |
| The log line says `cancelled`, at the level a cancelled text translation uses; use `logEngineEnded` / `logEngineResult`; no new `slog` line | The tests assert `request=<id> engine=<name> outcome=cancelled` at INFO, no request line, no WARN or ERROR. U saw the same lines in the real server log. The diff adds no `slog` call for a cancel. | YES |

### Done-when 5: tests
| Requirement | What I checked | Compliant |
|---|---|---|
| Go cancel tests per path (OCR, correction; capture per Amendment 1 as the picker-Esc test) | `stop_everywhere_test.go`: tests 1, 4 and 5 in T-red's table. | YES |
| Go no-deadline tests without waiting 30 s; engine-seam tests; stored `timeout_sec` ignored | `TestScreenshotFlowHasNoFixedDeadline`, `TestOcrHasNoFixedDeadline`, `TestCorrectionContextHasNoDeadline` (read `ctx.Deadline()`), and `ocr_timeout_removed_test.go` (schema, `parseOCRExtra`, seed, source pins, seam pins). | YES |
| Bridge source tests for the new Swift symbols and the nil-symbol fallback | `stop_seam_source_test.go` (3), and `correct_source_test.go` inverted (A's warn 6a). | YES |
| `correct_test.go` about 359 replaced; `Service.correctTimeout` removed | Done. | YES |
| Frontend render tests on the #217 harness for the screenshot Stop and Esc and the grammar Stop and Esc; extend `noTimeLimit.test.ts` | `mountedScreenshotStop.test.ts` (4), `mountedCorrectionStop.test.ts` (2), `sourceCorrectionFlow.test.ts` (+2), `noTimeLimit.test.ts` (+2 and the key list extended). Each asserts the cancel call with the right id, the toast, and the previous result or the unchanged source. | YES |
| Keep every existing test green | Full suite green (above). The two existing tests that pinned removed behaviour were removed or updated by T, as the brief says. | YES |

### Done-when 6: changelog
`CHANGELOG.md` `[Unreleased]` has two `### Added` lines (#232, #129) and one `### Changed` line saying every fixed limit on screenshot, OCR and correction requests is gone, including the OCR timeout setting. The brief says "Features lines"; this repository's headings are `### Added` (0.7.0), `### Changed` and `### Bug Fixes`, so `### Added` is the right heading. `scripts/changelog-check.sh`: ok. **YES.**

### Wireframe and UI check
A1 to A4 and B1 to B3 conform, per U (round 2, 28 checks). The one round-1 finding (A4: Esc in the translating phase showed no toast) is fixed in `cancelAll()` and pinned by two tests (Esc and the button). That makes the existing "Cancel all" button show a toast it did not show before. It is the same `translate.cancelled` key ("Cancelled" / "已取消") that every other stop uses, A4 asks for it, and I accept it.

### Files and scope
Every changed file outside the handoff directory is on the brief's **In** list, Amendment 1's added list, or A's warn 5 additions that F followed (`frontend/src/i18n/*`, `internal/i18n/locales/*`, `bridge_errors.swift`, `bridge_log.swift`, `internal/engine/correct.go`). Nothing from **Out** changed: no `frontend/package.json` or lockfile, no `HistoryList.svelte` or `resultPane.ts`, no `main.go`, no `apple_translate.swift`. `ireframe.html` is gone from the handoff directory, as Amendment 1 says. `git status` is clean. The run is large (about 45 files across Go, Swift and Svelte). F's reason for not splitting it (one brief-defined run, plan passed A, RED covers all three surfaces) stands, and I do not count it as over-delivery.

## Test-quality audit (`testing/test-quality.md` section 7)
New or changed tests: 6 Go service tests, 5 Go engine tests, 3 bridge source tests, 1 inverted bridge test, 10 frontend tests, and 2 maintained tests (one count, one removal).

| Group | Names one behaviour | Fails alone, for the right reason | Cheapest tier, no re-proof | Behaviour, not structure |
|---|---|---|---|---|
| `stop_everywhere_test.go` (6) | Yes: OCR stop, three no-deadline reads, picker Esc, correction stop | Yes. T-red recorded each failing for the feature reason, and T-green mutated OCR ctx, correction ctx and correction status, each failing its own test | Service-level is the lowest tier that shows the ctx crossing `ScreenshotTranslate` -> `Recognize`. Stub engines block on `ctx.Done()`; waits are bounded polls, no sleep | Yes: `ctx.Done()`, `ctx.Deadline()`, History rows, log lines, returned values |
| `ocr_timeout_removed_test.go` (5) | Yes | Yes (RED reasons recorded) | Schema, `parseOCRExtra` and seed tests are behaviour. `TestOCREnginesHaveNoFixedDeadline` and `TestAppleOCRAndCorrectionRunThroughTheCancelSeam` read source text | Source reads are structure, but they are the tier #109's `llm_timeout_removed_test.go` set: Tesseract's deadline is invisible from outside the process, and Vision needs the bridge, which no unit test has |
| `stop_seam_source_test.go` (3), `TestCorrectEntryPoints` | Yes | Yes | Source text of Swift is the only tier CI has (#111's `swift_source_test.go` precedent) | Structure by necessity, as above |
| `mountedScreenshotStop.test.ts` (4) | Yes: first capture, earlier result, Esc to Cancel all, button to Cancel all | Yes (RED reasons recorded; the A4 toast mutation fails both A4 tests) | Render tier on the #217 harness is the cheapest that shows the window state. The Esc and button A4 tests share a helper and differ in the trigger | Yes: cancel call with the id, toast present then gone, image and text on screen |
| `mountedCorrectionStop.test.ts` (2) | Yes: Cancel with a late answer path, Esc with the re-ask | Yes (RED recorded) | Yes | Yes |
| `sourceCorrectionFlow.test.ts` (+2), `noTimeLimit.test.ts` (+2, and the key list extended) | Yes | Yes | Unit and source/catalog tier, matching the file's existing tests | Yes for the flow tests; the `noTimeLimit` additions are source and catalog reads, as the file's existing #109 tests are |

Section 6 smells: none. No assertion-free, tautological, unreachable-outcome, snapshot, sleep-based or order-dependent test. The suite is proportionate to a three-surface feature story with six enumerated criteria. I mark no test "delete or merge".

**Advisory (non-blocking): the Tesseract kill-on-cancel path has no behavioural test.** The brief asks that cancel stop "Tesseract's `exec.CommandContext`". That stop is the standard library's contract, and no test starts a stand-in `tesseract` that blocks and cancels it. The new `if ctx.Err() != nil { return nil, context.Cause(ctx) }` return in `TesseractOCR.Recognize` is therefore pinned by no test. It changes only the error value: the service decides a cancel from `context.Cause(ar.ctx)` before it looks at the error, so the user-visible behaviour does not depend on it. A short test with a stand-in script (the `screencapture` stand-in in `TestARegionPickerEscIsACancelNotAFailure` is the pattern) would close it on the next edit of `ocr_tesseract.go`. The brief's amended item 5 asks only for the source-level "no deadline" pin at that seam, so this is not a gate finding.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | One cancel entry (`CancelTranslate(requestID, "")`), no new binding, doc comments at `service.go` and `translate_wrapper.go` name every registry request. `CorrectionRequest.request_id` follows the other request-id fields. The bridge adds four symbols, each a separate symbol with a nil-symbol fallback (#10's rule). |
| Error handling | PASS | A cancel is decided from `context.Cause` before any failure branch, in the OCR flow and in the correction. A cancel is never error copy. A stale correction answer becomes the cancelled answer. A real correction failure still leaves the text as it came (unchanged). |
| UI/UX match to spec | PASS | Conforms to the wireframe including A4 (U round 2). The stale wireframe section C lines are noted above. |
| Accessibility | PASS | The new controls are `<button>` elements with visible text; Esc routes through the existing `isStopShortcut` with the IME-composition guard; no semantics changed. Cancel positions at 360 px were measured by U. |
| Architecture gate | PASS | A and A-dup both PASS. No conflict with any finding here. |
| Code organization | PASS | No dead code, TODO, `console.log`, `.only` or `.skip` in the diff (I grepped the added lines). Removed code is removed, not commented out. The old-dylib constants and codes that stay are commented as such. |
| Security | N/A | No new input, auth, secret or storage. The new `request_id` from the window is handled like the other request ids (a log attribute, not parsed). The user's text is not logged by the new paths. |
| Performance | PASS | The goroutine-and-select copies in `ocrWithEngine` and `bridgeCorrect` are removed. The OCR Task runs detached with one holder object and a semaphore. |
| Visual regression | N/A (see the visual-diff section) | No Playwright suite or baseline exists. U's rendered walk stands in. |
| Naming consistency | PASS | `sessionCorrect`, `CorrectionCancelled`, `ErrCaptureCancelled`, `correctRequestId`, `kai_ocr_token` / `kai_ocr_cancel`, `kai_correct_token` / `kai_correct_cancel` follow the existing `sessionBackTranslate`, `backRequestId`, `kai_translate_cancel` patterns. |
| Test quality (`testing/test-quality.md` section 7) | PASS | See the table above. One advisory. |

## Scope check
F delivered the brief and Amendment 1 as written, with no under-delivery and no drive-by edit. Three judgment calls I accept:
- `### Added` for the brief's "Features lines" (the repository's heading).
- `showScreenshotWindow` runs only when an app is wired, so a service built without an app no longer logs `log.screenshot_window_nil` at Error on every push. It is needed for the "no Error line" assertion, matches how `emit` already behaves, and an app without the window still logs.
- `CaptureRegion` treats an empty output file as `ErrCaptureCancelled`, where it used to be `ErrEmptyImage` (logged at Error). With nothing chosen, a cancel is the honest reading.

## Hand checks (for the 0.7.1 smoke matrix)
None of these is reachable headlessly, and every one of F, T and U named them:
1. The real exit shape of `screencapture -i` on Esc (both a non-zero exit and an empty file are handled).
2. `VNRequest.cancel()` stopping a real Vision recognition promptly, and a real Stop on a real OCR run: no History row, `outcome=cancelled` for the OCR engine.
3. A cancelled Foundation Models Task unwinding.
4. The grammar Stop from a hotkey or auto arrival (the correction's `autoSwitch` entry). U walked only the typed-text Translate entry.
5. The screenshot window closing mid-OCR (`abandonRun`).
6. Settings > Engines for Vision and Tesseract shows no OCR timeout field. A's warn 7 asked for this in the UI check, the brief's UI check does not list it, and U did not render Settings. The removal is pinned by the Go schema tests and `noTimeLimit.test.ts`, and the deleted branch can only render nothing, so the risk is nil.
7. An older dylib in a stale dev build: the window's wait still ends at once, and the backend call runs until it returns.

## Verdict

PASS. Every Done-when item is met and checked against the code, the tests can fail for the right reason, no fixed limit is left on a user request path, no out-of-scope file changed, and the full unit suite is green at HEAD. Ready for O to commit.

## Advisory notes
1. **Visual gap (O's call).** I ran no pixel diff, because the only reference is a low-fi wireframe and U's rendered walk is the evidence. If O wants a baseline anyway, say so.
2. **Picker failures are now silent in the log.** In `CaptureRegion`, any non-zero `screencapture` exit with a live context is `ErrCaptureCancelled`, and the flow logs only `outcome=cancelled` at Info. The exit detail rides in the wrapped error (`(%v)`) but is never logged, so a real `screencapture` failure (rather than an Esc) would show nothing at Error and nothing to the user. This is what the brief and A's hedge call for, and hand check 1 settles the real exit shape. If it turns out Esc exits 0 with an empty file, the non-zero branch can go back to being a failure. A Debug line carrying the exit detail would keep a real failure findable.
2a. **Tesseract kill-on-cancel has no behavioural test.** See the test-quality section.
3. **Generated bindings are hand-edited** (A-dup warn 1): `internal/model/models.ts` and `internal/engine/models.ts`. Regenerate in the next run that has the generator and confirm no diff.
4. **Wireframe housekeeping.** Add the one line A's warn 7 asked for (Amendment 1 replaces section C on capture, the OCR `TimeoutSec` and the correction id), and fill the approval line.
5. **F's handoff lacks the list of limits found and kept** that the brief asks for. I supplied it in the sweep above.
6. **Per-engine "Cancel" in the screenshot window still shows no toast.** A4 and the brief cover only the whole run, and no test pins it either way. If the operator wants a toast there too, it is a one-line follow-up.
7. **PR text.** `Closes #232`, `Closes #129`, `Closes #245`, `Refs #243`, `Refs #163`. Say that the evidence is the Go and render tests plus U's headless walk through the Wails server-mode build, and that the screenshot window's inputs there were stubbed pushes (the grammar Stop ran on the real on-device model through the real `CorrectSource` binding). List the hand checks above as what that walk did not reach. #129's "capture can be cancelled" is met by the picker's own Esc, because no Kai window exists while the region is chosen. The PR should say so.
