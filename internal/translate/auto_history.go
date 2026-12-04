package translate

import (
	"log/slog"

	"cnb.cool/dtapp/kai/internal/model"
)

// The history of automatic translations (issue #57).
//
// While the user types, the window translates by itself after each pause. Writing every one of those
// would fill the history with half-typed sentences, so an automatic request (TranslateRequest.Auto)
// keeps what its engines produced in memory instead, for the newest such request only. The window
// asks to write it (CommitAutoHistory) once the text has stopped changing. A newer request, automatic
// or not, replaces what was waiting, so a text that was still being typed is never saved.
//
// What becomes of a held result goes to kai.log too (issue #128), as the history line of its
// request: saved by the commit (saveHistory), or skipped as auto_superseded when a newer request
// replaced it. Only the settled commit or drop logs at Info. A held result replaced by the next
// pause's logs at Debug, like the automatic request's own lines, so a burst of typing costs the
// default log no more than its one settled commit.

// heldRow is a held result that was let go, for its history line.
type heldRow struct {
	id     string
	engine string
}

// stashAutoHistory holds res for request id, whose sequence number is seq. The rows belong to the
// newest request: a result of an older one (a smaller seq) is ignored, and a newer one replaces
// what an older one left. Ordering is by seq, never by when the call happens to arrive, so a slow
// engine of a superseded request that lands late cannot take the rows from the request that
// replaced it.
func (s *Service) stashAutoHistory(id string, seq uint64, res *model.TranslateResult) {
	if res == nil {
		return
	}
	var dropped []heldRow
	s.autoMu.Lock()
	switch {
	case seq < s.autoSeq:
		dropped = append(dropped, heldRow{id: id, engine: res.Engine})
	default:
		if seq > s.autoSeq || s.autoID != id {
			dropped = heldRows(s.autoID, s.autoRows)
			s.autoSeq, s.autoID, s.autoRows = seq, id, nil
		}
		s.autoRows = append(s.autoRows, res)
	}
	s.autoMu.Unlock()
	logAutoSuperseded(slog.LevelDebug, dropped)
}

// dropAutoHistory forgets what an automatic request was holding, because the request with sequence
// number seq (one the user asked for) replaces it. Anything older that lands later is ignored. The
// request that was waiting is settled here, so its line is at Info.
func (s *Service) dropAutoHistory(seq uint64) {
	s.autoMu.Lock()
	if seq > s.autoSeq {
		s.autoSeq = seq
	}
	dropped := heldRows(s.autoID, s.autoRows)
	s.autoID, s.autoRows = "", nil
	s.autoMu.Unlock()
	logAutoSuperseded(slog.LevelInfo, dropped)
}

// noteAutoRequest records id as the newest automatic request opened (issue #128). It holds nothing
// until an engine of it succeeds, so CommitAutoHistory needs this to tell a request that produced
// nothing to hold from one a newer request replaced.
func (s *Service) noteAutoRequest(id string) {
	s.autoMu.Lock()
	s.autoLast = id
	s.autoMu.Unlock()
}

// CommitAutoHistory writes to the history what the automatic request id produced, and reports how
// many results it handed to the history (the history itself skips an identical earlier one). It
// writes nothing for a request that a newer one replaced, nor for an unknown one, and a second call
// for the same id writes nothing. A request a newer one replaced is logged as auto_superseded at
// Info: the window settled it. The newest request that holds nothing (its engines failed or were
// cancelled, or it was committed already) logs nothing more: its own lines already say so.
func (s *Service) CommitAutoHistory(id string) int {
	if id == "" {
		return 0
	}
	s.autoMu.Lock()
	if s.autoID != id {
		newest := s.autoLast == id
		s.autoMu.Unlock()
		if !newest {
			logHistorySkipped(slog.LevelInfo, id, "", historyAutoSuperseded)
		}
		return 0
	}
	rows := s.autoRows
	s.autoID, s.autoRows = "", nil
	s.autoMu.Unlock()
	for _, r := range rows {
		s.saveHistory(id, r)
	}
	return len(rows)
}

// heldRows names the results request id was holding, one per engine.
func heldRows(id string, rows []*model.TranslateResult) []heldRow {
	if id == "" {
		return nil
	}
	out := make([]heldRow, 0, len(rows))
	for _, r := range rows {
		out = append(out, heldRow{id: id, engine: r.Engine})
	}
	return out
}

// logAutoSuperseded writes the history line of each held result a newer request replaced.
func logAutoSuperseded(level slog.Level, rows []heldRow) {
	for _, r := range rows {
		logHistorySkipped(level, r.id, r.engine, historyAutoSuperseded)
	}
}
