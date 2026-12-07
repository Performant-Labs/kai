package swiftbridge

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// Issue #245 (run K, ADR-0001 #163), T RED. A TEXT check of the Swift sources and the loader, like
// swift_source_test.go for #111: CI has no Swift compiler, so this is the one guard on the Swift
// half there. Vision OCR and the Apple corrector get #111's stop: a token-taking entry point that
// waits with no timer and a cancel entry point that ends it, each a SEPARATE symbol (#10's rule,
// load.go's KaiTranslateStrategy), so an older dylib without them still serves today's kai_ocr /
// kai_correct. The token form's exact name is F's; it is found as the entry of that family whose
// signature takes the Int64 token.

// cdecls maps each @_cdecl("name") of src to its text, up to the next @_cdecl.
func cdecls(src string) map[string]string {
	out := map[string]string{}
	locs := regexp.MustCompile(`@_cdecl\("(\w+)"\)`).FindAllStringSubmatchIndex(src, -1)
	for i, l := range locs {
		end := len(src)
		if i+1 < len(locs) {
			end = locs[i+1][0]
		}
		out[src[l[2]:l[3]]] = src[l[0]:end]
	}
	return out
}

// signature is the parameter list of the func in an @_cdecl block (up to its "->").
func signature(block string) string {
	i := strings.Index(block, "public func")
	if i < 0 {
		return ""
	}
	rest := block[i:]
	if j := strings.Index(rest, "->"); j >= 0 {
		rest = rest[:j]
	}
	return rest
}

// tokenEntry returns the name and text of the one @_cdecl of family (kai_ocr, kai_correct) that is
// not the old entry, the cancel or one of skip, and takes an Int64 token.
func tokenEntry(t *testing.T, file, family string, skip ...string) (string, string) {
	t.Helper()
	not := map[string]bool{family: true, family + "_cancel": true}
	for _, s := range skip {
		not[s] = true
	}
	var found []string
	var body string
	for name, block := range cdecls(readSwift(t, file)) {
		if not[name] || !strings.HasPrefix(name, family+"_") {
			continue
		}
		if strings.Contains(signature(block), "Int64") {
			found = append(found, name)
			body = block
		}
	}
	if len(found) != 1 {
		t.Errorf("%s declares %d token-taking %s_* entries %v, want exactly 1 (a separate symbol beside %s)", file, len(found), family, found, family)
		return "", ""
	}
	return found[0], body
}

// registeredAs returns the Go variable load.go registers for the C symbol, or "".
func registeredAs(t *testing.T, symbol string) string {
	t.Helper()
	b, err := os.ReadFile("load.go")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`register\(&(\w+), "` + regexp.QuoteMeta(symbol) + `"\)`).FindStringSubmatch(string(b))
	if m == nil {
		return ""
	}
	return m[1]
}

// assertStopSeam checks the family's stop seam and returns the token form's text ("" when absent).
func assertStopSeam(t *testing.T, file, family string, skip ...string) string {
	t.Helper()
	blocks := cdecls(readSwift(t, file))
	if _, ok := blocks[family]; !ok {
		t.Errorf("%s no longer declares @_cdecl(%q); load.go still registers it (a missing symbol is a load error) and it is the older dylib's fallback", file, family)
	}
	cancel, ok := blocks[family+"_cancel"]
	if !ok {
		t.Errorf("%s does not declare @_cdecl(%q)", file, family+"_cancel")
	} else if !strings.Contains(signature(cancel), "Int64") {
		t.Errorf("%s_cancel does not take the Int64 token: %s", family, signature(cancel))
	}
	name, body := tokenEntry(t, file, family, skip...)
	other, err := os.ReadFile("load_other.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, sym := range []string{family, family + "_cancel", name} {
		if sym == "" {
			continue
		}
		v := registeredAs(t, sym)
		if v == "" {
			t.Errorf("load.go does not register %q", sym)
			continue
		}
		if !regexp.MustCompile(`\b` + v + `\b`).Match(other) {
			t.Errorf("load_other.go has no %s stub (registered for %q)", v, sym)
		}
	}
	// The token form takes no time limit: the token is the way out.
	if body != "" && strings.Contains(strings.ToLower(signature(body)), "timeout") {
		t.Errorf("%s still takes a timeout: %s", name, signature(body))
	}
	return body
}

func TestOCRHasATokenFormAndACancelEntry(t *testing.T) {
	assertStopSeam(t, "apple_ocr.swift", "kai_ocr")
}

func TestCorrectHasATokenFormAndACancelEntry(t *testing.T) {
	assertStopSeam(t, "apple_correct.swift", "kai_correct", "kai_correct_availability")
}

// Vision's wait has no timer (today: .now() + Double(timeout)).
func TestOCRWaitHasNoTimer(t *testing.T) {
	src := readSwift(t, "apple_ocr.swift")
	for _, w := range regexp.MustCompile(`(?m)^.*\.wait\(.*$`).FindAllString(src, -1) {
		if strings.Contains(w, "timeout:") {
			t.Errorf("apple_ocr.swift still waits with a timeout: %q", strings.TrimSpace(w))
		}
	}
}
