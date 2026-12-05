package swiftbridge

import (
	"regexp"
	"strings"
	"testing"
)

// Issue #201 (Run C, #212). A TEXT check of the Swift sources, like swift_source_test.go: no unit
// test can make the Translation framework fail in a chosen language, so this is the guard on the
// Swift half. internal/engine/apple_errors_test.go pins the Go half of the same literal.

// swiftCode drops // comments, so a case name or constant mentioned only in a comment does not
// count as code.
func swiftCode(src string) string {
	lines := strings.Split(src, "\n")
	for i, l := range lines {
		if j := strings.Index(l, "//"); j >= 0 {
			lines[i] = l[:j]
		}
	}
	return strings.Join(lines, "\n")
}

// TestUnsupportedPairLiteral: the Swift constant exists with the literal the Go engine maps
// ("unsupported_pair"), so the three-place contract of bridge_errors.go holds.
func TestUnsupportedPairLiteral(t *testing.T) {
	m := regexp.MustCompile(`BRIDGE_ERR_UNSUPPORTED_PAIR\s*:\s*String\s*=\s*"([^"]*)"`).
		FindStringSubmatch(readSwift(t, "bridge_errors.swift"))
	if m == nil {
		t.Fatal("bridge_errors.swift declares no BRIDGE_ERR_UNSUPPORTED_PAIR")
	}
	if m[1] != "unsupported_pair" {
		t.Errorf("Swift BRIDGE_ERR_UNSUPPORTED_PAIR = %q, want \"unsupported_pair\" (the literal the Go engine maps to a pair failure)", m[1])
	}
}

// TestTranslationErrorCasesMapToUnsupportedPair: the bridge identifies the Translation framework's
// pair failures by their TranslationError case, not by localizedDescription, and reports them as
// BRIDGE_ERR_UNSUPPORTED_PAIR. The four cases are an unsupported pair, an unsupported source or
// target language, and a pair whose language pack is not installed (Acceptance: "an unsupported
// pair and a missing language pack still show the language-pair message"). Case names:
// https://developer.apple.com/documentation/translation/translationerror (to be verified against
// the SDK the bridge builds with; the build step of the test command compiles them).
func TestTranslationErrorCasesMapToUnsupportedPair(t *testing.T) {
	var code strings.Builder
	for _, f := range []string{"apple_translate.swift", "bridge_common.swift"} {
		code.WriteString(swiftCode(readSwift(t, f)))
	}
	src := code.String()
	if !strings.Contains(src, "TranslationError") {
		t.Error("no Swift code reads the error as a TranslationError")
	}
	for _, c := range []string{"unsupportedLanguagePairing", "unsupportedSourceLanguage", "unsupportedTargetLanguage", "notInstalled"} {
		if !strings.Contains(src, c) {
			t.Errorf("TranslationError case %s is not mapped in code", c)
		}
	}
	if !strings.Contains(src, "BRIDGE_ERR_UNSUPPORTED_PAIR") {
		t.Error("no Swift code reports BRIDGE_ERR_UNSUPPORTED_PAIR")
	}
}

// TestTranslateFailureKeepsDetectedFrom: every error payload kai_translate builds for a framework
// failure still carries the detected source language (from: detectedFrom, issue #80). The
// framework refuses to translate a language into itself with a pair error, and the Go side
// recognizes "the text already is in the target language" only through that field.
func TestTranslateFailureKeepsDetectedFrom(t *testing.T) {
	src := swiftCode(readSwift(t, "apple_translate.swift"))
	i := strings.Index(src, "TranslationSessionCache.shared")
	if i < 0 {
		t.Fatal("kai_translate's TranslationSessionCache.shared call not found")
	}
	rest := src[i:]
	j := strings.Index(rest, "catch")
	k := strings.Index(rest, "job.attach(task)")
	if j < 0 || k < 0 || k < j {
		t.Fatal("kai_translate's catch block not found")
	}
	catchBlock := rest[j:k]
	calls := regexp.MustCompile(`bridgeErrorJSON\((?:[^()]|\([^()]*\))*\)`).FindAllString(catchBlock, -1)
	if len(calls) == 0 {
		t.Fatal("the catch block builds no bridgeErrorJSON payload")
	}
	for _, c := range calls {
		if !strings.Contains(c, "from:") {
			t.Errorf("a framework failure payload drops the detected source language: %s", strings.Join(strings.Fields(c), " "))
		}
	}
}
