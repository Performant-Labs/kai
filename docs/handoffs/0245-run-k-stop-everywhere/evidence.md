# Evidence: Run K (#245), facts in unchanged code the change relies on

## F (Phase 6)

- **Fact:** `CancelTranslate(id, "")` cancels a registry request by its own context even when no engine has been started on it yet. A screenshot run is in that state while its OCR runs, so the OCR engine sees the cancel through `ar.ctx`.
  **Source:** `internal/translate/requests.go:208-211`
  **Verbatim excerpt:**
  > 	if engine == "" {
  > 		rr.mu.Unlock()
  > 		ar.cancel(errUserCancelled)
  > 		return true

- **Fact:** a screenshot run that ends before translating (a cancelled OCR) leaves the registry through `release`, which `ScreenshotTranslate` already defers. Once `start` has sealed the request, release does nothing.
  **Source:** `internal/translate/requests.go:172-182`
  **Verbatim excerpt:**
  > func (rr *requestRegistry) release(ar *activeRequest) {
  > 	rr.mu.Lock()
  > 	if ar.sealed {
  > 		rr.mu.Unlock()
  > 		return
  > 	}
  > 	ar.sealed = true
  > 	rr.removeLocked(ar)
  > 	rr.mu.Unlock()
  > 	ar.cancel(errRequestDone)
  > }

- **Fact:** the result line writer logs a cancelled outcome at Info for a request that is not automatic, the same level a cancelled text translation uses. The capture cancel (`logEngineResult(captureRunName, newRequestID(), false, ...)`) and `logEngineEnded` both go through it.
  **Source:** `internal/translate/activity_log.go:82-87`, `internal/translate/activity_log.go:106-114`
  **Verbatim excerpt:**
  > func activityLevel(auto bool) slog.Level {
  > 	if auto {
  > 		return slog.LevelDebug
  > 	}
  > 	return slog.LevelInfo
  > }

  > func logEngineResult(engineName, requestID string, auto bool, out engineOutcome) {
  > 	level := activityLevel(auto)
  > 	attrs := []any{"request", requestID, "engine", engineName}
  > 	switch out.kind {
  > 	case outcomeSuperseded:
  > 		level = slog.LevelDebug
  > 		attrs = append(attrs, "outcome", "superseded")
  > 	case outcomeCancelled:
  > 		attrs = append(attrs, "outcome", "cancelled")

- **Fact:** the screenshot hotkey logs any error `ScreenshotTranslate` returns at Error. That is why a picker Esc and a stopped OCR return `(nil, nil)` and not a sentinel error.
  **Source:** `internal/hotkey/manager.go:334-337`
  **Verbatim excerpt:**
  > 	if err := h.screenshotTranslate(); err != nil {
  > 		h.log.Error(i18n.T("log.hotkey_screenshot_failed"), slog.Any(i18n.T("log.field_error"), err))
  > 		return
  > 	}

- **Fact:** `runCancellable` never calls the bridge when ctx has already ended, and it returns the ctx's cause. The new Vision and corrector calls rely on this to return the cause without making the call.
  **Source:** `internal/engine/apple_cancel.go:43-45`
  **Verbatim excerpt:**
  > 	if ctx.Err() != nil {
  > 		return nil, context.Cause(ctx)
  > 	}

- **Fact:** a bridge `cancelled` payload becomes the ctx's cause only when ctx has ended. Otherwise it is not handled, and the payload goes down the ordinary failure path. Vision's `Recognize` and the corrector's `parseCorrectionUnder` decide through this function.
  **Source:** `internal/engine/apple_cancel.go:92-94`
  **Verbatim excerpt:**
  > 	if code == swiftbridge.BridgeErrCancelled && ctx.Err() != nil {
  > 		return context.Cause(ctx), true
  > 	}

- **Fact:** the Swift registry that `apple_ocr.swift` and `apple_correct.swift` now instantiate (`ocrRegistry`, `correctRegistry`) answers a call whose cancel arrived first with nil. Token 0 (the old `kai_ocr` / `kai_correct` entries) registers nothing and so cannot be cancelled.
  **Source:** `pkg/swiftbridge/internal/swift/apple_translate.swift:119-129`
  **Verbatim excerpt:**
  >   func begin(_ token: Int64) -> TranslateJob? {
  >     lock.lock()
  >     defer { lock.unlock() }
  >     if token > 0, let i = tombstones.firstIndex(of: token) {
  >       tombstones.remove(at: i)
  >       return nil
  >     }
  >     let job = TranslateJob()
  >     if token > 0 { jobs[token] = job }
  >     return job
  >   }

- **Fact:** a cancel that lands between the job's creation and the Task's creation still cancels the Task once it is attached, so neither new entry can miss a cancel.
  **Source:** `pkg/swiftbridge/internal/swift/apple_translate.swift:61-67`
  **Verbatim excerpt:**
  >   func attach(_ newTask: Task<Void, Never>) {
  >     lock.lock()
  >     let alreadyCancelled = cancelled
  >     task = newTask
  >     lock.unlock()
  >     if alreadyCancelled { newTask.cancel() }
  >   }
