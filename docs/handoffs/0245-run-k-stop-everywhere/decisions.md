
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
