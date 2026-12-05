# Evidence: run 0215 (#176)

- **Fact:** the real change-count default (`doublecopy.NewPlatformSource(nil)`) builds a `darwinPasteboard` whose `readText` is nil; `ChangeCount` does not use `readText`.
  **Source:** `internal/doublecopy/platform_darwin.go:35-37`
  **Verbatim excerpt:**
  > func NewPlatformSource(readText func() string) (Source, Pasteboard) {
  > 	return darwinSource{}, darwinPasteboard{readText}
  > }

- **Fact:** the real change count is 0 when the Swift bridge is not ready (the error is dropped and the zero `wirePasteboard` is returned), which is why an unknown base (`<= 0`) keeps the text-only check.
  **Source:** `internal/doublecopy/platform_darwin.go:119-123`, `:132`
  **Verbatim excerpt:**
  > func (darwinPasteboard) info() (wirePasteboard, error) {
  > 	var p wirePasteboard
  > 	if !bridgeReady() {
  > 		return p, errors.New("bridge unavailable")
  > 	}
  >
  > func (p darwinPasteboard) ChangeCount() int64 { i, _ := p.info(); return i.Count }

- **Fact:** a bridge that fails to load is non-fatal, so a 0 change count is a production state, not only a test state.
  **Source:** `main.go:157-161`
  **Verbatim excerpt:**
  > 	// Load failure is not fatal (logged only): function variables with missing symbols stay nil
  > 	// and error out inside their package when called, so the app still compiles and starts its
  > 	// remaining features on non-macOS or when the dylib is missing.
  > 	if err := swiftbridge.Init(""); err != nil {

- **Fact:** in `triggerCopyKey`, any error other than `ErrAccessibilityMissing` falls through to the length-only log and `emitCopyKeyOutcome(emitter, sel)` with `sel == ""`, so `ErrStaleClipboard` needs no change in `internal/hotkey`.
  **Source:** `internal/hotkey/manager.go:258-265`
  **Verbatim excerpt:**
  > 	// Issue #11: never log the captured text itself — only its length. What a user selects or
  > 	// copies can be a password or a private message, and kai.log gets pasted into issues.
  > 	h.log.Info(i18n.T("log.hotkey_read_clipboard"), slog.String(i18n.T("log.field_source"), i18n.T("log.source_copy_key")), slog.Int(i18n.T("log.field_length"), len(sel)))
  > 	w.Show()
  > 	w.Focus()
  > 	if emitter != nil {
  > 		emitCopyKeyOutcome(emitter, sel)

- **Fact:** an empty selection maps to `EventCopyKeyFailed` with no payload (the existing failure toast).
  **Source:** `internal/hotkey/manager.go:308-313`
  **Verbatim excerpt:**
  > func copyKeyOutcome(sel string) (event string, args []any) {
  > 	if sel != "" {
  > 		return events.EventInputFill, []any{sel}
  > 	}
  > 	return events.EventCopyKeyFailed, nil
  > }
