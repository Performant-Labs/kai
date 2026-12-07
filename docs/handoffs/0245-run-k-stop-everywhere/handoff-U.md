# Handoff-U: Phase 8 (round 2) - Run K: Stop everywhere (#232, #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Issue:** #245 (stories #232, #129; epic #243)
**Handoff-T-green reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-T-green.md (rework round 2)
**Handoff-F reviewed:** docs/handoffs/0245-run-k-stop-everywhere/handoff-F.md (rework round 2)
**Approved wireframe:** docs/handoffs/0245-run-k-stop-everywhere/wireframe.html (handoff-D.md; its approval line is still the unfilled placeholder, so I treated the wireframe as the target, as the pipeline does)

## T precondition
Confirmed: T-green (round 2) returned no blockers (`bash scripts/test-unit.sh` exit 0, 91 frontend files / 1000 tests, every Go package ok, mutation spot-check on the new toast line).

## This round
Round 1 of U returned REWORK for one finding: wireframe A4, Esc in the screenshot window's translating phase showed no "Cancelled" toast. F's round 2 makes `cancelAll()` show the existing `translate.cancelled` toast. I rebuilt `frontend/dist` (it was older than the edit) and the server binary, and re-walked the whole surface, not only A4.

## Wireframe conformance
| Screen / state | Result |
|---|---|
| A1 Recognizing: spinner, "Recognizing text…", ghost "✕ Cancel" under it while OCR runs | Matches (`data-testid=screenshot-ocr-cancel`, text "✕ Cancel"). |
| A1 Esc does nothing when nothing runs (idle window, and a finished result with nothing pending) | Matches (0 `CancelTranslate` calls, 0 toasts). |
| A1 phase table: OCR failed shows "Recognition failed" + reason + retry hint, no Stop | Matches (stubbed OCR error: no Cancel button, no cancelled pane). |
| A2 after Stop with an earlier result: earlier source text and card come back, toast "Cancelled" | Matches (Esc and button). |
| A2 after Stop, first capture: image stays, "Cancelled" / retry hint pane, toast, not worded as an error | Matches (`screenshot-ocr-cancelled`, no "Recognition failed"); a late push of the cancelled run is not shown. |
| A3 capture: no new control | Not reachable in a server build (see "Not reachable"). |
| **A4 Esc in the translating phase = "Cancel all", "and the toast 'Cancelled' shows"** | **Matches now.** Esc sends exactly one `CancelTranslate(<run id>, '')` and the toast "Cancelled" appears (it was absent in the 1.5 s before the key). The "Cancel all" button does the same, so button and Esc agree. The per-engine "Cancel" is unchanged (`CancelTranslate(<run id>, 'google')`, no toast), which A4 does not ask for. Round-1 Finding 1 is closed. |
| B1 Correcting: footer "✕ Cancel" while `correcting`, status line "Correcting grammar and wording…", Translate disabled with its "Translating" label | Matches. |
| B2 After Stop: toast "Cancelled", source exactly as typed, no translation starts, Cancel and status line gone, Translate enabled, previous result untouched | Matches (Cancel button and Esc). |
| B3 Correction finished, not stopped: the flow goes on and translates the corrected text | Matches (`TranslateMulti` carried "me and him went to the store yesterday to buy milk"). |
| B3 off / unavailable: checkbox disabled + tooltip | Not walked: Apple's on-device model is available on this host, so the unavailable state cannot be produced. Unchanged code. |

## Run environment
- Build from the worktree, outputs outside the tree, under the run's build env and process guard: `pnpm --dir frontend build:dev` (refreshes the gitignored `frontend/dist`; it contains `screenshot-ocr-cancel`), then `go build -tags server -o <scratchpad>/u245/kai-server .`. The Swift bridge dylib was already built by T.
- Serve (per `docs/ui-walkthrough.md`): `HOME=<scratchpad>/u245/home WAILS_SERVER_PORT=18245 kai-server` as a background task. Host `localhost:18245`, headless Chromium (Playwright from `/Users/andreangelantoni/Projects/aftersight/node_modules/playwright`, through the release's `u-drive.mjs`). No login. The real `~/.kai` was never read. The server was killed after the walk.
- Pages: `translate.html`, `screenshot.html`.
- **Real, not stubbed:** the grammar correction ran on the host's real Apple Foundation Models model through the real `CorrectSource` binding (about 4 s, so there is time to press Stop). Stop, the cancel by request id, the backend `outcome=cancelled` log line and the History check are real.
- **Stubbed results (marked "stubbed result"):**
  - The translate window's "previous result": two `kai:translate:result` events (Events.Emit through `POST /wails/runtime`) with the real `request_id`, engines `google` and `apple`, `result` "stubbed result: la primera oracion". The window counted 34 characters and showed it, and the request settled.
  - Everything in the screenshot window: a server build cannot capture, so the inputs were pushed as `kai:screenshot:ocr` events with a valid generated 120x60 PNG data URL (an image with empty text and an id for "OCR running"; with text for "earlier result"; with `error` for the failure; a `kai:translate:progress` start event for "translating"). The window's `CancelTranslate(<id>, '')` calls were real, but the ids are unknown to the backend registry, so the backend cancelled nothing there (the Go side is covered by T's tests). In the screenshots taken right after such a Stop, the pending engine card is still drawn for that reason (no backend to answer with a cancelled placeholder): a stub artefact.
