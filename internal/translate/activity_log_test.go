package translate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"

	"cnb.cool/dtapp/kai/internal/buildinfo"
	"cnb.cool/dtapp/kai/internal/events"
	"cnb.cool/dtapp/kai/internal/historystore"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #128: kai.log says what happened to every translation, so it can be compared with History.
// For each request it carries three kinds of line, all joined by the request id:
//
//	the request line      request=<id> trigger=<word> from=<lang> to=<lang> engines=<names> runes=<n>
//	a per-engine result   request=<id> engine=<name> outcome=ok|failed|cancelled|identity
//	                      (failed also error_kind=<model.ErrorKind*>)
//	a history line        request=<id> engine=<name> history=saved row=<history.db id>
//	                      request=<id> engine=<name> history=skipped reason=<word> [row=<the duplicate's id>]
//
// The skip reasons are fixed snake_case words: duplicate, identity, cancelled, failed,
// auto_superseded and auto_not_committed (the window's own, see TranslateWrapper). Keys are literal
// ASCII and messages are localized (the issue #16 line), so these tests, like the gap-listing
// script, match attributes and never the message. The text itself is never logged (issues #11,
// #203). The trigger reaches the backend as the request's JSON "trigger" field, which is how the
// window sends it; these tests build requests from JSON for that reason.
//
// Levels follow logEngineEnded's rule (issue #109): a request the user asked for logs at Info. An
// automatic request (issue #57) logs its request and result lines at Debug, and only its settled
// commit or drop at Info, so a burst of translate-as-you-type does not flood the log.

// activityLog is a goroutine-safe log sink: the engines log from their own goroutines.
type activityLog struct {
	mu sync.Mutex
	b  strings.Builder
}

func (a *activityLog) Write(p []byte) (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.b.Write(p)
}

func (a *activityLog) String() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.b.String()
}

func (a *activityLog) lines() []string {
	var out []string
	for _, l := range strings.Split(a.String(), "\n") {
		if strings.TrimSpace(l) != "" {
			out = append(out, l)
		}
	}
	return out
}

// hasAttr reports whether line carries the attribute kv ("key=value") as a whole token.
func hasAttr(line, kv string) bool {
	return regexp.MustCompile(`(^|\s)` + regexp.QuoteMeta(kv) + `(\s|$)`).MatchString(line)
}

// find returns the first line carrying every attribute, or "".
func (a *activityLog) find(attrs ...string) string {
next:
	for _, l := range a.lines() {
		for _, kv := range attrs {
			if !hasAttr(l, kv) {
				continue next
			}
		}
		return l
	}
	return ""
}

// await is find, polled for up to two seconds: the result and history lines are written on the
// engine's goroutine.
func (a *activityLog) await(attrs ...string) string {
	deadline := time.Now().Add(2 * time.Second)
	for {
		if l := a.find(attrs...); l != "" || time.Now().After(deadline) {
			return l
		}
		time.Sleep(time.Millisecond)
	}
}

// captureActivity routes slog to a fresh sink at level for the test.
func captureActivity(t *testing.T, level slog.Level) *activityLog {
	t.Helper()
	a := &activityLog{}
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(a, &slog.HandlerOptions{Level: level})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return a
}

// reqJSON builds a request the way the window's binding call delivers it.
func reqJSON(t *testing.T, s string) model.TranslateRequest {
	t.Helper()
	var r model.TranslateRequest
	if err := json.Unmarshal([]byte(s), &r); err != nil {
		t.Fatalf("request JSON: %v", err)
	}
	return r
}

// rowID is the history.db id of the one row whose text or result holds keyword.
func rowID(t *testing.T, hist *historystore.Store, keyword string) int64 {
	t.Helper()
	rows, err := hist.QueryByKeyword(context.Background(), keyword, 50, 0)
	if err != nil {
		t.Fatalf("QueryByKeyword: %v", err)
	}
	if len(rows) != 1 {
		t.Fatalf("%d history rows hold %q, want 1", len(rows), keyword)
	}
	return rows[0].ID
}

func row(id int64) string { return "row=" + strconv.FormatInt(id, 10) }

