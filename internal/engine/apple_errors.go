package engine

import (
	"errors"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
	"cnb.cool/dtapp/kai/pkg/swiftbridge"
)

// appleBridgeError is the engine error for a failing Swift bridge translate call (issues #96, #80):
// the bridge's error code becomes the localized user copy, with the bridge's technical detail after
// it as "copy (detail)". It is untagged and pure, so it is testable on any OS; apple_darwin.go calls
// it after logging the failure.
//
// Two codes are language-pair problems the bridge already identifies, and both wrap
// ErrUnsupportedPair, so the classifier reports "pair" without reading text: no_source_lang
// (auto-detect found no installed source pack) and unsupported_pair (issue #201: the Translation
// framework refused the pair or its language pack is not installed, identified on the Swift side by
// its TranslationError case, so it holds in any macOS language). apple_translate is any other
// framework failure; it carries the OS's own localizedDescription as its detail and stays an engine
// error. Any other code falls back to the generic engine copy, never exposing the raw code to the
// user.
//
// from is the source language the bridge detected before the framework failed (issue #80), the bare
// language code its success path also returns; empty when the source was pinned or nothing was
// detected. It travels on the error (WithDetectedSource) and never changes the text or the
// classification, so the translate service can recognize a text that already is in the target
// language and otherwise classify the failure as usual.
func appleBridgeError(code, detail, from string) error {
	var msg string
	var cause error
	switch code {
	case swiftbridge.BridgeErrEmptyText:
		msg = i18n.T("err.apple_empty_text")
	case swiftbridge.BridgeErrTargetRequired:
		msg = i18n.T("err.apple_target_required")
	case swiftbridge.BridgeErrNoSourceLang:
		msg = i18n.T("err.apple_no_source_lang")
		cause = ErrUnsupportedPair
	case swiftbridge.BridgeErrUnsupportedPair:
		msg = i18n.T("err.apple_unsupported_pair")
		cause = ErrUnsupportedPair
	default: // BridgeErrAppleTranslate and unknown codes
		msg = i18n.T("err.apple_translate_engine")
	}
	if detail != "" {
		msg = msg + " (" + detail + ")"
	}
	var err error
	if cause != nil {
		err = withText(msg, cause)
	} else {
		err = errors.New(msg)
	}
	return WithDetectedSource(err, model.Language(from))
}
