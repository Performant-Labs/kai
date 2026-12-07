# Handoff-U: Phase 8 - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243)
**Handoff-T-green reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-T-green.md
**Handoff-F reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-F.md
**Approved wireframe:** docs/handoffs/0245-run-k-stop-everywhere/wireframe.html (handoff-D.md; the approval line in handoff-D.md is still the unfilled placeholder, so I treated the wireframe as the target, as the pipeline does)

## T precondition
Confirmed: T-green returned no blockers (`bash scripts/test-unit.sh` exit 0, 91 frontend files / 999 tests, every Go package ok).

## Wireframe conformance
| Screen / state | Result |
|---|---|
| A1 Recognizing (screenshot window): spinner, "Recognizing text…", ghost "✕ Cancel" under it, always enabled while OCR runs | Matches. The button is `data-testid=screenshot-ocr-cancel`, text "✕ Cancel". |
| A1 Esc does nothing when nothing runs | Matches (idle window: Esc sent no `CancelTranslate`, no toast). |
| A1 phase table: OCR failed shows "Recognition failed" + reason + retry hint and no Stop; idle result has no Stop | Matches (stubbed OCR error: no Cancel button, no cancelled pane). |
| A2 after Stop with an earlier result: earlier image, text and cards come back, toast "Cancelled" | Matches. |
| A2 after Stop, first capture: image stays, "Cancelled" / "Please retry the screenshot translation", toast, not worded as an error | Matches (`screenshot-ocr-cancelled` pane, no "Recognition failed"). |
| A3 capture: no new control | Not reachable in a server build (see below). |
| **A4 Esc in the translating phase: same as "✕ Cancel all", "and the toast 'Cancelled' shows"** | **DIVERGES.** Esc cancels (one `CancelTranslate(<run id>, '')` call) like Cancel all, but no toast shows. The Cancel all button itself also shows no toast (checked), so Esc matches the button, not the wireframe sentence. F listed this as a deviation (handoff-F "Deviations"). See Finding 1. |
| B1 Correcting: footer "✕ Cancel" shows while `correcting`, status line "Correcting grammar and wording…", Translate disabled with its "Translating" label | Matches. |
| B2 After Stop: toast "Cancelled", source exactly as typed, no translation starts, Cancel and status line gone, Translate enabled, previous result untouched | Matches (Cancel button and Esc). |
| B3 Correction finished, not stopped: flow goes on and translates the corrected text | Matches (TranslateMulti sent with the corrected text). |
| B3 off / unavailable: checkbox disabled + tooltip | Not walked: Apple's on-device model is available on this host, so the unavailable state could not be produced. Unchanged code. |

