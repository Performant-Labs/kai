//go:build darwin

package execkey

import (
	"log/slog"
	"strings"
	"time"

	"cnb.cool/dtapp/kai/internal/doublecopy"
	"cnb.cool/dtapp/kai/internal/i18n"
	"github.com/go-vgo/robotgo"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// copySeams are the macOS capture's own seams (issue #176), embedded in ExecKeyController. Nil
// means the real one: postKey marks Kai's own copy and taps the key on the main thread
// (defaultPostKey); changeCount is the pasteboard change count of doublecopy.NewPlatformSource
// (0 when unknown). Other platforms embed an empty copySeams (copy_other.go).
type copySeams struct {
	postKey     func(key string, modifiers []string) error
	changeCount func() int64
}

// pasteboardChangeCount reads the pasteboard change count through the changeCount seam. The real
// reader is doublecopy's (no second pasteboard bridge); it returns 0 when the count is unknown.
func (e *ExecKeyController) pasteboardChangeCount() int64 {
	if e.changeCount != nil {
		return e.changeCount()
	}
	_, pb := doublecopy.NewPlatformSource(nil)
	return pb.ChangeCount()
}

// pollCopiedText is pollClipboardText gated on the pasteboard change count (issue #176). base is
// the count read right before the copy key was posted; a read is the copy only once the count has
// moved past base (something wrote the pasteboard after the key) and the text is non-empty and
// different from stale. Same interval and timeout as pollClipboardText, one loop.
//
// It returns the copied text, or "" and leftover: whatever the clipboard held when the poll gave
// up. A non-empty leftover is a stale copy (the caller reports ErrStaleClipboard and logs its
// length only, never the text); an empty one is an empty selection.
//
// An unknown base (<= 0: the Swift bridge is not loaded, which main.go treats as non-fatal) keeps
// the text-only check of pollClipboardText, with no leftover, so a missing dylib changes nothing.
func pollCopiedText(read func() string, stale string, count func() int64, base int64) (text, leftover string) {
	if base <= 0 {
		return pollClipboardText(read, stale), ""
	}
	deadline := time.Now().Add(pollClipboardTimeout)
	for {
		// The count is read before the text, so a write landing between the two reads is at worst
		// seen one tick later, never text taken as arrived on a count that had not moved.
		moved := count() > base
		current := read()
		if moved && current != "" && current != stale {
			return current, ""
		}
		if time.Now().After(deadline) {
			return "", current
		}
		time.Sleep(pollClipboardInterval)
	}
}

// parseHotkey parses the user-configured hotkey string into the (key, modifiers) that
// robotgo.KeyTap needs, on macOS.
// macOS-specific aliases: Cmd/Command → "cmd", Option → "alt".
func parseHotkey(s string) (key string, modifiers []string) {
	for part := range strings.SplitSeq(s, "+") {
		p := strings.TrimSpace(part)
		switch strings.ToLower(p) {
		case "cmd", "command":
			modifiers = append(modifiers, "cmd")
		case "ctrl", "control":
			modifiers = append(modifiers, "ctrl")
		case "shift":
			modifiers = append(modifiers, "shift")
		case "alt", "option":
			modifiers = append(modifiers, "alt")
		default:
			key = strings.ToLower(p)
		}
	}
	return key, modifiers
}

// copySelection performs, on behalf of the user, the key configured in ExecKeyConfig.Copy on
// macOS, writing the target app's selection into the clipboard, and returns the clipboard
// text.
//
// With fallback=true: if the custom copy key fails (parse failure / injection failure /
// empty or stale clipboard), it automatically retries once with the system default copy key
// (Cmd+C) — i.e. "fall back to the system-native copy key when the custom key didn't take effect".
// CopySelection passes true here when fallback is enabled (the method itself
// protects/restores the user's clipboard).
//
// Issue #176: when no round got the selection and at least one round found the copy did not
// arrive with other text on the clipboard, the result is ("", ErrStaleClipboard), never that text.
//
// Key constraint: robotgo.KeyTap goes through CGEvent and must run on the main thread,
// otherwise SIGTRAP. Wails3's GlobalShortcut callback runs on its own goroutine (not the
// main thread), so the key is posted through postCopyKey, whose real default dispatches the
// KeyTap back to the main thread (application.InvokeSyncWithError).
// sleep + readClipboard still run on the current goroutine.
func (e *ExecKeyController) copySelection(fallback bool) (string, error) {
	hotkey := e.settingsSvc.Get().ExecKeys.Copy.Key
	text, err := e.copyWithHotkey(hotkey)

	// Fallback: the custom key got nothing; retry once with the system default copy key
	// (Cmd+C).
	if fallback && text == "" {
		e.log.Warn(i18n.T("log.copykey_fallback_default"),
			slog.String(i18n.T("log.field_customkey"), hotkey),
		)
		var defaultErr error
		text, defaultErr = e.copyDefaultKey()
		if text != "" {
			return text, nil
		}
		if err == nil {
			err = defaultErr
		}
	}
	return text, err
}

// postCopyKey posts key+modifiers through the postKey seam (nil: defaultPostKey).
func (e *ExecKeyController) postCopyKey(key string, modifiers []string) error {
	if e.postKey != nil {
		return e.postKey(key, modifiers)
	}
	return defaultPostKey(key, modifiers)
}

// defaultPostKey is the real key post: it marks Kai's own copy for the double-copy listener, then
// taps the key on the main thread. Every key this package posts goes through here, so the mark is
// directly before the one tap (TestEveryOwnKeyTapIsMarkedFirst).
func defaultPostKey(key string, modifiers []string) error {
	mods := make([]any, len(modifiers))
	for i, m := range modifiers {
		mods[i] = m
	}
	doublecopy.MarkOwnCopy() // Kai's own Cmd+C is not the user's double press (issue #199)
	return application.InvokeSyncWithError(func() error {
		return robotgo.KeyTap(key, mods...)
	})
}

// postAndPoll is one copy round: it snapshots the clipboard text and the pasteboard change count,
// posts the key, then polls for the copy (pollCopiedText). It returns the copied text, or "" and
// the leftover (non-empty: the copy did not arrive and other text is on the clipboard), or the key
// post's own error, which the caller logs in its own words.
func (e *ExecKeyController) postAndPoll(key string, modifiers []string) (text, leftover string, err error) {
	// Snapshot the clipboard and the change count right before injecting the key, so the poll can
	// tell a copy that arrived from text that was already sitting there (see pollCopiedText).
	before := e.clipboardText()
	base := e.pasteboardChangeCount()
	if err := e.postCopyKey(key, modifiers); err != nil {
		return "", "", err
	}
	text, leftover = pollCopiedText(e.clipboardText, before, e.pasteboardChangeCount, base)
	return text, leftover, nil
}

// staleCopy logs a round whose copy did not arrive while the clipboard held leftover, and returns
// ErrStaleClipboard. It logs the length only, never the text (issue #11), at Warn so the line
// reaches kai.log for the hand check.
func (e *ExecKeyController) staleCopy(leftover string) error {
	e.log.Warn(i18n.T("log.copykey_stale_clipboard"),
		slog.Int(i18n.T("log.field_length"), len(leftover)),
	)
	return ErrStaleClipboard
}

// copyDefaultKey presses the system default copy key Cmd+C directly, without string parsing.
// Used only as the Fallback path: when the custom copy key didn't take effect, fall back to
// the system-native copy key.
func (e *ExecKeyController) copyDefaultKey() (string, error) {
	text, leftover, err := e.postAndPoll("c", []string{"cmd"})
	if err != nil {
		e.log.Warn(i18n.T("log.copykey_default_send_failed"),
			slog.Any("error", err),
		)
		return "", nil
	}
	e.log.Debug(i18n.T("log.copykey_exec_default_done"))
	if leftover != "" {
		return "", e.staleCopy(leftover)
	}
	if text == "" {
		e.log.Warn(i18n.T("log.copykey_default_empty"))
	}
	return text, nil
}

// copyWithHotkey performs one "simulated copy + read clipboard" round with the given hotkey
// string.
// Any failure along the way (parse failure / injection failure / empty clipboard) returns an
// empty string; a copy that did not arrive with other text on the clipboard also returns
// ErrStaleClipboard. The caller decides whether to fall back.
func (e *ExecKeyController) copyWithHotkey(hotkey string) (string, error) {
	if strings.TrimSpace(hotkey) == "" {
		return "", nil
	}

	key, modifiers := parseHotkey(hotkey)
	if key == "" {
		e.log.Warn(i18n.T("log.copykey_parse_hotkey_failed"),
			slog.String(i18n.T("log.field_key"), hotkey),
		)
		return "", nil
	}

	e.log.Debug(i18n.T("log.copykey_invoke_parse"),
		slog.String(i18n.T("log.field_key"), hotkey),
		slog.String("key", key),
		slog.Any("modifiers", modifiers),
	)
	text, leftover, err := e.postAndPoll(key, modifiers)
	if err != nil {
		e.log.Warn(i18n.T("log.copykey_send_combo_failed"),
			slog.String(i18n.T("log.field_key"), hotkey),
			slog.Any("error", err),
		)
		return "", nil
	}
	e.log.Debug(i18n.T("log.copykey_exec_hotkey_done"),
		slog.String(i18n.T("log.field_key"), hotkey),
	)
	if leftover != "" {
		return "", e.staleCopy(leftover)
	}
	if text == "" {
		e.log.Warn(i18n.T("log.copykey_send_combo_empty"),
			slog.String(i18n.T("log.field_key"), hotkey),
		)
	}
	return text, nil
}
