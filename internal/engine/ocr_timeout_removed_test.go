package engine

import (
	"os"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

// Issue #245 (run K, ADR-0001 #163), T RED: no fixed time limit on OCR, and the Apple OCR and
// correction calls go through #111's cancel seam. The seeded or stored OCR timeout_sec is not a
// user choice (Amendment 1, following #109's llm_timeout_removed_test.go): the OCR timeout setting
// goes from both OCR schemas, parseOCRExtra fills no default, a stored timeout_sec is ignored (not
// migrated) and the seed writes none.
//
// Behaviour that a Go test can reach without the Swift bridge is tested as behaviour (schemas,
// parsing, the seed). The rest is a TEXT check of the sources, the way llm_timeout_removed_test.go
// reads the HTTP engines: the Vision and Apple corrector calls need the bridge and the framework,
// and Tesseract's deadline is invisible from outside the process it starts.

func readEngineSource(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// funcBody returns the text of the function whose declaration starts with decl, up to the next
// top-level declaration.
func funcBody(t *testing.T, src, decl string) string {
	t.Helper()
	i := strings.Index(src, decl)
	if i < 0 {
		t.Fatalf("%q not found", decl)
	}
	rest := src[i:]
	if j := regexp.MustCompile(`\n(func |type |var |const |// [A-Z])`).FindStringIndex(rest[1:]); j != nil {
		rest = rest[:j[0]+1]
	}
	return rest
}

func TestOCRSchemasHaveNoTimeoutField(t *testing.T) {
	for _, name := range []string{"vision", "tesseract"} {
		for _, f := range GetEngineSchema(name).Fields {
			if string(f.Widget) == "ocr_timeout" || strings.Contains(f.LabelKey, "OcrTimeout") {
				t.Errorf("%s schema still declares the OCR timeout field: %+v", name, f)
			}
		}
	}
}

// A stored timeout_sec is ignored, not migrated: the row still parses to its other settings, and
// the parsed shape has nowhere to keep a timeout.
func TestParseOCRExtraIgnoresStoredTimeout(t *testing.T) {
	ex := parseOCRExtra("tesseract", `{"langs":"eng","timeout_sec":5,"retry_count":1}`)
	if ex.Langs != "eng" {
		t.Errorf("Langs = %q, want eng", ex.Langs)
	}
	if ex.RetryCount == nil || *ex.RetryCount != 1 {
		t.Errorf("RetryCount = %v, want 1", ex.RetryCount)
	}
	typ := reflect.TypeOf(ex)
	for i := 0; i < typ.NumField(); i++ {
		f := typ.Field(i)
		if f.Name == "TimeoutSec" || strings.HasPrefix(f.Tag.Get("json"), "timeout_sec") {
			t.Errorf("ocrExtra still has %s (json %q); a stored timeout_sec must impose nothing", f.Name, f.Tag.Get("json"))
		}
	}
}

// The seeded Vision row writes no timeout_sec (today it seeds 60), and keeps its other default.
func TestSeededVisionExtraHasNoTimeout(t *testing.T) {
	var found bool
	for _, c := range DefaultEngineConfigs() {
		if c.Engine != "vision" {
			continue
		}
		found = true
		if strings.Contains(c.Extra, "timeout_sec") {
			t.Errorf("the seeded vision Extra still writes timeout_sec: %s", c.Extra)
		}
		if !strings.Contains(c.Extra, `"correct_text":true`) {
			t.Errorf("the seeded vision Extra lost correct_text: %s", c.Extra)
		}
	}
	if !found {
		t.Skip("vision is seeded on macOS only")
	}
}

// Neither OCR engine resolves a deadline of its own, and the constants and widget that carried the
// built-in 60 s are gone. Tesseract's 3 s `--version` probe is infrastructure and stays: only
// Recognize is read.
func TestOCREnginesHaveNoFixedDeadline(t *testing.T) {
	eng := readEngineSource(t, "engine.go")
	for _, bad := range []string{"DefaultOCRTimeoutSec", "WidgetOCRTimeout"} {
		if strings.Contains(eng, bad) {
			t.Errorf("engine.go still contains %q", bad)
		}
	}
	tess := readEngineSource(t, "ocr_tesseract.go")
	rec := funcBody(t, tess, "func (t *TesseractOCR) Recognize(")
	for _, bad := range []string{"WithTimeout", "WithDeadline", "timeoutSec"} {
		if strings.Contains(rec, bad) {
			t.Errorf("TesseractOCR.Recognize still contains %q: with no timeout set it must add no deadline", bad)
		}
	}
	if !strings.Contains(rec, "exec.CommandContext(ctx") {
		t.Error("TesseractOCR.Recognize no longer runs tesseract under its ctx: a cancel must end the process")
	}
	if strings.Contains(tess, "DefaultOCRTimeoutSec") {
		t.Error("ocr_tesseract.go still reads DefaultOCRTimeoutSec")
	}
	vis := readEngineSource(t, "ocr_vision_darwin.go")
	for _, bad := range []string{"DefaultOCRTimeoutSec", "e.TimeoutSec"} {
		if strings.Contains(vis, bad) {
			t.Errorf("ocr_vision_darwin.go still contains %q", bad)
		}
	}
}

// The Go half of the Swift stop (Amendment 1): Vision OCR and the Apple corrector call the new
// token-taking bridge entry through runCancellable, decide a cancelled payload through
// appleCancelOutcome, and fall back to today's entry (KaiOCR / KaiCorrect) when an older dylib
// lacks the new symbol. The goroutine-and-select of bridgeCorrect is replaced, not kept beside it.
func TestAppleOCRAndCorrectionRunThroughTheCancelSeam(t *testing.T) {
	load := readEngineSource(t, "../../pkg/swiftbridge/load.go")
	// The Go variable load.go registers for a symbol, or "" when it registers none.
	goVar := func(prefix string, exclude ...string) string {
		for _, m := range regexp.MustCompile(`register\(&(\w+), "(`+prefix+`\w*)"\)`).FindAllStringSubmatch(load, -1) {
			skip := false
			for _, x := range exclude {
				if m[2] == x {
					skip = true
				}
			}
			if !skip {
				return m[1]
			}
		}
		return ""
	}
	for _, c := range []struct {
		file, old, prefix string
		also              []string // files that share the provider's decoding (the corrector's payload is read in correct.go)
		exclude           []string
	}{
		{"ocr_vision_darwin.go", "KaiOCR", "kai_ocr_", nil, []string{"kai_ocr_cancel"}},
		{"correct_apple_darwin.go", "KaiCorrect", "kai_correct_", []string{"correct.go"}, []string{"kai_correct_cancel", "kai_correct_availability"}},
	} {
		src := readEngineSource(t, c.file)
		joined := src
		for _, f := range c.also {
			joined += readEngineSource(t, f)
		}
		for _, want := range []string{"runCancellable(", "appleCancelOutcome(", "nextAppleToken()"} {
			if !strings.Contains(joined, want) {
				t.Errorf("%s does not call %s: the Apple call must stop through #111's seam", strings.Join(append([]string{c.file}, c.also...), " + "), want)
			}
		}
		if strings.Contains(src, "case <-ctx.Done()") {
			t.Errorf("%s still has a goroutine-and-select on ctx.Done(); runCancellable replaces it", c.file)
		}
		tokenVar := goVar(c.prefix, c.exclude...)
		if tokenVar == "" {
			t.Errorf("load.go registers no token-taking %s* entry for %s", c.prefix, c.file)
			continue
		}
		if !strings.Contains(src, "swiftbridge."+tokenVar) {
			t.Errorf("%s does not call swiftbridge.%s (the token-taking entry)", c.file, tokenVar)
		}
		if !strings.Contains(src, "swiftbridge."+c.old+"(") {
			t.Errorf("%s no longer falls back to swiftbridge.%s for an older dylib", c.file, c.old)
		}
		if !regexp.MustCompile(`swiftbridge\.` + tokenVar + ` [!=]= nil`).MatchString(src) {
			t.Errorf("%s does not check swiftbridge.%s for nil (an older dylib lacks it)", c.file, tokenVar)
		}
	}
}
