package service

import (
	"strings"
	"testing"

	"cnb.cool/dtapp/kai/internal/settings"
	"cnb.cool/dtapp/kai/internal/testsupport"
)

// Issue #128: kai.log records what the user did and what became of each translation, so it can be
// compared with History. These are the lines written at the wrapper layer: a decision made only in
// the window (an automatic translation it declined to commit), and two user actions (History
// opened, settings changed). Like the issue #16 line, attribute keys are literal ASCII and values
// are fixed words; the tests match attributes, never the localized message.

func activityLines(out string) []string {
	var lines []string
	for _, l := range strings.Split(strings.TrimSpace(out), "\n") {
		if l != "" {
			lines = append(lines, l)
		}
	}
	return lines
}

// The window decides by itself not to commit an automatic translation (commitAutoNow returns when
// the text changed under it), so the backend never hears of it. ReportHistorySkipped brings that
// decision to the main log as a history line of the request: the request id joins it with the
// request's own lines.
func TestReportHistorySkippedWritesTheWindowsDecisionAsAHistoryLine(t *testing.T) {
	buf := captureSkipLog(t)
	(&TranslateWrapper{}).ReportHistorySkipped("req-mfx3k2-1-abc123", "auto_not_committed")
	lines := activityLines(buf.String())
	if len(lines) != 1 {
		t.Fatalf("want exactly one line, got:\n%s", buf.String())
	}
	for _, want := range []string{"level=INFO", " request=req-mfx3k2-1-abc123 ", " history=skipped ", " reason=auto_not_committed ", " commit="} {
		if !strings.Contains(lines[0], want) {
			t.Errorf("line lacks %q: %s", strings.TrimSpace(want), lines[0])
		}
	}
}

// Whatever the window sends, neither argument can carry text into the log: the reason is a
// snake_case word (sanitizeSkipReason) and the request id is checked as an id; anything else is
// logged as invalid.
func TestReportHistorySkippedNeverLogsText(t *testing.T) {
	const userText = "Mi contrasena es LibelulaAzul"
	buf := captureSkipLog(t)
	(&TranslateWrapper{}).ReportHistorySkipped(userText, userText)
	out := buf.String()
	if !strings.Contains(out, "history=skipped") || !strings.Contains(out, "reason=invalid") {
		t.Fatalf("want a history=skipped line with reason=invalid, got:\n%s", out)
	}
	for _, leak := range []string{"LibelulaAzul", "contrasena"} {
		if strings.Contains(out, leak) {
			t.Errorf("the caller's text reached the log (%q):\n%s", leak, out)
		}
	}
}

// "History opened" is one of the user actions the issue lists.
func TestShowHistoryLogsThatHistoryWasOpened(t *testing.T) {
	buf := captureSkipLog(t)
	(&WindowWrapper{}).ShowHistory()
	if !strings.Contains(buf.String(), "action=history_opened") {
		t.Fatalf("want an Info line with action=history_opened, got:\n%s", buf.String())
	}
}

// "Settings changed (key name, not secrets)": one line naming the JSON keys that changed, never
// their values, and not the keys that stayed the same.
func TestSaveConfigLogsTheChangedKeyNamesNotTheValues(t *testing.T) {
	st, err := settings.NewService(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	testsupport.CloseSettingsOnCleanup(t, st)
	w := NewConfigWrapper(st, nil, nil)
	cfg := *st.Get()
	cfg.DefaultTo = "ja"
	cfg.AutoClipboard = !cfg.AutoClipboard
	buf := captureSkipLog(t)
	if err := w.SaveConfig(&cfg); err != nil {
		t.Fatal(err)
	}
	var line string
	for _, l := range activityLines(buf.String()) {
		if strings.Contains(l, "action=settings_changed") {
			line = l
		}
	}
	if line == "" {
		t.Fatalf("want an Info line with action=settings_changed, got:\n%s", buf.String())
	}
	for _, want := range []string{"default_to", "auto_clipboard"} {
		if !strings.Contains(line, want) {
			t.Errorf("the line does not name the changed key %q: %s", want, line)
		}
	}
	for _, unchanged := range []string{"font_size", "theme", "hotkeys"} {
		if strings.Contains(line, unchanged) {
			t.Errorf("the line names %q, which did not change: %s", unchanged, line)
		}
	}
	for _, value := range []string{"=ja", "\"ja\"", "[ja", " ja"} {
		if strings.Contains(line, value) {
			t.Errorf("the line carries a value (%q): %s", value, line)
		}
	}
}
