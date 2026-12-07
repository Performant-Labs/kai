
## Phase 7 (Test, GREEN + Tier 2) - T - 2026-12-07
- **Decided:** GREEN, no blocking Tier 2 issue. `bash scripts/test-unit.sh` exits 0: every Go package ok, frontend 91 files and 999 tests pass, release and server-mode scripts pass.
- **Decided:** F was right that `TestServiceHasNoTranslationDeadlineOrTimeoutCopy` was wrong. I changed its expected `WithTimeout` count in `service.go` from 3 to 1 (the 5 s history write), a test-only repair. No production code changed.
- **Assumed:** The Esc exit shape of `screencapture -i` is covered by both branches in `CaptureRegion` (non-zero exit, empty file); the stand-in follows the existing code comment.
- **Hedged:** Real Vision `VNRequest.cancel()`, the Foundation Models task unwind and the real picker Esc are not reachable headlessly; they are hand checks for the 0.7.1 smoke matrix. `pnpm run tsc` through the Homebrew node failed with a missing `libllhttp` dylib (machine state); `tsc` from `frontend/node_modules/.bin` under the nvm node is clean.
- **Evidence:** Three temporary mutations (OCR on `context.Background()`, correction on `context.Background()`, correction answering `unchanged`) each failed the matching test, and production was restored byte for byte from a copy. The production diff was read for `service.go`, `correct.go` and `ocr_tesseract.go`.

## Phase 7 (Anti-duplication gate) - A - 2026-12-07
- **Decided:** PASS. F extended `CancelTranslate`/`requestRegistry`, `runCancellable`/`appleCancelOutcome`, and Swift `TranslateJob`/`TranslateRegistry` (new instances), and copied the `RetranslateWithContext` shape for correction. No parallel path; the old goroutine-and-select in `ocrWithEngine` and `bridgeCorrect` was replaced, not kept.
- **Hedged:** Hand-edited generated Wails bindings (warn); regenerate when the generator is available.
