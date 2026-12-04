package translate

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"unicode/utf8"

	"cnb.cool/dtapp/kai/internal/buildinfo"
	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
)

// The activity log of issue #128: kai.log says what became of every translation, so it can be
// compared with History. Each request writes three kinds of line, joined by the request id:
//
//	the request line      request=<id> trigger=<word> from=<lang> to=<lang> engines=<names> runes=<n>
//	a per-engine result   request=<id> engine=<name> outcome=ok|identity|failed|cancelled|superseded
//	                      (failed also error_kind=<model.ErrorKind*>)
//	a history line        request=<id> engine=<name> history=saved row=<history.db id>
//	                      request=<id> engine=<name> history=skipped reason=<word> [row=<the duplicate's id>]
//
// This file is the one place these lines are written. It follows the issue #16 line: a localized
// message, literal ASCII keys and fixed-word values, so the lines are read by their attributes,
// never by the message. The text is never logged (issues #11, #203), only its length in runes.
//
// Levels follow logEngineEnded's rule of issue #109: a request the user asked for logs at Info. An
// automatic request (issue #57) logs its request, result and in-flight history lines at Debug, and
// only its settled commit or drop at Info (auto_history.go), so translate-as-you-type does not flood
// the log with a line per pause.

// The reasons a history=skipped line gives: fixed snake_case words, like model.ErrorKind*. The
// window's own reason, auto_not_committed, is written by service.TranslateWrapper.
const (
	historyDuplicate      = "duplicate"       // an identical row is already in History (row= names it)
	historyIdentity       = "identity"        // the text was already in the target language (issue #80)
	historyCancelled      = "cancelled"       // the user cancelled the engine (issue #109)
	historyFailed         = "failed"          // the engine failed
	historySuperseded     = "superseded"      // a newer request replaced the request while it ran
	historyAutoSuperseded = "auto_superseded" // a newer request replaced an automatic one before its commit
	historyStoreFailed    = "store_failed"    // History refused the row (the error is logged beside it)
)

// Words logged for a trigger that is not one of model's Trigger* words.
const (
	triggerNone    = "none"    // the caller named no trigger
	triggerInvalid = "invalid" // the caller sent something that is not a trigger word
)

// knownTriggers are the words a request line may carry as its trigger. The trigger comes from the
// window, so anything else is logged as invalid: free text never reaches the log through it.
var knownTriggers = map[model.Trigger]bool{
	model.TriggerButton:                true,
	model.TriggerCmdEnter:              true,
	model.TriggerAuto:                  true,
	model.TriggerCopyKey:               true,
	model.TriggerAutoClipboard:         true,
	model.TriggerDoubleCopy:            true,
	model.TriggerPaste:                 true,
	model.TriggerDetectedSource:        true,
	model.TriggerSwap:                  true,
	model.TriggerOriginal:              true,
	model.TriggerScreenshot:            true,
	model.TriggerScreenshotRetranslate: true,
}

// triggerWord is what the request line says started the request.
func triggerWord(t model.Trigger) string {
	switch {
	case t == "":
		return triggerNone
	case knownTriggers[t]:
		return string(t)
	default:
		return triggerInvalid
	}
}

// activityLevel is the level of a request's own lines: Debug for an automatic request, Info for
// one the user asked for.
func activityLevel(auto bool) slog.Level {
	if auto {
		return slog.LevelDebug
	}
	return slog.LevelInfo
}

// logRequest writes the request line of request id, which runs on engines. Every entry point that
// opens a translation request calls it once: TranslateMulti, the single-engine Translate and the
// screenshot fan-out.
func logRequest(id string, req model.TranslateRequest, engines []string) {
	attrs := []any{
		"request", id,
		"trigger", triggerWord(req.Trigger),
		"from", string(req.From),
		"to", string(req.To),
		"engines", strings.Join(engines, ","),
		"runes", utf8.RuneCountInString(req.Text),
	}
	slog.Log(context.Background(), activityLevel(req.Auto), i18n.T("log.translate_request"), append(attrs, buildinfo.LogAttrs()...)...)
}

// logEngineResult writes the per-engine result line: how engine engineName of request requestID
// ended. A superseded engine is routine and logs at Debug whatever the request (issue #109).
func logEngineResult(engineName, requestID string, auto bool, out engineOutcome) {
	level := activityLevel(auto)
	attrs := []any{"request", requestID, "engine", engineName}
	switch out.kind {
	case outcomeSuperseded:
		level = slog.LevelDebug
		attrs = append(attrs, "outcome", "superseded")
	case outcomeCancelled:
		attrs = append(attrs, "outcome", "cancelled")
	case outcomeFailed:
		attrs = append(attrs, "outcome", "failed", "error_kind", ClassifyEngineError(out.err))
	default:
		if out.res != nil && out.res.Identity {
			attrs = append(attrs, "outcome", "identity")
		} else {
			attrs = append(attrs, "outcome", "ok")
		}
	}
	slog.Log(context.Background(), level, i18n.T("log.translate_engine_result"), attrs...)
}

// logEngineEnded records an engine that ended without a result because of its cause: the user's
// Cancel at Info, a newer request replacing it at Debug (routine). Neither is a failure. It is the
// result line for the requests that keep no history (the context retranslation and the
// back-translation); the fan-outs write theirs through recordOutcome.
func logEngineEnded(engineName string, ar *activeRequest, cause error) {
	out := engineOutcome{kind: outcomeCancelled}
	if errors.Is(cause, errSuperseded) {
		out.kind = outcomeSuperseded
	}
	logEngineResult(engineName, ar.id, false, out)
}

// logHistorySaved writes the history line of a translation History stored as row.
func logHistorySaved(requestID, engineName string, row int64) {
	slog.Info(i18n.T("log.history_saved"), "request", requestID, "engine", engineName, "history", "saved", "row", row)
}

// logHistorySkipped writes the history line of a result History did not store, with its reason.
// extra carries the duplicate's row. An engine-less line (engineName "") is about the whole request.
func logHistorySkipped(level slog.Level, requestID, engineName, reason string, extra ...any) {
	attrs := []any{"request", requestID}
	if engineName != "" {
		attrs = append(attrs, "engine", engineName)
	}
	attrs = append(attrs, "history", "skipped", "reason", reason)
	slog.Log(context.Background(), level, i18n.T("log.history_skipped"), append(attrs, extra...)...)
}

// recordOutcome is what becomes of one engine of a request, in kai.log and History (issue #128):
// its result line, then its history. A translation goes to History (saveHistory), or is held for
// an automatic request until its commit (stashAutoHistory); any other outcome is logged as skipped
// with its reason. Both fan-outs and the single-engine Translate call it once per engine, so the
// decision lives here only. seq is the request's sequence number (activeRequest.seq), which only
// the hold reads.
func (s *Service) recordOutcome(requestID string, seq uint64, auto bool, engineName string, out engineOutcome) {
	logEngineResult(engineName, requestID, auto, out)
	level := activityLevel(auto)
	switch out.kind {
	case outcomeSuperseded:
		logHistorySkipped(level, requestID, engineName, historySuperseded)
	case outcomeCancelled:
		logHistorySkipped(level, requestID, engineName, historyCancelled)
	case outcomeFailed:
		logHistorySkipped(level, requestID, engineName, historyFailed)
	default:
		if auto {
			s.stashAutoHistory(requestID, seq, out.res)
		} else {
			s.saveHistory(requestID, out.res)
		}
	}
}
