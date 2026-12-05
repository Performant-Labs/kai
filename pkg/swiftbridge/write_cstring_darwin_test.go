//go:build darwin

package swiftbridge

import (
	"testing"
	"unsafe"
)

// Issue #201 (Run C, #212), "output over 64 KB is reported, not truncated". Every bridge entry
// point writes its payload through one helper, writeCString (bridge_common.swift), whose comment
// promises -1 when the payload does not fit, while it actually cut the payload at cap-1 bytes and
// reported that as a success. The Go side already turns n < 0 into a buffer error
// (err.apple_translate_buffer); it never sees one while the helper truncates.
//
// kai_detect_language is the probe: a pure, synchronous entry point whose payload for an empty
// text is fixed ({"lang":"","confidence":0}), so the exact boundary can be tested through the real
// dylib (the test command's build step produces it). Skipped, loudly, where the dylib cannot load.
func TestWriteCStringReportsOverflow(t *testing.T) {
	if err := Init(""); err != nil || !Available() {
		t.Skipf("Swift bridge not loadable here: %v", err)
	}
	if KaiDetectLanguage == nil {
		t.Fatal("kai_detect_language is not registered")
	}
	call := func(capacity int) (int32, []byte) {
		buf := make([]byte, capacity)
		n := KaiDetectLanguage("", unsafe.Pointer(&buf[0]), int32(len(buf))) //nolint:gosec // Swift interop; the buffer is Go-allocated
		return n, buf
	}

	full, _ := call(1 << 12)
	if full <= 0 {
		t.Fatalf("a 4 KiB buffer returned %d for the fixed empty-text payload", full)
	}
	L := int(full)

	// Exactly enough room (payload + NUL): the whole payload, as before.
	if n, buf := call(L + 1); n != full {
		t.Errorf("cap %d (payload + NUL) returned %d, want %d (%q)", L+1, n, full, buf[:max(n, 0)])
	}
	// One byte short, and far short: reported as -1, never a truncated payload passed off as whole.
	for _, c := range []int{L, 8} {
		if n, buf := call(c); n != -1 {
			t.Errorf("cap %d for a %d-byte payload returned %d (%q), want -1: the overflow was truncated instead of reported", c, L, n, buf[:max(n, 0)])
		}
	}
}
