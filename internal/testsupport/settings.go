// Package testsupport holds helpers that the tests of several packages share (issue #221). A
// helper in a _test.go file cannot be imported by another package, so the shared ones live here,
// in an ordinary package that only _test.go files import. It is therefore never linked into the
// kai binary; TestTestsupportIsNotLinkedIntoTheBinary checks that.
//
// It imports internal/settings and nothing above it, so that any package's internal tests can
// use it without an import cycle.
package testsupport

import (
	"testing"

	"cnb.cool/dtapp/kai/internal/settings"
)

// CloseSettingsOnCleanup closes st when the test ends (issues #186, #221). settings.NewService
// starts a file watcher in its data directory; cleanups run last in, first out, so registering
// this after t.TempDir() closes the watcher before the directory is removed, instead of leaving
// it to race the removal ("TempDir RemoveAll cleanup: ... fdopendir: bad file descriptor").
func CloseSettingsOnCleanup(t testing.TB, st *settings.Service) {
	t.Helper()
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Errorf("settings.Service.Close: %v", err)
		}
	})
}
