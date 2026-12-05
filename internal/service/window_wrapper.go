package service

import (
	"log/slog"

	kevents "cnb.cool/dtapp/kai/internal/events"
	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// WindowWrapper is a thin adapter: responsible for summoning each window (main window /
// settings window).
// Window handles are looked up on demand via the app reference, avoiding stale window
// instances.
// Only exposes the RPCs the frontend needs — none of the wails lifecycle trio.
type WindowWrapper struct {
	app *application.App
}

// NewWindowWrapper constructs the window Wrapper. app may be injected via SetApp once ready.
func NewWindowWrapper(app *application.App) *WindowWrapper {
	return &WindowWrapper{app: app}
}

// SetApp injects the app once it is ready.
func (w *WindowWrapper) SetApp(app *application.App) {
	w.app = app
}

func (w *WindowWrapper) translateWindow() application.Window {
	if w.app == nil {
		return nil
	}
	win, ok := w.app.Window.GetByName(model.WindowTranslate)
	if !ok {
		slog.Error(i18n.T("log.window_handle_failed"), slog.String("window", model.WindowTranslate))
		return nil
	}
	return win
}

func (w *WindowWrapper) settingsWindow() application.Window {
	if w.app == nil {
		return nil
	}
	win, ok := w.app.Window.GetByName(model.WindowSettings)
	if !ok {
		slog.Error(i18n.T("log.window_handle_failed"), slog.String("window", model.WindowSettings))
		return nil
	}
	return win
}

// screenshotWindow fetches the screenshot translate window handle by name (same style as
// translateWindow/settingsWindow).
func (w *WindowWrapper) screenshotWindow() application.Window {
	if w.app == nil {
		return nil
	}
	win, ok := w.app.Window.GetByName(model.WindowScreenshot)
	if !ok {
		slog.Error(i18n.T("log.window_handle_failed"), slog.String("window", model.WindowScreenshot))
		return nil
	}
	return win
}

// historyWindow fetches the history screen's window handle by name (same style as the
// others; issue #60).
func (w *WindowWrapper) historyWindow() application.Window {
	if w.app == nil {
		return nil
	}
	win, ok := w.app.Window.GetByName(model.WindowHistory)
	if !ok {
		slog.Error(i18n.T("log.window_handle_failed"), slog.String("window", model.WindowHistory))
		return nil
	}
	return win
}

// showAndFocus summons and ensures the window is really visible.
// Note: Wails v3 lazily creates the webview implementation (impl) for Hidden windows.
// On the first Show() call, if impl is still nil, the underlying layer only triggers Run()
// to create the webview and does NOT actually show — the first hotkey invocation shows
// nothing and a second press is needed.
// Hence two consecutive Show() calls: the first triggers Run() to build the impl, the second
// actually shows now that the impl is ready.
func showAndFocus(win application.Window) {
	if win == nil {
		return
	}
	win.Show()
	win.Show()
	win.Focus()
}

// ShowTranslateWindow summons the translate window
func (w *WindowWrapper) ShowTranslateWindow() {
	showAndFocus(w.translateWindow())
}

// windowToggler is the slice of application.Window that ToggleTranslateWindow drives, so the
// toggle can be exercised with a fake window and no running Wails app.
type windowToggler interface {
	IsVisible() bool
	Hide() application.Window
}

// ToggleTranslateWindow is the tray-click toggle for the translate window (issue #69): hide it
// when it is visible, otherwise summon it through show.
//
// show MUST be WindowWrapper.ShowTranslateWindow (i.e. showAndFocus), never a bare Show().Focus().
// The translate window is created hidden, so Wails builds its webview lazily and a lone Show()
// only builds it without displaying anything — the first tray click after launch would do nothing.
//
// The hide branch is a bare Hide(). It does not emit EventWindowClosing (only the red X does), so
// text typed into the window survives a tray hide. Nothing here reads the clipboard or the
// selection: a tray click captures nothing, that stays with the input hotkey (TriggerInput).
//
// It is a package-level func rather than a WindowWrapper method so Wails generates no frontend
// binding for it.
func ToggleTranslateWindow(win windowToggler, show func()) {
	if win.IsVisible() {
		win.Hide()
		return
	}
	show()
}

// levelWindow is the slice of application.Window that LowerForSettings drives, so it can be
// exercised with a fake window and no running Wails app.
type levelWindow interface {
	IsVisible() bool
	SetAlwaysOnTop(b bool) application.Window
}

// LowerForSettings drops a visible, possibly pinned (always-on-top) window to the normal level so a
// Settings window opened next is not hidden behind it (issue #69: the pinned translate window
// covered a freshly opened Settings). A hidden window is left alone: it is not in the way, and its
// own pin is re-applied when it is next shown.
//
// The pin preference lives in the frontend (Wails has no getter for the always-on-top state), so
// restoring it is the frontend's job: the Settings close hook broadcasts EventWindowClosing with
// the Settings window name and the translate window re-applies its pin.
//
// A package-level func rather than a WindowWrapper method so Wails generates no frontend binding.
func LowerForSettings(win levelWindow) {
	if win == nil || !win.IsVisible() {
		return
	}
	win.SetAlwaysOnTop(false)
}

// hideWindow is the slice of application.Window that HideTranslateWindow drives, so the close
// policy can be exercised with a fake window and no running Wails app (the windowToggler /
// levelWindow shape).
type hideWindow interface {
	Hide() application.Window
}

// HideTranslateWindow is the translate window's close policy (issue #112): broadcast
// kevents.EventWindowClosing with model.WindowTranslate, then Hide. Both close entry points —
// main.go's WindowClosing hook (event.Cancel() + this rule) and its Cmd+W key binding (this
// rule directly) — delegate here, so the frontend's close cleanup, which filters
// EventWindowClosing by window name (pending history commit #57; the retained session's
// cancel/settle #81/#109), runs on EVERY close path, not only the native red X. A bare Hide()
// here would silently drop that cleanup on the Cmd+W path (handoff-A Finding 2's ruling).
//
// Hide, never Destroy/Close: destruction is permanent for this app (the GetByName lookups
// above never recreate a window), while a hidden window is summonable again by the tray
// toggle and the input hotkey. The tray toggle's own bare Hide (ToggleTranslateWindow) stays
// deliberately broadcast-free — a tray click is not a close, and text typed in the window
// must survive it.
//
// emit has wails' app.Event.Emit signature minus its bool return (Emit(name string, data
// ...any) bool), so main.go wraps it in the emitForCloseRule adapter — Go has no implicit
// conversion between the two shapes. A nil win (the lookup found nothing) is a no-op — no
// window, no close, no broadcast — the LowerForSettings nil-guard shape.
//
// A package-level func rather than a WindowWrapper method so Wails generates no frontend
// binding for it.
func HideTranslateWindow(win hideWindow, emit func(name string, data ...any)) {
	if win == nil {
		return
	}
	emit(kevents.EventWindowClosing, model.WindowTranslate)
	win.Hide()
}

// ShowSettings opens settings, in front of a pinned translate window.
func (w *WindowWrapper) ShowSettings() {
	if tw := w.translateWindow(); tw != nil {
		LowerForSettings(tw)
	}
	showAndFocus(w.settingsWindow())
}

// ShowHistory opens the history screen (issue #60), in front of a pinned translate window —
// the same levelling ShowSettings applies, so the history window is not hidden behind the
// (default-pinned, issue #39) translate window. The translate window keeps running whatever
// request it has; only its always-on-top level drops, and its close-side counterpart (the
// EventWindowClosing broadcast in main.go) re-applies the pin when the history window closes.
// The levelling rule itself lives in showHistory, so it is testable without a running app.
// Opening History is one of the user actions kai.log records (issue #128).
func (w *WindowWrapper) ShowHistory() {
	slog.Info(i18n.T("log.user_action"), "action", "history_opened")
	showHistory(w.translateWindow(), func() { showAndFocus(w.historyWindow()) })
}

// showHistory is ShowHistory's rule (issue #60), split from the app's window lookups so it
// can be exercised with a fake window, exactly the shape of ToggleTranslateWindow: a visible
// translate window is lowered first (LowerForSettings, issue #69's rule for a pinned window
// not covering the newly opened one), then show summons the history window (the wrapper
// passes showAndFocus, which a lazily built webview needs). A package-level func rather than
// a WindowWrapper method so Wails generates no frontend binding for it.
func showHistory(translate levelWindow, show func()) {
	LowerForSettings(translate)
	show()
}

// ShowScreenshotWindow summons the screenshot translate window (symmetric with
// ShowTranslateWindow).
// Note: main.go's EventWindowShow('screenshot') still goes through the standalone
// showScreenshotWindow() package-level function; it can later be migrated here uniformly so
// all window summons choke-point through WindowWrapper.
func (w *WindowWrapper) ShowScreenshotWindow() {
	showAndFocus(w.screenshotWindow())
}

// setWindowNotRestorable defaults to the real SetWindowNotRestorable (darwin: purego/objc
// setRestorable:NO; non-darwin: no-op) — package-level and swappable so tests can inject a
// fake without a real Wails/AppKit window (application.Window has unexported methods and
// cannot be faked directly; see window_restoration_test.go).
var setWindowNotRestorable = SetWindowNotRestorable

// DisableRestoration opts win out of macOS's Secure State Restoration ("Resume", issue #163):
// see docs/handoffs/163-brief.md. Must be called after the window's native handle exists
// (win.NativeWindow() is non-nil only once WebviewWindow.Run() has executed) — wire it to
// events.Common.WindowRuntimeReady, never at window-creation time, or it silently no-ops.
func (w *WindowWrapper) DisableRestoration(win application.Window) {
	disableRestoration(win, setWindowNotRestorable)
}

// setWindowWebViewBackground defaults to the real SetWindowWebViewBackground (darwin: Swift bridge;
// elsewhere a no-op). A package var so tests can swap it.
var setWindowWebViewBackground = SetWindowWebViewBackground

// ApplyWebViewBackground makes win's web view draw no background of its own and sets the colour behind
// the page (issue #22), so a hidden window shown again does not flash white. Call it on the main
// thread (wrap in application.InvokeAsync), once the native window exists and again whenever the theme
// changes. A no-op where there is no native window.
func (w *WindowWrapper) ApplyWebViewBackground(win application.Window, r, g, b uint8) {
	applyWebViewBackground(win, r, g, b, setWindowWebViewBackground)
}

// setWindowAppearance defaults to the real SetWindowAppearance (darwin: Swift bridge; elsewhere a
// no-op). A package var so tests can swap it.
var setWindowAppearance = SetWindowAppearance

// ApplyWindowAppearance makes win's title bar (window chrome) follow the theme (issue #8): Wails
// sets a window's appearance only at creation, from the theme resolved at launch, so the title bar
// kept the launch-time colour after a theme change. Call it on the main thread (wrap in
// application.InvokeAsync), once the native window exists and again whenever the theme changes. A
// no-op where there is no native window.
func (w *WindowWrapper) ApplyWindowAppearance(win application.Window, dark bool) {
	applyWindowAppearance(win, dark, setWindowAppearance)
}