## Run environment
- Build, from the worktree, outputs outside the tree: `go build -tags server -o <scratchpad>/u245/kai-server .` under the run's build env and process guard. `frontend/dist` was the existing `build:dev` output, newer than every changed source file (dist 08:48 vs TranslateWindow.svelte 08:45) and containing both `correcting-status` and `screenshot-ocr-cancel` (grepped). The Swift bridge dylib was already built by T.
- Serve (per `docs/ui-walkthrough.md`): `HOME=<scratchpad>/u245/home WAILS_SERVER_PORT=18245 kai-server` as a background task. Host `localhost:18245`, headless Chromium (Playwright 1.57 through the release's `u-drive.mjs`, `playwright/index.mjs` entry). No login. The real `~/.kai` was never read.
- Pages: `translate.html`, `screenshot.html`. The server binary was killed after the walk.
- **Real, not stubbed:** the grammar correction ran on the host's real Apple Foundation Models model through the real `CorrectSource` binding (it takes about 4 s, so there is time to press Stop). The Stop, the cancel by request id, the backend `outcome=cancelled` log line and the "no History row" check are all real.
- **Stubbed results (marked as such below):**
  - the "previous result" in the translate window: a `kai:translate:result` event (object 3, Emit) carrying the real `request_id`, System engine, text "stubbed result: la primera oracion";
  - everything in the screenshot window: it has no way to capture in a server build, so the window's inputs were pushed as `kai:screenshot:ocr` events (object 3, Emit) with a 100x50 PNG data URL: an image with empty text and an id (`stub-ocr-N`) for "OCR running", an image with text and a translation "stubbed result: TEXTO PREVIO" for "earlier result", an error push for the failure state, and a `kai:translate:progress` start event for "translating". The window's own `CancelTranslate(<id>, '')` calls were real, but the ids are unknown to the backend registry, so the backend did not cancel anything (the Go side is covered by T's tests).
- Side effects: the walk turned "Correct grammar and wording" on and off in the temp HOME config only (a throwaway profile, discarded). No account or instance setting outside the temp HOME was touched. History DB in the temp HOME: 0 rows at the end.

## State matrix walked

Reached by loading each page's URL directly. These are separate windows with no in-app nav link, so there is no SPA-nav path; every run is a hard load (the same as the app opening the window) and there is no second path to compare.

### Grammar correction Stop (`translate.html`, real model)
| State / control | Action -> expected -> observed | Result |
|---|---|---|
| idle (zero) | fresh page: only "Translate[disabled]"; no Cancel, no status line. Esc -> nothing: 0 `CancelTranslate` calls, 0 toasts | PASS |
| prior result (stubbed result) | correction off, translate, stubbed System result shown: "stubbed result: la primera oracion" | PASS (stub) |
| correcting, Cancel button | correction on, typed "me and him goes to the store yesterday for buy milk", Translate -> status "Correcting grammar and wording…", buttons "✕ Cancel" and "Translating[disabled]". Click Cancel -> `CancelTranslate("req-mxdhieno-2-s1zma1qs", "")` (the id of the `CorrectSource` call), toast "Cancelled", `correcting` false, source text byte-identical, Translate enabled, 0 `TranslateMulti` calls in the following 7 s (longer than the correction takes), the stubbed previous result still in the result pane (screenshot), no "corrected" note | PASS |
| correcting, Esc | same text, Esc -> `CancelTranslate(<the correction id>, '')`, toast "Cancelled", 0 `TranslateMulti`, source unchanged | PASS |
| correcting, not stopped | let it finish -> `TranslateMulti` sent with "me and him went to the store yesterday to buy milk" (the corrected text), 0 cancel calls | PASS |
| translating after the correction | Esc while the engines run -> `CancelTranslate(<translate request id>, '')`, toast "Cancelled" (existing path unchanged) | PASS |
| error | correction failure (not a cancel) leaves the flow on the text as it came: not producible here (the model answers); unchanged code, covered by T's tests | not walked |
| unavailable | not producible (the model is available on this host) | not walked |
| backend, same run (server log) | `[translate] engine result request=<correction id> engine=apple-foundation-models outcome=cancelled` at INFO for both Stops; `[source switch] skipped by the window reason=correction_cancelled`; the translating-phase cancel logs `outcome=cancelled` plus `[history] skipped ... reason=cancelled`; the correction Stops write no history line; History DB 0 rows | PASS |
| mobile 360px | changed text, Translate -> "Correcting…" status, "✕ Cancel" at x 71..167, y 693..731 (inside the 360x800 viewport), no horizontal overflow (scrollWidth 360 = clientWidth 360). Click Cancel -> toast "Cancelled", `correcting` false, source unchanged, Translate enabled | PASS |
| console | `consoleErrors` empty; `deadComponents` empty, `blockingOverlays` empty on the correcting page | PASS |

### Screenshot window Stop (`screenshot.html`, every input is a stubbed push)
| State / control | Action -> expected -> observed | Result |
|---|---|---|
| idle (zero) | empty-state copy "Press the screenshot shortcut, then drag to select a screen region…", no Cancel; Esc -> 0 cancel calls, 0 toasts | PASS |
| OCR running (stubbed push) | window shows the image, "Recognizing text…" and "✕ Cancel" (`screenshot-ocr-cancel`) | PASS |
| first capture, Cancel button | click -> `CancelTranslate("stub-ocr-1", "")`, toast "Cancelled", pane "Cancelled / Please retry the screenshot translation" (`screenshot-ocr-cancelled`), image kept, no "Recognition failed", Cancel button gone | PASS |
| late push of the cancelled run | a text push with the same id afterwards is not shown ("LATE TEXT" absent) | PASS |
| first capture, Esc | `CancelTranslate("stub-ocr-2", "")`, toast, cancelled pane | PASS |
| earlier result, Esc | earlier result pushed (source "PREVIOUS SOURCE TEXT", card "stubbed result: TEXTO PREVIO"), then a new run with an empty text -> Recognizing; Esc -> `CancelTranslate("stub-ocr-4", "")`, toast "Cancelled", the earlier source text and card are back | PASS |
| earlier result, Cancel button | same via the button: earlier result restored, toast | PASS |
| OCR error (stubbed) | error push -> "Recognition failed / stub ocr failure / retry hint", no Cancel button, not the cancelled pane | PASS |
| translating phase | text pushed + a `kai:translate:progress` start for Google -> a pending card and "✕ Cancel all". Esc -> `CancelTranslate("stub-ocr-7", "")` (one call), **no toast** | FAIL against wireframe A4 (Finding 1) |
| "✕ Cancel all" button, same state | click -> no toast either (probe), so Esc behaves like the button | observation |
| mobile 360px | Recognizing pane: Cancel at x 227..310, y 444..473 (inside the viewport), no horizontal overflow (360/360); click -> toast "Cancelled", state leaves Recognizing | PASS |
| console | no `pageerror`. Two warnings are artefacts of the stubs: `Image load failed` (my hand-made 100x50 PNG is not a valid image) and `Render failed (error state)` (the deliberate stubbed OCR error). `deadComponents` and `blockingOverlays` empty | PASS |

### Not reachable in a server build (hand checks for the 0.7.1 smoke matrix)
- The real screen capture and the native region picker, including the picker's Esc (A3, `ErrCaptureCancelled`, "capture cancelled" log line).
- A real Vision or Tesseract OCR run being stopped: `VNRequest.cancel()` ending a real recognition, the process kill, the Swift token cancel. A real `CancelTranslate` ending a real OCR run in the screenshot window, with no History row and the `outcome=cancelled` line for the OCR engine (the window's call was real here, but the backend had no such request).
- The screenshot window's own native summon and close (`abandonRun` on window close).
- The grammar Stop from a hotkey or auto-arrival (the correction's `autoSwitch` entry): needs the global hotkeys. Only the typed-text Translate entry was walked.
- A real Foundation Models task unwinding on cancel: the correction Stop ended the request and logged `cancelled`, but I cannot see the model's own task from outside.

## Findings

### Finding 1 (wireframe divergence): Esc in the screenshot window's translating phase shows no "Cancelled" toast
- **Page / control:** `screenshot.html`, Esc while engines are pending (the "Cancel all" case).
- **Wireframe A4:** "Same as the existing '✕ Cancel all': every engine still pending is cancelled and reports its cancelled placeholder card, results already in stay, **and the toast 'Cancelled' shows.** NEW: Esc triggers it."
- **Observed:** Esc sends `CancelTranslate(<run id>, '')` and nothing else; no toast. The window's own "✕ Cancel all" button shows no toast either, so Esc matches the existing control, not the wireframe sentence.
- **Repro:** open `screenshot.html`, push an image with text and an id, start an engine (`kai:translate:progress`, phase start) so "✕ Cancel all" appears, press Esc, watch the bottom-centre toast for 1.5 s.
- **F already reported it** as a deviation (handoff-F "Deviations from spec / wireframe"): F kept Cancel all as it was. Hard-load only (there is no SPA path).
- **Fix options for F (either closes it):** make the translating-phase stop (Esc, and ideally Cancel all, so one key and one button agree) show the existing `translate.cancelled` toast; or have the operator amend wireframe A4 to drop the toast. U cannot waive a divergence from the approved target, so it is reported as REWORK. Severity: low, a single missing toast; every behavioural cancel path works.

No other finding. No dead component, blocking overlay or console error on any state.

## Evidence
- Screenshots, in the run's e2e artifact folder `u-screenshots/` (`/Users/andreangelantoni/.cache/aftersight-e2e-0245-0c9742a1fd56/u-screenshots/`, one `shots-*` subfolder each): `grammar-prev-result.png`, `grammar-correcting.png`, `grammar-after-stop.png` (previous result still showing, source unchanged, Translate enabled), `grammar-correcting-360.png`, `shot-recognizing.png`, `shot-cancelled-first.png`, `shot-previous-restored.png`, `shot-recognizing-360.png`. (Some names occur in more than one subfolder: they are from re-runs of the same script; the last-modified one is from the final run.)
- Request ids, toasts and cancel calls are quoted from the intercepted `POST /wails/runtime` bodies and a toast MutationObserver in the table above. The Go side is quoted from the server log (`outcome=cancelled`, `reason=correction_cancelled`, `[history] skipped`).
- Walkthrough script: scratch, removed (not in the tree). `git status` is clean.

## Verdict
**REWORK.** One wireframe divergence (Finding 1, low severity). Every Stop and Esc behavior the brief requires was observed working on the real path where a server build reaches it (the real correction Stop with the real backend cancel, log line and zero History rows) and on stubbed inputs for the screenshot window; console clean; 360px layout fine. F must resolve A4 either way (add the toast, or the operator amends the wireframe) and then T (GREEN) and U re-run. The not-reachable items above are hand checks for the 0.7.1 smoke matrix.
