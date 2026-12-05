//go:build !darwin

package execkey

// copySeams is empty off macOS: the copy-key capture and its seams are macOS-only (copy_darwin.go).
type copySeams struct{}

// copySelection is a stub ensuring cross-platform compilation. The fallback parameter
// matches the real platforms’ signatures.
func (e *ExecKeyController) copySelection(fallback bool) (string, error) {
	return "", nil
}