- Translate window pair: the walk pinned From = English, To = Spanish (Mexico), because grammar correction does not run for an Auto source (existing behavior, `sourceSwitchFlow.ts`: "an Auto source never gets here"). Without this, my first rerun saw no `CorrectSource` call at all; that was my setup, not a defect.
- Side effects: the walk toggled "Correct grammar and wording" and the language pair in the temp HOME config only (a throwaway profile). The correction checkbox was set back off at the end. No account or instance setting outside the temp HOME was touched. History DB in the temp HOME: 0 rows at the end.

## State matrix walked

Reached by loading each page's URL directly. These are separate windows with no in-app nav link, so there is no SPA-nav path; every run is a hard load, the same as the app opening the window, and there is no second path to compare. Each check was recorded from the intercepted `POST /wails/runtime` bodies (methodID 3553365376 = `CancelTranslate`, 2205934651 = `CorrectSource`, 2013479831 = `TranslateMulti`) and a MutationObserver on the toast element.

### Screenshot window (`screenshot.html`, every input a stubbed push)
| State / control | Action -> expected -> observed | Result |
|---|---|---|
| idle (zero) | empty-state copy "Press the screenshot shortcut, then drag to select a screen region…", no Cancel; Esc -> 0 cancel calls, 0 toasts | PASS |
| OCR running | image, "Recognizing text…", "✕ Cancel" | PASS |
| first capture, Cancel button | `CancelTranslate("stub-ocr-1","")`, toast "Cancelled", cancelled pane, no "Recognition failed"; a late push with the same id ("LATE TEXT") not shown | PASS |
| first capture, Esc | `CancelTranslate("stub-ocr-2","")`, toast, cancelled pane | PASS |
| earlier result, Esc and button | earlier source "PREVIOUS SOURCE TEXT" and card "stubbed result: TEXTO PREVIO" pushed, a new run with empty text starts -> Recognizing; Esc or Cancel -> `CancelTranslate(<the new run id>, '')`, toast, earlier source and card back (both ways) | PASS |
| OCR error (stubbed) | "Recognition failed", the reason, no Cancel button, not the cancelled pane | PASS |
| translating, Esc (wireframe A4) | one `CancelTranslate(<run id>, '')`, toast "Cancelled" (0 toasts before the key) | PASS |
| translating, "✕ Cancel all" button | same: one call, toast | PASS |
| translating, per-engine "Cancel" | `CancelTranslate(<run id>, 'google')`, no toast (unchanged) | PASS |
| finished result, nothing pending | Esc -> no call, no toast | PASS |
| mobile 360x800 | Recognizing: Cancel at x 227..310, y 444..473 (inside), scrollWidth 360 = clientWidth 360; click -> call + toast. Translating: Esc -> toast + one call | PASS |
| console | `consoleErrors` empty, `deadComponents` empty, `blockingOverlays` empty on every collected state | PASS |

