
## Phase 7 (Test, GREEN + Tier 2) - T - 2026-12-07
- **Decided:** GREEN, no blocking Tier 2 issue. `bash scripts/test-unit.sh` exits 0: every Go package ok, frontend 91 files and 999 tests pass, release and server-mode scripts pass.
- **Decided:** F was right that `TestServiceHasNoTranslationDeadlineOrTimeoutCopy` was wrong. I changed its expected `WithTimeout` count in `service.go` from 3 to 1 (the 5 s history write), a test-only repair. No production code changed.
- **Assumed:** The Esc exit shape of `screencapture -i` is covered by both branches in `CaptureRegion` (non-zero exit, empty file); the stand-in follows the existing code comment.
- **Hedged:** Real Vision `VNRequest.cancel()`, the Foundation Models task unwind and the real picker Esc are not reachable headlessly; they are hand checks for the 0.7.1 smoke matrix. `pnpm run tsc` through the Homebrew node failed with a missing `libllhttp` dylib (machine state); `tsc` from `frontend/node_modules/.bin` under the nvm node is clean.
- **Evidence:** Three temporary mutations (OCR on `context.Background()`, correction on `context.Background()`, correction answering `unchanged`) each failed the matching test, and production was restored byte for byte from a copy. The production diff was read for `service.go`, `correct.go` and `ocr_tesseract.go`.

## Phase 7 (Anti-duplication gate) - A - 2026-12-07
- **Decided:** PASS. F extended `CancelTranslate`/`requestRegistry`, `runCancellable`/`appleCancelOutcome`, and Swift `TranslateJob`/`TranslateRegistry` (new instances), and copied the `RetranslateWithContext` shape for correction. No parallel path; the old goroutine-and-select in `ocrWithEngine` and `bridgeCorrect` was replaced, not kept.
- **Hedged:** Hand-edited generated Wails bindings (warn); regenerate when the generator is available.

## Phase 8 (UI walkthrough) - U - 2026-12-07
- **Decided:** REWORK, one low-severity wireframe divergence: Esc in the screenshot window's translating phase cancels like "Cancel all" but shows no "Cancelled" toast, which wireframe A4 requires. F had listed it as a deviation. Every other Stop and Esc path passed.
- **Assumed:** The wireframe is the target although handoff-D's approval line is still the unfilled placeholder. If O or the operator amends A4 to drop the toast, the finding closes with no code change.
- **Hedged:** The screenshot window cannot capture or run OCR in a server build, so its states were driven with stubbed `kai:screenshot:ocr` pushes (marked "stubbed result" in handoff-U); the window's `CancelTranslate` calls were real, but the backend had no such request. The picker Esc, real Vision/Tesseract stop and the hotkey correction entry are hand checks for the 0.7.1 smoke matrix.
- **Evidence:** The grammar Stop ran against the host's real Apple on-device model: `CancelTranslate` carried the `CorrectSource` request id, the server log shows `outcome=cancelled` and `reason=correction_cancelled`, History has 0 rows, the source stayed as typed, and no `TranslateMulti` followed. 360px layouts fit; no console errors.

## Phase 6 rework round 2 (Implement) - F - 2026-12-07
- **Decided:** Fixed U's finding 1 in production code, not by asking for a wireframe amendment. `cancelAll()` in `ScreenshotWindow.svelte` now shows the existing `translate.cancelled` toast after it cancels the run. Esc calls `cancelAll()`, so the "Cancel all" button and Esc still behave the same, and both match wireframe A4.
- **Assumed:** Adding the toast to the existing "Cancel all" button is in scope, because U named it as the preferred fix ("ideally Cancel all too") and A4 calls Esc "Same as the existing Cancel all ... and the toast shows". The per-engine Cancel is left without a toast, because A4 covers only the whole run.
- **Hedged:** No authored test asserts the toast on this path; the existing A4 test checks only `CancelTranslate('srv-2', '')`. T may want to add a toast assertion in Phase 7.
- **Evidence:** `bash scripts/test-unit.sh` exits 0 (frontend 999/999), and prettier is clean on the changed file.

## Phase 7 rework round 2 (GREEN) - T - 2026-12-07
- **Decided:** F's `cancelAll()` toast is right and needs no production change. I added the toast coverage F said was missing: the A4 describe in `mountedScreenshotStop.test.ts` now has two tests (Esc and the Cancel all button), each asserting one `CancelTranslate(<run id>, '')` and the "Cancelled" toast. Test only.
- **Assumed:** The per-engine Cancel keeps no toast (A4 covers the whole run), so I pinned nothing for it.
- **Hedged:** Real picker Esc, Vision `VNRequest.cancel()` and the Foundation Models unwind remain hand checks for the 0.7.1 smoke matrix.
- **Evidence:** `bash scripts/test-unit.sh` exit 0 (632 Go ok, frontend 1000/1000). Removing `showToast` from `cancelAll()` made both new tests fail with `no "Cancelled" toast`; production restored byte for byte.

## Phase 7 rework round 2 (Anti-duplication gate) - A - 2026-12-07
- **Decided:** PASS. The delta `6c1c258..30f3255` is one production line group in `ScreenshotWindow.svelte`: `cancelAll()` now shows the existing `translate.cancelled` toast through the existing `showToast`. No new control, key, binding or registry; Esc and the button share `cancelAll()`. Round-1 architecture is unchanged.
- **Assumed:** The per-engine `cancelEngine` correctly stays toast-free (brief and A4 cover the whole run only).
- **Hedged:** Round-1 warns stand (hand-edited generated bindings; large `apple_ocr.swift` move); neither is blocking.

## Phase 8 rework round 2 (UI walkthrough) - U - 2026-12-07
- **Decided:** PASS. Round-1 Finding 1 (wireframe A4) is closed: in the screenshot window, Esc and the "Cancel all" button each send one `CancelTranslate(<run id>, '')` and show the "Cancelled" toast. I re-walked the whole surface (screenshot window Stop/Esc in every state, grammar correction Stop/Esc with the real model, 360px), 28 checks, all PASS, console clean.
- **Assumed:** The walk pins From = English and To = Spanish (Mexico) in the translate window, because correction does not run for an Auto source (existing behavior). The screenshot window's inputs are stubbed pushes (a server build cannot capture); the backend does not know those ids, so the Go side of those cancels is T's tests.
- **Hedged:** Real picker Esc, a real Vision/Tesseract OCR stop, the hotkey-entry correction Stop and the Foundation Models unwind are not reachable in a server build and stay hand checks for the 0.7.1 smoke matrix.
- **Evidence:** `handoff-U.md` (state matrix, request ids, server log lines, History count 0, screenshots in the run's `u-screenshots/` folder).
