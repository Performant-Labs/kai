package settings

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Issue #186: NewService starts a file watcher on its data directory, and nothing could stop it.
// The watcher was still running inside t.TempDir() when the test's RemoveAll cleanup ran, which
// on macOS failed under load with "fdopendir: bad file descriptor". Service.Close stops the
// watcher (and any pending debounced reload) and returns only once it has let go of the
// directory, so a test can close what it opens before the directory is removed.

// newTestService opens a Service on dir and closes it when the test ends. Cleanups run last in,
// first out, so for a dir made by t.TempDir() before this call the service is closed before the
// directory is removed.
func newTestService(t *testing.T, dir string) *Service {
	t.Helper()
	svc, err := NewService(dir)
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	closeOnCleanup(t, svc)
	return svc
}

// closeOnCleanup closes svc when the test ends, before a t.TempDir() made earlier is removed.
func closeOnCleanup(t *testing.T, svc *Service) {
	t.Helper()
	t.Cleanup(func() {
		if err := svc.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
	})
}

// watcherGoroutines counts the goroutines, other than the caller's, that run file-watching or
// settings code: the fsnotify reader, viper's watch loop, or a watch loop in this package.
func watcherGoroutines() int {
	buf := make([]byte, 1<<20)
	for {
		n := runtime.Stack(buf, true)
		if n < len(buf) {
			buf = buf[:n]
			break
		}
		buf = make([]byte, 2*len(buf))
	}
	blocks := bytes.Split(buf, []byte("\n\n"))
	count := 0
	for i, b := range blocks {
		if i == 0 {
			continue // the calling goroutine
		}
		s := string(b)
		if strings.Contains(s, "github.com/fsnotify/fsnotify") ||
			strings.Contains(s, "github.com/spf13/viper") ||
			strings.Contains(s, "kai/internal/settings.") {
			count++
		}
	}
	return count
}

// waitWatchers polls until watcherGoroutines() == want, for at most d.
func waitWatchers(want int, d time.Duration) int {
	deadline := time.Now().Add(d)
	got := watcherGoroutines()
	for got != want && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
		got = watcherGoroutines()
	}
	return got
}

// waitDebounceArmed polls until the service has a debounced reload pending, for at most d.
func waitDebounceArmed(svc *Service, d time.Duration) bool {
	deadline := time.Now().Add(d)
	for time.Now().Before(deadline) {
		svc.mu.RLock()
		armed := svc.debounce != nil
		svc.mu.RUnlock()
		if armed {
			return true
		}
		time.Sleep(5 * time.Millisecond)
	}
	return false
}

// Close lets go of the directory: the watcher goroutines it started are gone, and an edit to
// settings.json after Close no longer reaches the service.
func TestServiceCloseReleasesWatcher(t *testing.T) {
	dir := t.TempDir()
	baseline := watcherGoroutines()

	svc, err := NewService(dir)
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	if got := watcherGoroutines(); got <= baseline {
		// The probe must see the running watcher, or the check after Close proves nothing.
		_ = svc.Close()
		t.Fatalf("watcher goroutines after NewService = %d, baseline %d: the probe does not see the watcher", got, baseline)
	}

	if err := svc.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if got := waitWatchers(baseline, time.Second); got != baseline {
		t.Errorf("watcher goroutines after Close = %d, want %d (the baseline before NewService)", got, baseline)
	}

	before := svc.Get().FontSize
	path := filepath.Join(dir, "settings.json")
	if err := os.WriteFile(path, []byte(`{"font_size":180}`), 0o600); err != nil {
		t.Fatal(err)
	}
	// Longer than the 500 ms debounce plus delivery: a live watcher has reloaded by then
	// (TestFontSizeHotReload shows it does).
	time.Sleep(1200 * time.Millisecond)
	svc.mu.RLock()
	got := svc.cfg.FontSize
	svc.mu.RUnlock()
	if got != before {
		t.Errorf("font_size after an edit made once the service was closed = %d, want %d (unchanged)", got, before)
	}
}

// A reload already waiting out its debounce when Close is called does not run afterwards: no
// change is applied and the OnChange callback is not called.
func TestServiceCloseCancelsPendingReload(t *testing.T) {
	dir := t.TempDir()
	svc, err := NewService(dir)
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	called := make(chan struct{}, 1)
	svc.OnChange(func(*Settings) {
		select {
		case called <- struct{}{}:
		default:
		}
	})
	before := svc.Get().FontSize

	path := filepath.Join(dir, "settings.json")
	if err := os.WriteFile(path, []byte(`{"font_size":180}`), 0o600); err != nil {
		t.Fatal(err)
	}
	// Wait until the watcher has seen the write and armed its 500 ms debounce, then close inside
	// it. Without this check a slow watcher could leave nothing pending at Close, and the test
	// would pass without exercising the cancel.
	if !waitDebounceArmed(svc, 2*time.Second) {
		_ = svc.Close()
		t.Fatal("the watcher never armed a debounced reload for the write: nothing to cancel")
	}
	if err := svc.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	select {
	case <-called:
		t.Error("OnChange was called after Close")
	case <-time.After(1200 * time.Millisecond):
	}
	svc.mu.RLock()
	got := svc.cfg.FontSize
	svc.mu.RUnlock()
	if got != before {
		t.Errorf("font_size after Close = %d, want %d: a reload pending at Close still ran", got, before)
	}
}

// Close can be called more than once (a test cleanup plus an explicit Close, or app shutdown
// running twice): the second call is a no-op that returns nil.
func TestServiceCloseTwiceIsSafe(t *testing.T) {
	svc, err := NewService(t.TempDir())
	if err != nil {
		t.Fatalf("NewService: %v", err)
	}
	if err := svc.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := svc.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}
