//go:build darwin

package execkey

// Issue #176: Alt-A in WhatsApp translated old clipboard text instead of the highlighted text.
// The rule these tests pin: the copy key never hands back text that the copy did not put there.
// "Did the copy arrive" is decided by the pasteboard change count, read after CopySelection's
// step-2 clear and right before the key is posted: when the count has not moved, nothing was
// written, so text still sitting on the clipboard is old text. That case is reported as
// ErrStaleClipboard (the toast path), logged with its length only (issue #11), and the user's
// clipboard is still restored. An unknown count (0, the Swift bridge is not loaded) keeps the
// text check alone, so a missing dylib does not turn every Alt-A into a failure.
//
// The whole backup / clear / copy / restore sequence runs for real here (copyAndRestore,
// copySelection, copyWithHotkey, copyDefaultKey, the poll); only the edges are fakes, through the
// nil-means-real seams on ExecKeyController: clipboard read, clipboard write, posting a key, and
// the pasteboard change count. The fake pasteboard below behaves like NSPasteboard (every write
// replaces the text and bumps the count) unless a test says otherwise.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"testing"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/settings"
	"cnb.cool/dtapp/kai/internal/testsupport"
)

// fakePasteboard stands in for the system clipboard and the target app.
type fakePasteboard struct {
	text  string
	count int64
	// ops records every write and every posted key, in order (reads are not recorded: the poll
	// makes many of them).
	ops []string
	// onWrite is what a write does. Nil: NSPasteboard semantics (text replaced, count bumped).
	onWrite func(p *fakePasteboard, s string)
	// onPost is what the target app does when a copy key reaches it. Nil: nothing (the copy
	// never arrives).
	onPost func(p *fakePasteboard)
	// unknownCount makes the change count read 0, as darwinPasteboard does when the bridge is
	// not loaded.
	unknownCount bool
}

func (p *fakePasteboard) read() string { return p.text }

func (p *fakePasteboard) write(s string) error {
	p.ops = append(p.ops, fmt.Sprintf("write %q", s))
	if p.onWrite != nil {
		p.onWrite(p, s)
		return nil
	}
	p.text = s
	p.count++
	return nil
}

func (p *fakePasteboard) post(key string, modifiers []string) error {
	p.ops = append(p.ops, fmt.Sprintf("post %s %v", key, modifiers))
	if p.onPost != nil {
		p.onPost(p)
	}
	return nil
}

func (p *fakePasteboard) changeCount() int64 {
	if p.unknownCount {
		return 0
	}
	return p.count
}

// appCopies is a target app whose copy handler writes sel to the pasteboard (a real write: the
// count moves).
func appCopies(sel string) func(p *fakePasteboard) {
	return func(p *fakePasteboard) { p.text = sel; p.count++ }
}

// recordedLog is one captured slog record with its attributes flattened.
type recordedLog struct {
	level slog.Level
	msg   string
	attrs map[string]slog.Value
}

// logRecorder is a slog.Handler that keeps every record, at every level.
type logRecorder struct {
	mu   sync.Mutex
	recs []recordedLog
}

func (r *logRecorder) Enabled(context.Context, slog.Level) bool { return true }
func (r *logRecorder) WithAttrs([]slog.Attr) slog.Handler       { return r }
func (r *logRecorder) WithGroup(string) slog.Handler            { return r }
func (r *logRecorder) Handle(_ context.Context, rec slog.Record) error {
	attrs := map[string]slog.Value{}
	rec.Attrs(func(a slog.Attr) bool { attrs[a.Key] = a.Value.Resolve(); return true })
	r.mu.Lock()
	defer r.mu.Unlock()
	r.recs = append(r.recs, recordedLog{level: rec.Level, msg: rec.Message, attrs: attrs})
	return nil
}

func (r *logRecorder) withMessage(msg string) []recordedLog {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []recordedLog
	for _, rec := range r.recs {
		if rec.msg == msg {
			out = append(out, rec)
		}
	}
	return out
}

// assertNeverLogged fails when s appears in any record's message or attribute (issue #11).
func (r *logRecorder) assertNeverLogged(t *testing.T, s string) {
	t.Helper()
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, rec := range r.recs {
		if strings.Contains(rec.msg, s) {
			t.Fatalf("a log message carries the clipboard text (issue #11): %q", rec.msg)
		}
		for k, v := range rec.attrs {
			if strings.Contains(v.String(), s) {
				t.Fatalf("log attribute %q of %q carries the clipboard text (issue #11): %q", k, rec.msg, v.String())
			}
		}
	}
}

