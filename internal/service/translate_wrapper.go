package service

import (
	"log/slog"

	"cnb.cool/dtapp/kai/internal/buildinfo"
	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
	"cnb.cool/dtapp/kai/internal/translate"
)

// TranslateWrapper is the thin adapter over translation / OCR: holds translate.Service,
// doing only RPC passthrough.
// Does not implement the wails lifecycle trio (startup orchestration is AppService's job).
type TranslateWrapper struct {
	svc *translate.Service
}

// NewTranslateWrapper constructs the translate Wrapper.
func NewTranslateWrapper(svc *translate.Service) *TranslateWrapper {
	return &TranslateWrapper{svc: svc}
}

func (w *TranslateWrapper) Translate(req model.TranslateRequest) (*model.TranslateResult, error) {
	return w.svc.Translate(req)
}

func (w *TranslateWrapper) TranslateMulti(req model.TranslateRequest) (*model.TranslateMultiResult, error) {
	return w.svc.TranslateMulti(req)
}

// PlanSourceSwitch decides whether text that just arrived changes the language pair (issue #200):
// the source follows the text and the old source replaces the target. Every way text arrives asks
// through this one call; the answer is applied, never learned or persisted, by the window.
func (w *TranslateWrapper) PlanSourceSwitch(req model.SourceSwitchRequest) model.SourceSwitch {
	return w.svc.PlanSourceSwitch(req)
}

// ReportSourceSwitchSkipped writes the window's own reason for not switching (the frontend drops a
// plan when the text or the pair changed while it was computed, or the language is not offered) to
// the main log, next to the backend's decision line, so one file tells the whole story (issue #16).
// The frontend's own log file was empty in practice, and the reason is a fixed word, never text.
func (w *TranslateWrapper) ReportSourceSwitchSkipped(reason string) {
	slog.Info(i18n.T("log.source_switch_skipped"), append([]any{"reason", sanitizeSkipReason(reason)}, buildinfo.LogAttrs()...)...)
}

// sanitizeSkipReason keeps only a short snake_case word, so nothing the user selected can reach the
// log through this call, whatever the caller sends.
func sanitizeSkipReason(reason string) string {
	if len(reason) == 0 || len(reason) > 40 {
		return "invalid"
	}
	for _, r := range reason {
		if (r < 'a' || r > 'z') && r != '_' {
			return "invalid"
		}
	}
	return reason
}

// ReportHistorySkipped writes a history decision only the window makes to the main log, as the
// history line of request requestID (issue #128): the window declines to commit an automatic
// translation whose text changed before its commit (reason auto_not_committed), so the backend never
// hears of it otherwise. Like ReportSourceSwitchSkipped (issue #16) neither argument can carry text
// into the log: the reason is a snake_case word and the id must look like a request id, and anything
// else is logged as invalid.
func (w *TranslateWrapper) ReportHistorySkipped(requestID, reason string) {
	slog.Info(i18n.T("log.history_skipped"), append([]any{
		"request", sanitizeRequestID(requestID),
		"history", "skipped",
		"reason", sanitizeSkipReason(reason),
	}, buildinfo.LogAttrs()...)...)
}

// sanitizeRequestID keeps only something shaped like a request id: the window's
// (req-<base36>-<n>-<rand>, translateProgress.ts) and the backend's (srv-<hex>-<n>) are short runs
// of lowercase letters, digits and hyphens.
func sanitizeRequestID(id string) string {
	if len(id) == 0 || len(id) > 64 {
		return "invalid"
	}
	for _, r := range id {
		if (r < 'a' || r > 'z') && (r < '0' || r > '9') && r != '-' {
			return "invalid"
		}
	}
	return id
}

// CorrectSource corrects the grammar and word choice of text that just arrived, when the "correct
// grammar and wording" setting is on and Apple's on-device model can run (issue #208). Every way
// text arrives asks through this one call, right before PlanSourceSwitch, and translates the answer's
// text; the answer never persists or teaches anything. It is a request named by req.RequestID
// (issue #245): CancelTranslate(requestID, "") stops it, and a stopped one answers cancelled, which
// means "do not translate".
func (w *TranslateWrapper) CorrectSource(req model.CorrectionRequest) model.Correction {
	return w.svc.CorrectSource(req)
}

// CorrectionAvailability reports whether the correction can run on this Mac, and why not when it
// cannot, so the toolbar checkbox can say so (issue #208).
func (w *TranslateWrapper) CorrectionAvailability() model.CorrectionAvailability {
	return w.svc.CorrectionAvailability()
}

// RetranslateWithContext translates a text again in a context the user described in the result
// pane's chat (issue #48). The engine whose result is shown does it when it can follow a context;
// otherwise the on-device model, then a configured cloud LLM, do (see translate.Service). It is
// cancelled with CancelTranslate(requestID, "").
func (w *TranslateWrapper) RetranslateWithContext(req model.ContextTranslateRequest) model.ContextTranslateResult {
	return w.svc.RetranslateWithContext(req)
}

// BackTranslate translates the displayed result back into the source language, to check it in the
// user's own language (issue #56). req.Text is the result and req.From / req.To are already the
// swapped pair. It never raises an error: the answer's status says how it ended, so a failure cannot
// disturb the main result. It is cancelled with CancelTranslate(requestID, "").
func (w *TranslateWrapper) BackTranslate(req model.TranslateRequest) model.BackTranslateResult {
	return w.svc.BackTranslate(req)
}

// CommitAutoHistory writes to the history what the automatic translation requestID produced, once
// the text it was made for has stopped changing (issue #57). It returns how many results it handed
// to the history, and writes nothing for a request a newer one replaced.
func (w *TranslateWrapper) CommitAutoHistory(requestID string) int {
	return w.svc.CommitAutoHistory(requestID)
}

// CancelTranslate cancels the running request requestID (issue #109), or only its engine when
// engine is not empty; the other engines keep running. A request is any request of the registry:
// a translation, a screenshot run (its OCR included), a context retranslation, a back-translation
// or a grammar correction (issue #245). It reports whether it found
// something still running, and returns false, without any error, for an unknown or finished
// request or engine.
func (w *TranslateWrapper) CancelTranslate(requestID, engine string) bool {
	return w.svc.CancelTranslate(requestID, engine)
}

func (w *TranslateWrapper) Ocr(req model.OcrRequest) (*model.OcrResult, error) {
	return w.svc.Ocr(req)
}

func (w *TranslateWrapper) ScreenshotOCR(engineName string) (*model.OcrResult, error) {
	return w.svc.ScreenshotOCR(engineName)
}

// ScreenshotTranslate is the main screenshot-translate flow: region screenshot→system
// OCR→multi-engine translation→delivered to the screenshot window.
// session identifies the cache origin (events.ScreenshotSessionScreenshot /
// ScreenshotSessionInput).
func (w *TranslateWrapper) ScreenshotTranslate(session string) (*model.ScreenshotResult, error) {
	return w.svc.ScreenshotTranslate(session)
}
