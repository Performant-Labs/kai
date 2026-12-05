package translate

import (
	"testing"

	"cnb.cool/dtapp/kai/internal/settings"
	"cnb.cool/dtapp/kai/internal/testsupport"
)

// closeSettingsOnCleanup closes st when the test ends (issue #186). It delegates to the shared
// testsupport.CloseSettingsOnCleanup (issue #221), which says why the close is registered after
// t.TempDir().
func closeSettingsOnCleanup(t *testing.T, st *settings.Service) {
	t.Helper()
	testsupport.CloseSettingsOnCleanup(t, st)
}