// newSequenceController wires a controller whose clipboard, key posting and change count are p,
// with the Accessibility permission granted and the given copy-key settings.
func newSequenceController(t *testing.T, p *fakePasteboard, customKey string, fallback bool) (*ExecKeyController, *logRecorder) {
	t.Helper()
	st, err := settings.NewService(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	testsupport.CloseSettingsOnCleanup(t, st)
	st.Get().ExecKeys.Copy = settings.ExecKeyEntry{Key: customKey, Enabled: true, Fallback: fallback}
	rec := &logRecorder{}
	e := &ExecKeyController{
		settingsSvc:    st,
		log:            slog.New(rec),
		accessibility:  func() bool { return true },
		readClipboard:  p.read,
		writeClipboard: p.write,
		copySeams:      copySeams{postKey: p.post, changeCount: p.changeCount},
	}
	return e, rec
}

// The ordinary case through the seams: the app copies, the selection comes back, and the user's
// clipboard ends up as it was (backup → clear → copy → clear → restore).
func TestCopySelection_CopyArrives_ReturnsTheSelectionAndRestoresTheUsersClipboard(t *testing.T) {
	const own = "the user's own clipboard"
	p := &fakePasteboard{text: own, count: 100, onPost: appCopies("the highlighted text")}
	e, _ := newSequenceController(t, p, "Cmd+C", false)

	text, err := e.CopySelection()
	if err != nil || text != "the highlighted text" {
		t.Fatalf("text=%q err=%v, want the highlighted text and no error", text, err)
	}
	want := []string{`write ""`, "post c [cmd]", `write ""`, fmt.Sprintf("write %q", own)}
	if !slices.Equal(p.ops, want) {
		t.Fatalf("ops = %q\nwant  %q (backup, clear, copy, clear, restore)", p.ops, want)
	}
	if p.text != own {
		t.Fatalf("clipboard ends as %q, want the user's own %q", p.text, own)
	}
}

// The issue's wanted test: a clipboard that never changes after the simulated copy. Today this
// already returns "" (the text check rejects the unchanged value); the new behaviour is that the
// outcome is named (ErrStaleClipboard, not an empty selection) and logged with its length.
func TestCopySelection_ClipboardNeverChanges_ReportsAStaleCopyNotTheOldText(t *testing.T) {
	const stale = "old clipboard text, never the selection 9fJ2mQv"
	// Writes do not land: neither Kai's clear nor anything else changes the pasteboard.
	p := &fakePasteboard{text: stale, count: 7, onWrite: func(p *fakePasteboard, s string) {}}
	e, rec := newSequenceController(t, p, "Ctrl+Shift+C", true)

	text, err := e.CopySelection()
	if text != "" {
		t.Fatalf("CopySelection returned %q: the old clipboard text was taken as the selection", text)
	}
	if !errors.Is(err, ErrStaleClipboard) {
		t.Fatalf("err = %v, want ErrStaleClipboard (the copy did not arrive and old text is on the clipboard)", err)
	}

	// The custom key ran, then the default key fallback, then the clipboard was restored:
	// a stale round neither returns early nor skips the fallback.
	want := []string{
		`write ""`,
		"post c [ctrl shift]",
		"post c [cmd]",
		`write ""`,
		fmt.Sprintf("write %q", stale),
	}
	if !slices.Equal(p.ops, want) {
		t.Fatalf("ops = %q\nwant  %q", p.ops, want)
	}

	// One stale line (or one per round), visible at Info or above, with the length only.
	key := "log.copykey_stale_clipboard"
	msg := i18n.T(key)
	if msg == key {
		t.Fatalf("i18n key %s is not defined (add it to both split logs.json files, then run scripts/merge-go-i18n.sh)", key)
	}
	lines := rec.withMessage(msg)
	if len(lines) == 0 {
		t.Fatalf("no %s log line for the stale copy", key)
	}
	for _, l := range lines {
		if l.level < slog.LevelInfo {
			t.Fatalf("%s logged at %v, want Info or above (it must reach kai.log for the hand check)", key, l.level)
		}
		n, ok := l.attrs[i18n.T("log.field_length")]
		if !ok || n.Kind() != slog.KindInt64 || n.Int64() != int64(len(stale)) {
			t.Fatalf("%s attrs = %v, want %s=%d", key, l.attrs, i18n.T("log.field_length"), len(stale))
		}
	}
	rec.assertNeverLogged(t, stale)
}

// The text is judged as well as the count: a write after the key that puts the old text back
// moves the change count but is not the selection. Here Kai's step-2 clear does not land, so the
// clipboard still holds the old text when the key is posted, and then something (a clipboard
// manager, an app re-asserting its own contents) writes that same old text again. The count moved,
// the text is exactly what was there before, and returning it would translate old text as the
// highlighted selection (the #176 symptom).
func TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection(t *testing.T) {
	const old = "old clipboard text, put back after the key 4tRw8Lz"
	p := &fakePasteboard{text: old, count: 21, onWrite: func(p *fakePasteboard, s string) {}}
	p.onPost = func(p *fakePasteboard) { p.text = old; p.count++ }
	e, _ := newSequenceController(t, p, "Cmd+C", false)

	text, err := e.CopySelection()
	if text != "" {
		t.Fatalf("CopySelection returned %q: the old text coming back after the key was taken as the selection", text)
	}
	if !errors.Is(err, ErrStaleClipboard) {
		t.Fatalf("err = %v, want ErrStaleClipboard (the count moved but the text is the old text)", err)
	}
}

// The change count, not the text, decides whether the copy arrived. Here the clipboard reads
// different text after the key, but nothing was written to the pasteboard since the key was posted
// (the count did not move), so that text is not the selection.
func TestCopySelection_TextChangesWithoutTheChangeCountMoving_IsNotTakenAsTheSelection(t *testing.T) {
	const foreign = "text the user did not select"
	p := &fakePasteboard{text: "the user's own clipboard", count: 40, onPost: func(p *fakePasteboard) {
		p.text = foreign // no count bump: the pasteboard says nothing was written
	}}
	e, _ := newSequenceController(t, p, "Cmd+C", false)

	text, err := e.CopySelection()
	if text != "" {
		t.Fatalf("CopySelection returned %q although the change count never moved after the key", text)
	}
	if !errors.Is(err, ErrStaleClipboard) {
		t.Fatalf("err = %v, want ErrStaleClipboard (count unchanged, non-empty text on the clipboard)", err)
	}
}

// Nothing selected stays what it is today: the key was posted, the clipboard (cleared in step 2)
// stays empty, and the result is an empty selection with no error, not a stale copy.
func TestCopySelection_CopyKeyGetsNothing_IsAnEmptySelectionNotAStaleCopy(t *testing.T) {
	const own = "the user's own clipboard"
	p := &fakePasteboard{text: own, count: 3}
	e, rec := newSequenceController(t, p, "Cmd+C", false)

	text, err := e.CopySelection()
	if err != nil || text != "" {
		t.Fatalf("text=%q err=%v, want an empty selection and no error", text, err)
	}
	if got := rec.withMessage(i18n.T("log.copykey_stale_clipboard")); len(got) != 0 {
		t.Fatalf("an empty clipboard was logged as a stale copy: %v", got)
	}
	if len(rec.withMessage(i18n.T("log.copykey_send_combo_empty"))) == 0 {
		t.Fatal("the empty case no longer logs log.copykey_send_combo_empty")
	}
	if p.text != own {
		t.Fatalf("clipboard ends as %q, want the user's own %q", p.text, own)
	}
}

// When the change count is unknown (0: the Swift bridge is not loaded, which main.go treats as
// non-fatal), the capture works as before on the text alone. It must not fail closed.
func TestCopySelection_ChangeCountUnknown_StillReturnsTheCopiedSelection(t *testing.T) {
	p := &fakePasteboard{text: "the user's own clipboard", count: 12, unknownCount: true, onPost: appCopies("the highlighted text")}
	e, _ := newSequenceController(t, p, "Cmd+C", false)

	text, err := e.CopySelection()
	if err != nil || text != "the highlighted text" {
		t.Fatalf("text=%q err=%v with an unknown change count, want the highlighted text and no error", text, err)
	}
}
