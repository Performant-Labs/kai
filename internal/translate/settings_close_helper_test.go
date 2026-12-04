package translate

import (
	"testing"

	"cnb.cool/dtapp/kai/internal/settings"
)

// closeSettingsOnCleanup closes st when the test ends (issue #186). settings.NewService starts a
// file watcher in its data directory; cleanups run last in, first out, so registering this after
// t.TempDir() closes the watcher before the directory is removed, instead of leaving it to race
// the removal ("TempDir RemoveAll cleanup: ... fdopendir: bad file descriptor").
func closeSettingsOnCleanup(t *testing.T, st *settings.Service) {
	t.Helper()
	t.Cleanup(func() {
		// Through an interface so this package compiles while Close does not exist yet.
		c, ok := any(st).(interface{ Close() error })
		if !ok {
			t.Errorf("Close: settings.Service has no Close() error method (#186)")
			return
		}
		if err := c.Close(); err != nil {
			t.Errorf("settings.Service.Close: %v", err)
		}
	})
}