### Grammar correction Stop (`translate.html`, real model)
| State / control | Action -> expected -> observed | Result |
|---|---|---|
| idle (zero) | no Cancel button, no status line; Esc -> 0 calls, 0 toasts | PASS |
| prior result (stubbed result) | correction off, translate, stubbed apple and google results -> result pane "stubbed result: la primera oracion", 34 characters; Translate enabled, no Cancel (settled) | PASS (stub) |
| correcting, Cancel button | correction on, typed "me and him goes to the store yesterday for buy milk", Translate -> status "Correcting grammar and wording…", buttons "✕ Cancel" and "Translating"[disabled]. Click Cancel -> `CancelTranslate("req-mxdivre1-2-m8hglsnv", "")` (the id of the `CorrectSource` call), toast "Cancelled", status line gone, source byte-identical, Translate enabled, 0 `TranslateMulti` calls in the following 7 s (longer than the correction takes), the previous result still in the result pane (screenshot `tr-after-stop.png`) | PASS |
| correcting, Esc | same text, Esc -> `CancelTranslate(<the correction id>, '')`, toast, 0 `TranslateMulti` in 7 s, source unchanged | PASS |
| correcting, not stopped | let it finish -> `TranslateMulti` with "me and him went to the store yesterday to buy milk" (corrected), 0 cancel calls | PASS |
| translating after the correction | Esc while the engines run -> `CancelTranslate(<translate request id>, '')`, toast (existing path unchanged) | PASS |
| backend, same run (server log) | `[translate] engine result request=<correction id> engine=apple-foundation-models outcome=cancelled` at INFO for each correction Stop; `[source switch] skipped by the window reason=correction_cancelled`; the translating-phase cancel logs `outcome=cancelled` plus `[history] skipped ... reason=cancelled`; no history line for the correction Stops; History DB `select count(*) from history` = 0 | PASS |
| mobile 360x800 | Translate -> "Correcting…" status, "✕ Cancel" at x 71..167, y 693..731 (inside), no horizontal overflow (360/360); click -> toast, source unchanged | PASS |
| error | a correction failure (not a cancel) leaves the flow on the text as it came: not producible here (the model answers); unchanged code, covered by T's tests | not walked |
| unavailable | not producible (the model is available on this host) | not walked |
| console | `consoleErrors` empty, `deadComponents` empty, `blockingOverlays` empty (correcting, after-stop and 360px states) | PASS |

28 recorded checks, 28 PASS, 0 FAIL in the final run. Two earlier partial runs failed on my own script (wrong stub field name `result`; Auto source, which never corrects), not on the app; they are described above so the setup is reproducible.

### Not reachable in a server build (hand checks for the 0.7.1 smoke matrix)
- The real screen capture and the native region picker, including the picker's Esc (A3, `ErrCaptureCancelled`, the "capture cancelled" log line).
- A real Vision or Tesseract OCR run being stopped: `VNRequest.cancel()` ending a real recognition, the process kill, the Swift token cancel. A real `CancelTranslate` ending a real OCR run in the screenshot window, with no History row and the `outcome=cancelled` line for the OCR engine (the window's call was real here, the backend had no such request).
- The screenshot window's native summon and close (`abandonRun` on window close).
- The grammar Stop from a hotkey or auto-arrival (the correction's `autoSwitch` entry): needs the global hotkeys. Only the typed-text Translate entry was walked.
- A real Foundation Models task unwinding on cancel: the Stop ended the request and logged `cancelled`, but the model's own task is not visible from outside.
- Server log noise `[Hotkey] Failed to register hotkey ... global shortcuts a...` is the server build having no native layer, not this change.

## Findings
None. Round-1 Finding 1 (wireframe A4 toast) is closed: Esc and the "Cancel all" button both show the "Cancelled" toast and send one `CancelTranslate(<run id>, '')`. No dead component, blocking overlay, console error or layout overflow on any state, desktop or 360px. No regression in the other stop paths.

## Evidence
- Screenshots, in the run's e2e artifact folder `/Users/andreangelantoni/.cache/aftersight-e2e-0245-0c9742a1fd56/u-screenshots/` (one `shots-*` subfolder each): `ss-recognizing.png`, `ss-cancelled-first.png`, `ss-previous-restored.png`, `ss-translating-esc-toast.png` (the A4 toast "Cancelled" after Esc), `ss-recognizing-360.png`, `ss-final-360.png`, `tr-correcting.png`, `tr-after-stop.png` (stubbed previous result still showing, source as typed, Translate enabled), `tr-correcting-360.png`. The folder is the run's, and the run removes it.
- Request ids, cancel calls and toasts are quoted from the intercepted `POST /wails/runtime` bodies and the toast observer. The Go side is quoted from the server log (`outcome=cancelled`, `reason=correction_cancelled`, `[history] skipped`) and the History DB count (0).
- Walkthrough and debug scripts: scratch in the session scratchpad, not in the tree. `git status` is clean.

## Verdict
**PASS.** Every affected control behaves on the real path where a server build reaches it (the real correction Stop with the real backend cancel, log line and zero History rows; the screenshot window's Stop and Esc on stubbed inputs), the running UI conforms to the approved wireframe including A4, the console is clean and 360px layout is fine. The items under "Not reachable in a server build" are hand checks for the 0.7.1 smoke matrix.
