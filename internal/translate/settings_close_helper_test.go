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
		if err := st.Close(); err != nil {
			t.Errorf("settings.Service.Close: %v", err)
		}
	})
}
