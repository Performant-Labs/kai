//go:build !darwin

package selection

import (
	"github.com/wailsapp/wails/v3/pkg/application"
)

// currentSelectionPoint: selection coordinates are not yet supported on non-darwin
// platforms; returns nil.
func currentSelectionPoint() *application.Point {
	return nil
}

// primaryScreenSize returns 0,0 on non-darwin platforms.
func primaryScreenSize() (float64, float64) {
	return 0, 0
}

// currentSelectionOSA returns an empty string on non-darwin platforms (no system
// text capture).
func currentSelectionOSA() string {
	return ""
}