// AC: a translation done through a trigger produces a request line, a per-engine result line and
// a history line, joined by the request id, and none of them carries the text.
func TestAButtonTranslationLogsItsRequestTheEngineResultAndTheSavedRow(t *testing.T) {
	const text = "Necesito los puntos clave de tus cambios"
	svc, em, hist := newCancelService(t, probeEngine())
	log := captureActivity(t, slog.LevelInfo)
	if _, err := svc.TranslateMulti(reqJSON(t, `{"text":"`+text+`","from":"es","to":"en","engine":"","request_id":"req-act-button","trigger":"button"}`)); err != nil {
		t.Fatal(err)
	}
	settled(t, em, "req-act-button")

	request := log.await("request=req-act-button", "trigger=button")
	if request == "" {
		t.Fatalf("no Info request line with request=req-act-button trigger=button:\n%s", log)
	}
	for _, want := range []string{"from=es", "to=en", "engines=probe", "runes=" + strconv.Itoa(utf8.RuneCountInString(text)), "commit=" + buildCommitForTest()} {
		if !hasAttr(request, want) {
			t.Errorf("request line lacks %q: %s", want, request)
		}
	}
	if log.await("request=req-act-button", "engine=probe", "outcome=ok") == "" {
		t.Errorf("no Info result line request=req-act-button engine=probe outcome=ok:\n%s", log)
	}
	id := rowID(t, hist, "puntos clave")
	if log.await("request=req-act-button", "engine=probe", "history=saved", row(id)) == "" {
		t.Errorf("no Info history line request=req-act-button engine=probe history=saved %s:\n%s", row(id), log)
	}
	for _, leak := range []string{text, "puntos clave"} {
		if strings.Contains(log.String(), leak) {
			t.Errorf("the log carries the text or the result (%q):\n%s", leak, log)
		}
	}
}

// buildCommitForTest is the commit attribute the build stamps on every line (buildinfo.LogAttrs);
// never empty ("unknown" in a test binary), so it is a whole token.
func buildCommitForTest() string {
	attrs := buildinfo.LogAttrs()
	for i := 0; i+1 < len(attrs); i += 2 {
		if attrs[i] == "commit" {
			return attrs[i+1].(string)
		}
	}
	return ""
}

