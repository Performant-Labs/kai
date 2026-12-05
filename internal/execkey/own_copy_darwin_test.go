//go:build darwin

package execkey

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// Issue #199: Kai's own simulated Cmd+C must not be counted as the user's double press. Every place
// this package posts a key through robotgo must be immediately preceded by the doublecopy mark, or
// the double-copy listener would translate Kai's own copy of the selection. (The posting itself
// needs a live main thread and the Accessibility grant, so this pins the call order in the source,
// like the repo's other wiring pins; the marking is exercised for real in
// internal/doublecopy/source_darwin_test.go.)
//
// Issue #176 retargeted this pin. Key posting now goes through one nil-means-real seam on
// ExecKeyController (postKey), and its real default is the one place that marks and taps: the
// custom-key round and the default-key fallback both post through it, so there may be a single
// robotgo.KeyTap. The pin checks every non-test file of the package, so a tap added anywhere
// else must be marked too, and it still needs at least one tap so it cannot pass vacuously.
func TestEveryOwnKeyTapIsMarkedFirst(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	total := 0
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		src := string(b)
		taps := regexp.MustCompile(`robotgo\.KeyTap\(`).FindAllStringIndex(src, -1)
		total += len(taps)
		for _, loc := range taps {
			before := src[:loc[0]]
			i := strings.LastIndex(before, "doublecopy.MarkOwnCopy()")
			if i < 0 {
				t.Fatalf("%s: a robotgo.KeyTap at offset %d has no doublecopy.MarkOwnCopy() before it", f, loc[0])
			}
			// Between the mark and the tap there is only the dispatch and the closure opening, never
			// another statement that could take long or another tap.
			between := before[i:]
			if strings.Count(between, "robotgo.KeyTap(") != 0 || strings.Count(between, "\n") > 4 {
				t.Errorf("%s: the mark is not directly before the tap at offset %d:\n%s", f, loc[0], between)
			}
		}
	}
	if total < 1 {
		t.Fatal("found no robotgo.KeyTap call in the package; the key-post default must still tap (and be marked)")
	}
}
