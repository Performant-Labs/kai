package engine

import (
	"errors"
	"strings"
	"testing"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #96 AC6 (E8): the bridge-code mapping is an untagged pure function so it is testable on
// any OS. no_source_lang wraps ErrUnsupportedPair (a pair problem the bridge already identifies);
// apple_translate keeps its detail in the text (the classifier's text fallback catches "Unable to
// Translate"); other codes are not pair errors.
func TestAppleBridgeError(t *testing.T) {
	t.Run("no_source_lang wraps ErrUnsupportedPair and keeps text", func(t *testing.T) {
		err := appleBridgeError("no_source_lang", "detail-x", "")
		if err == nil || !errors.Is(err, ErrUnsupportedPair) {
			t.Fatalf("errors.Is(ErrUnsupportedPair) = false: %v", err)
		}
		if !strings.Contains(err.Error(), i18n.T("err.apple_no_source_lang")) || !strings.Contains(err.Error(), "detail-x") {
			t.Errorf("text = %q, want the localized copy plus the detail", err.Error())
		}
	})
	t.Run("apple_translate keeps detail, is not a pair sentinel", func(t *testing.T) {
		err := appleBridgeError("apple_translate", "Unable to Translate", "")
		if err == nil || errors.Is(err, ErrUnsupportedPair) {
			t.Fatalf("err = %v, want non-nil and not ErrUnsupportedPair", err)
		}
		if !strings.Contains(err.Error(), "Unable to Translate") || !strings.Contains(err.Error(), i18n.T("err.apple_translate_engine")) {
			t.Errorf("text = %q", err.Error())
		}
	})
	for _, code := range []string{"empty_text", "target_required", "some_unknown_code"} {
		t.Run(code+" is not a pair error", func(t *testing.T) {
			err := appleBridgeError(code, "", "")
			if err == nil || errors.Is(err, ErrUnsupportedPair) || errors.Is(err, ErrAPIKey) {
				t.Errorf("err = %v, want a plain non-nil error", err)
			}
			if strings.Contains(err.Error(), "%!(") {
				t.Errorf("format artifact in %q", err.Error())
			}
		})
	}
}

// Issue #201 (Run C, #212): the Swift bridge reports the Translation framework's pair failures
// (TranslationError .unsupportedLanguagePairing / .unsupportedSourceLanguage /
// .unsupportedTargetLanguage, and .notInstalled for a missing language pack) as the fixed bridge
// code "unsupported_pair" instead of apple_translate + localizedDescription, so the language-pair
// message no longer depends on the macOS language. The literal is pinned here and on the Swift side
// (pkg/swiftbridge/apple_translate_error_source_test.go), which together hold the three-place
// contract of bridge_errors.go.
//
// The detail below is a French localizedDescription, as a French macOS writes it: there is no
// English "Unable to Translate" for the text fallback to find, so only the code can make this a
// pair failure. The detected source language still rides along (#80), so the translate service can
// still recognize a text that already is in the target language.
func TestAppleBridgeUnsupportedPairIsLanguageIndependent(t *testing.T) {
	const frenchDetail = "Impossible de traduire. La paire de langues n\u2019est pas prise en charge."
	err := appleBridgeError("unsupported_pair", frenchDetail, "fr")
	if err == nil || !errors.Is(err, ErrUnsupportedPair) {
		t.Fatalf("errors.Is(ErrUnsupportedPair) = false for code unsupported_pair with a non-English detail: %v", err)
	}
	if !strings.Contains(err.Error(), frenchDetail) {
		t.Errorf("text = %q, want the bridge detail kept as technical context", err.Error())
	}
	if from, ok := DetectedSourceOf(err); !ok || from != model.Language("fr") {
		t.Errorf("DetectedSourceOf = (%q, %v), want (fr, true): the #80 detection must survive the new code", from, ok)
	}
}

// Issue #201, three-place contract (bridge_errors.go): the new code has its own err.apple_<code>
// copy in both locales, and appleBridgeError renders it.
func TestAppleUnsupportedPairHasCopyInBothLocales(t *testing.T) {
	const key = "err.apple_unsupported_pair"
	t.Cleanup(func() { i18n.SetLocale("zh-CN") })
	for _, loc := range []string{"en-US", "zh-CN"} {
		i18n.SetLocale(loc)
		copyText := i18n.T(key)
		if copyText == "" || copyText == key {
			t.Errorf("%s: %s has no copy (i18n.T returned %q)", loc, key, copyText)
			continue
		}
		if err := appleBridgeError("unsupported_pair", "d", ""); !strings.Contains(err.Error(), copyText) {
			t.Errorf("%s: text = %q, want the %s copy %q", loc, err.Error(), key, copyText)
		}
	}
}