// AC: unit tests for the skip reasons in saveHistory. Each reason is driven through the entry
// point that produces it, and must name the request and the engine.
func TestEveryHistorySkipReasonIsLoggedWithTheRequest(t *testing.T) {
	t.Run("identity", func(t *testing.T) {
		svc, em, _ := newCancelService(t, probeEngine())
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Good morning to all of you","from":"en","to":"en","request_id":"req-skip-identity","trigger":"button"}`))
		settled(t, em, "req-skip-identity")
		if log.await("request=req-skip-identity", "engine=probe", "outcome=identity") == "" {
			t.Errorf("no result line outcome=identity:\n%s", log)
		}
		if log.await("request=req-skip-identity", "engine=probe", "history=skipped", "reason=identity") == "" {
			t.Errorf("no history line history=skipped reason=identity:\n%s", log)
		}
	})

	t.Run("duplicate", func(t *testing.T) {
		svc, em, hist := newCancelService(t, probeEngine())
		log := captureActivity(t, slog.LevelInfo)
		body := `"text":"Una frase repetida dos veces","from":"es","to":"en","trigger":"button"`
		_, _ = svc.TranslateMulti(reqJSON(t, `{`+body+`,"request_id":"req-dup-1"}`))
		settled(t, em, "req-dup-1")
		_, _ = svc.TranslateMulti(reqJSON(t, `{`+body+`,"request_id":"req-dup-2"}`))
		settled(t, em, "req-dup-2")
		first := rowID(t, hist, "repetida")
		if log.await("request=req-dup-1", "history=saved", row(first)) == "" {
			t.Errorf("the first translation's line lacks history=saved %s:\n%s", row(first), log)
		}
		if log.await("request=req-dup-2", "engine=probe", "history=skipped", "reason=duplicate", row(first)) == "" {
			t.Errorf("no history line history=skipped reason=duplicate naming the existing %s:\n%s", row(first), log)
		}
	})

	t.Run("failed", func(t *testing.T) {
		cause := errors.New("upstream said no")
		svc, em, _ := newCancelService(t, failingEngine{name: "probe", err: cause})
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Esto no se traduce","from":"es","to":"en","request_id":"req-skip-failed","trigger":"button"}`))
		settled(t, em, "req-skip-failed")
		if log.await("request=req-skip-failed", "engine=probe", "outcome=failed", "error_kind="+ClassifyEngineError(cause)) == "" {
			t.Errorf("no result line outcome=failed error_kind=%s:\n%s", ClassifyEngineError(cause), log)
		}
		if log.await("request=req-skip-failed", "engine=probe", "history=skipped", "reason=failed") == "" {
			t.Errorf("no history line history=skipped reason=failed:\n%s", log)
		}
	})

	t.Run("cancelled", func(t *testing.T) {
		eng := newHonoring("probe")
		svc, em, _ := newCancelService(t, eng)
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Esto se cancela","from":"es","to":"en","request_id":"req-skip-cancel","trigger":"button"}`))
		<-eng.started
		svc.CancelTranslate("req-skip-cancel", "")
		waitUntil(t, "the cancelled result", func() bool { return len(em.resultsFor("req-skip-cancel", "probe")) == 1 })
		if log.await("request=req-skip-cancel", "engine=probe", "outcome=cancelled") == "" {
			t.Errorf("no result line outcome=cancelled:\n%s", log)
		}
		if log.await("request=req-skip-cancel", "engine=probe", "history=skipped", "reason=cancelled") == "" {
			t.Errorf("no history line history=skipped reason=cancelled:\n%s", log)
		}
	})

	// A manual request another one replaces while it runs is not a failure, and its result line is
	// routine (Debug, issue #109); its history line is the only Info line that says why no row
	// exists for it, so the gap tool does not list it with no reason.
	t.Run("superseded", func(t *testing.T) {
		var calls atomic.Int32
		firstStarted := make(chan struct{})
		eng := &fakeEngine{name: "probe", run: func(ctx context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
			if calls.Add(1) == 1 {
				close(firstStarted)
				<-ctx.Done()
				return nil, fmt.Errorf("%s", ctx.Err().Error())
			}
			return okResult("second"), nil
		}}
		svc, em, _ := newCancelService(t, eng)
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Primera peticion manual","from":"es","to":"en","request_id":"req-sup-old","trigger":"button"}`))
		<-firstStarted
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Segunda peticion manual","from":"es","to":"en","request_id":"req-sup-new","trigger":"button"}`))
		settled(t, em, "req-sup-new")
		if log.await("request=req-sup-old", "engine=probe", "history=skipped", "reason=superseded") == "" {
			t.Fatalf("no Info history line request=req-sup-old engine=probe history=skipped reason=superseded:\n%s", log)
		}
		if l := log.find("request=req-sup-old", "outcome=superseded"); l != "" {
			t.Errorf("a superseded result line is routine and must not reach Info: %s", l)
		}
	})

	// History's own failure is the one skip the user cannot see in the window: the result line says
	// ok, so the history line must say the row was not stored.
	t.Run("store_failed", func(t *testing.T) {
		svc, em, hist := newCancelService(t, probeEngine())
		log := captureActivity(t, slog.LevelInfo)
		if err := hist.Close(); err != nil {
			t.Fatalf("closing the history store: %v", err)
		}
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Esto no se puede guardar","from":"es","to":"en","request_id":"req-skip-store","trigger":"button"}`))
		settled(t, em, "req-skip-store")
		if log.await("request=req-skip-store", "engine=probe", "history=skipped", "reason=store_failed") == "" {
			t.Fatalf("no Info history line request=req-skip-store engine=probe history=skipped reason=store_failed:\n%s", log)
		}
		if l := log.find("request=req-skip-store", "history=saved"); l != "" {
			t.Errorf("a row that was not stored is logged as saved: %s", l)
		}
	})
}

// The single-engine Translate has no request id of its own (issue #109), but its history line
// still joins a request line: both carry one id the backend generated.
func TestASingleEngineTranslationLogsARequestTheHistoryLineJoins(t *testing.T) {
	svc, _, hist := newCancelService(t, probeEngine())
	log := captureActivity(t, slog.LevelInfo)
	if _, err := svc.Translate(reqJSON(t, `{"text":"Un solo motor traduce esto","from":"es","to":"en","engine":"probe"}`)); err != nil {
		t.Fatal(err)
	}
	saved := log.await("engine=probe", "history=saved", row(rowID(t, hist, "solo motor")))
	m := regexp.MustCompile(`(^|\s)request=(\S+)`).FindStringSubmatch(saved)
	if m == nil {
		t.Fatalf("no history=saved line with a request id:\n%s", log)
	}
	if triggerOf(log, m[2]) == "" {
		t.Errorf("no request line (with a trigger) for request=%s:\n%s", m[2], log)
	}
}

// triggerOf is the trigger word of request id's request line, or "".
func triggerOf(log *activityLog, id string) string {
	for _, l := range log.lines() {
		if !hasAttr(l, "request="+id) {
			continue
		}
		if m := regexp.MustCompile(`(^|\s)trigger=(\S+)`).FindStringSubmatch(l); m != nil {
			return m[2]
		}
	}
	return ""
}

// AC: the screenshot trigger. The flow names its own trigger in the backend, and its saved row is
// logged against the id its pushes carry.
func TestAScreenshotTranslationLogsItsRequestResultAndSavedRow(t *testing.T) {
	svc, _, hist := newCancelService(t, probeEngine())
	svc.registry.RegisterOcr(fakeOCR{text: "Texto que salio de una captura"})
	svc.captureRegion = func(context.Context) ([]byte, error) { return []byte("png"), nil }
	log := captureActivity(t, slog.LevelInfo)
	res, err := svc.ScreenshotTranslate(events.ScreenshotSessionScreenshot)
	if err != nil || res == nil || res.RequestID == "" {
		t.Fatalf("ScreenshotTranslate = %+v, %v", res, err)
	}
	id := res.RequestID
	if log.await("request="+id, "trigger=screenshot") == "" {
		t.Errorf("no request line request=%s trigger=screenshot:\n%s", id, log)
	}
	if log.await("request="+id, "engine=probe", "outcome=ok") == "" {
		t.Errorf("no result line request=%s engine=probe outcome=ok:\n%s", id, log)
	}
	if log.await("request="+id, "engine=probe", "history=saved", row(rowID(t, hist, "captura"))) == "" {
		t.Errorf("no history line request=%s history=saved with the row id:\n%s", id, log)
	}
}

// The trigger comes from the window, so it is a fixed word or nothing: whatever else a caller
// sends never reaches the log, and the request line is still written.
func TestATriggerThatIsNotAFixedWordIsNotLogged(t *testing.T) {
	svc, em, _ := newCancelService(t, probeEngine())
	log := captureActivity(t, slog.LevelInfo)
	_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Hola de nuevo amigos","from":"es","to":"en","request_id":"req-bad-trigger","trigger":"Mi contrasena es LibelulaAzul"}`))
	settled(t, em, "req-bad-trigger")
	line := log.await("request=req-bad-trigger", "engines=probe")
	if line == "" {
		t.Fatalf("no request line for request=req-bad-trigger:\n%s", log)
	}
	if !strings.Contains(line, "trigger=") {
		t.Errorf("the request line has no trigger attribute: %s", line)
	}
	for _, leak := range []string{"LibelulaAzul", "contrasena"} {
		if strings.Contains(log.String(), leak) {
			t.Errorf("the caller's trigger text reached the log (%q):\n%s", leak, log)
		}
	}
}

// AC (auto trigger): an automatic request has the same three lines, at Debug, and its history line
// is written by the commit, not before.
func TestAnAutomaticTranslationLogsItsRequestAndResultAndTheCommitLogsTheRow(t *testing.T) {
	svc, em, hist := newCancelService(t, probeEngine())
	log := captureActivity(t, slog.LevelDebug)
	_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Escribo mientras pienso","from":"es","to":"en","request_id":"req-auto-1","auto":true,"trigger":"auto"}`))
	settled(t, em, "req-auto-1")
	if log.await("request=req-auto-1", "trigger=auto") == "" {
		t.Errorf("no request line request=req-auto-1 trigger=auto:\n%s", log)
	}
	if log.await("request=req-auto-1", "engine=probe", "outcome=ok") == "" {
		t.Errorf("no result line request=req-auto-1 outcome=ok:\n%s", log)
	}
	if l := log.find("request=req-auto-1", "history=saved"); l != "" {
		t.Fatalf("history=saved logged before the commit: %s", l)
	}
	if svc.CommitAutoHistory("req-auto-1") != 1 {
		t.Fatal("CommitAutoHistory saved nothing")
	}
	if log.await("request=req-auto-1", "engine=probe", "history=saved", row(rowID(t, hist, "mientras pienso"))) == "" {
		t.Errorf("the commit logged no history=saved line with the row id:\n%s", log)
	}
}

// AC: unit tests for the skip reasons in CommitAutoHistory. An automatic request that a newer one
// replaced is settled as auto_superseded, at Info, whether a manual request dropped it or the
// window asked to commit it after all.
func TestAnAutomaticRequestThatWasReplacedIsLoggedAsSuperseded(t *testing.T) {
	t.Run("a manual request drops it", func(t *testing.T) {
		svc, em, _ := newCancelService(t, probeEngine())
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Texto a medio escribir","from":"es","to":"en","request_id":"req-auto-drop","auto":true,"trigger":"auto"}`))
		settled(t, em, "req-auto-drop")
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Texto escrito entero","from":"es","to":"en","request_id":"req-manual-after","trigger":"cmd_enter"}`))
		settled(t, em, "req-manual-after")
		if log.await("request=req-auto-drop", "history=skipped", "reason=auto_superseded") == "" {
			t.Errorf("no Info line request=req-auto-drop history=skipped reason=auto_superseded:\n%s", log)
		}
	})

	t.Run("the commit of a replaced request", func(t *testing.T) {
		svc, em, _ := newCancelService(t, probeEngine())
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Primera pausa","from":"es","to":"en","request_id":"req-auto-old","auto":true,"trigger":"auto"}`))
		settled(t, em, "req-auto-old")
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Primera pausa y segunda","from":"es","to":"en","request_id":"req-auto-new","auto":true,"trigger":"auto"}`))
		settled(t, em, "req-auto-new")
		log := captureActivity(t, slog.LevelInfo)
		if got := svc.CommitAutoHistory("req-auto-old"); got != 0 {
			t.Fatalf("the replaced request committed %d rows", got)
		}
		if log.await("request=req-auto-old", "history=skipped", "reason=auto_superseded") == "" {
			t.Errorf("no Info line request=req-auto-old history=skipped reason=auto_superseded:\n%s", log)
		}
	})

	// The newest automatic request holds nothing when its engines all failed. Committing it is not
	// being replaced: its own lines already say what happened, so it must not be called superseded.
	t.Run("the commit of the newest request that failed", func(t *testing.T) {
		svc, em, _ := newCancelService(t, failingEngine{name: "probe", err: errors.New("upstream said no")})
		log := captureActivity(t, slog.LevelInfo)
		_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"Texto que no se traduce","from":"es","to":"en","request_id":"req-auto-failed","auto":true,"trigger":"auto"}`))
		settled(t, em, "req-auto-failed")
		if got := svc.CommitAutoHistory("req-auto-failed"); got != 0 {
			t.Fatalf("a request with nothing held committed %d rows", got)
		}
		if l := log.find("request=req-auto-failed", "reason=auto_superseded"); l != "" {
			t.Errorf("the newest request, which failed, is logged as superseded: %s", l)
		}
	})
}

// AC: a burst of auto-translations does not flood the log. At the default level (Info) a burst
// costs the same lines whatever its length: the settled commit, not one line per pause.
func TestABurstOfAutomaticTranslationsLogsOnlyTheSettledCommitAtInfo(t *testing.T) {
	burst := func(t *testing.T, n int) (lines int, log *activityLog) {
		t.Helper()
		svc, em, _ := newCancelService(t, probeEngine())
		log = captureActivity(t, slog.LevelInfo)
		last := ""
		text := "Hola"
		for i := range n {
			last = "req-burst-" + strconv.Itoa(n) + "-" + strconv.Itoa(i)
			text += " y mas"
			_, _ = svc.TranslateMulti(reqJSON(t, `{"text":"`+text+`","from":"es","to":"en","request_id":"`+last+`","auto":true,"trigger":"auto"}`))
			settled(t, em, last)
		}
		if svc.CommitAutoHistory(last) != 1 {
			t.Fatalf("the last request of a burst of %d committed nothing", n)
		}
		if log.await("request="+last, "history=saved") == "" {
			t.Errorf("burst of %d: the settled commit has no Info history=saved line:\n%s", n, log)
		}
		return len(log.lines()), log
	}
	short, _ := burst(t, 2)
	long, log := burst(t, 12)
	if long != short {
		t.Errorf("a burst of 12 automatic translations wrote %d Info lines, a burst of 2 wrote %d; want the same (no line per pause):\n%s", long, short, log)
	}
}
