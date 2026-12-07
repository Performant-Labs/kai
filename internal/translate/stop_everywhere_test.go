package translate

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/events"
	"cnb.cool/dtapp/kai/internal/historystore"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #245 (run K: #232, #129, ADR-0001 #163), T RED. Screenshot OCR and grammar correction can
// be stopped, and none of the screenshot, OCR or correction paths has a fixed time limit.
//
// The tests drive the service through its entry points (ScreenshotTranslate, Ocr, CorrectSource,
// CancelTranslate) with engines that block until their context ends, and observe it through the
// emitter seam, the activity log (activity_log.go's lines, matched by attribute) and History.
// They use only names that exist before the change, so the package compiles at RED:
//
//   - the correction request id travels in the request's JSON field "request_id" (the window sends
//     it that way, like every other request id), so the test builds the request from JSON;
//   - the cancelled correction status is the literal "cancelled" (model.CorrectionCancelled).
//
// No test waits for a fixed limit to pass: a deadline is read with ctx.Deadline(), and every wait
// is a bounded poll that fails, never a sleep that hopes.

// ---- fakes -------------------------------------------------------------------------------

// stoppableOCR blocks in Recognize until its ctx ends (it records that) or the test releases it.
// Like the LLM engines it loses the error chain on the way out ("%s").
type stoppableOCR struct {
	name     string
	started  chan struct{}
	sawDone  chan struct{}
	release  chan struct{}
	startOne sync.Once
	doneOne  sync.Once
}

func newStoppableOCR(name string) *stoppableOCR {
	return &stoppableOCR{name: name, started: make(chan struct{}), sawDone: make(chan struct{}), release: make(chan struct{})}
}

func (o *stoppableOCR) Name() string { return o.name }

func (o *stoppableOCR) Recognize(ctx context.Context, _ model.OcrRequest) (*model.OcrResult, error) {
	o.startOne.Do(func() { close(o.started) })
	select {
	case <-ctx.Done():
		o.doneOne.Do(func() { close(o.sawDone) })
		return nil, fmt.Errorf("%s", ctx.Err().Error())
	case <-o.release:
		return nil, errors.New("released by the test")
	}
}

// deadlineOCR records whether the ctx it was handed carries a deadline, then answers at once.
type deadlineOCR struct {
	name        string
	calls       atomic.Int32
	hadDeadline atomic.Bool
}

func (o *deadlineOCR) Name() string { return o.name }

func (o *deadlineOCR) Recognize(ctx context.Context, _ model.OcrRequest) (*model.OcrResult, error) {
	o.calls.Add(1)
	if _, ok := ctx.Deadline(); ok {
		o.hadDeadline.Store(true)
	}
	return &model.OcrResult{Engine: o.name, Text: "Texto reconocido en la captura"}, nil
}

// countingEngine is a translation engine that answers at once and counts its calls.
func countingEngine(name string, calls *atomic.Int32) *fakeEngine {
	return &fakeEngine{name: name, run: func(_ context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
		calls.Add(1)
		return &model.TranslateResult{Result: "translated " + req.Text, From: req.From, To: req.To, Text: req.Text}, nil
	}}
}

// stoppableCorrector is a correction provider that blocks until its ctx ends (it records that) or
// the test releases it.
type stoppableCorrector struct {
	started  chan struct{}
	sawDone  chan struct{}
	release  chan struct{}
	startOne sync.Once
	doneOne  sync.Once
}

func newStoppableCorrector() *stoppableCorrector {
	return &stoppableCorrector{started: make(chan struct{}), sawDone: make(chan struct{}), release: make(chan struct{})}
}

func (c *stoppableCorrector) Name() string { return "stoppable" }
func (c *stoppableCorrector) Availability(model.Language) engine.CorrectionStatus {
	return engine.CorrectionAvailable
}
func (c *stoppableCorrector) Correct(ctx context.Context, _ engine.CorrectRequest) (string, error) {
	c.startOne.Do(func() { close(c.started) })
	select {
	case <-ctx.Done():
		c.doneOne.Do(func() { close(c.sawDone) })
		return "", fmt.Errorf("%s", ctx.Err().Error())
	case <-c.release:
		return fixedMX, nil
	}
}

// deadlineCorrector records whether the ctx it was handed carries a deadline, then answers.
type deadlineCorrector struct {
	calls       atomic.Int32
	hadDeadline atomic.Bool
}

func (c *deadlineCorrector) Name() string { return "deadline" }
func (c *deadlineCorrector) Availability(model.Language) engine.CorrectionStatus {
	return engine.CorrectionAvailable
}
func (c *deadlineCorrector) Correct(ctx context.Context, _ engine.CorrectRequest) (string, error) {
	c.calls.Add(1)
	if _, ok := ctx.Deadline(); ok {
		c.hadDeadline.Store(true)
	}
	return fixedMX, nil
}

// ---- helpers -----------------------------------------------------------------------------

// within waits for ch to close, for at most d; false when it did not.
func within(ch <-chan struct{}, d time.Duration) bool {
	select {
	case <-ch:
		return true
	case <-time.After(d):
		return false
	}
}

// noLineAt fails for every captured line at level (for example "ERROR"): a cancel is never a failure.
func noLineAt(t *testing.T, log *activityLog, level string) {
	t.Helper()
	for _, l := range log.lines() {
		if hasAttr(l, "level="+level) {
			t.Errorf("a %s line was logged; a cancel is not a failure:\n%s", level, l)
		}
	}
}

// requestLineFor returns the request line (logRequest) of request id, or "".
func requestLineFor(log *activityLog, id string) string {
	for _, l := range log.lines() {
		if hasAttr(l, "request="+id) && strings.Contains(l, " engines=") {
			return l
		}
	}
	return ""
}

// correctionReqJSON builds a correction request the way the window's binding call delivers it.
func correctionReqJSON(t *testing.T, s string) model.CorrectionRequest {
	t.Helper()
	var r model.CorrectionRequest
	if err := json.Unmarshal([]byte(s), &r); err != nil {
		t.Fatalf("correction request JSON: %v", err)
	}
	return r
}

// ---- criterion 1: screenshot OCR stops by its request id ---------------------------------

// AC 1, AC 4, AC 5 (first Go bullet, OCR): OCR runs under the screenshot request's own context.
// The window knows the id from the first push (the image); a cancel by that id ends the OCR
// engine's ctx, the flow ends quietly (no error, no further push), nothing is translated or written
// to History, and the result line says cancelled at Info with no Error line.
func TestScreenshotOCRStopsWhenItsRequestIsCancelled(t *testing.T) {
	var translated atomic.Int32
	svc, em, hist := newCancelService(t, countingEngine("probe", &translated))
	ocr := newStoppableOCR("stubocr")
	svc.registry.RegisterOcr(ocr)
	svc.captureRegion = func(context.Context) ([]byte, error) { return []byte("png"), nil }
	log := captureActivity(t, slog.LevelInfo)

	var (
		res      *model.ScreenshotResult
		err      error
		finished = make(chan struct{})
	)
	go func() {
		defer close(finished)
		res, err = svc.ScreenshotTranslate(events.ScreenshotSessionScreenshot)
	}()
	// However the test ends, the flow is let go and joined, so nothing of it outlives the test.
	t.Cleanup(func() {
		close(ocr.release)
		within(finished, 5*time.Second)
	})

	waitUntil(t, "the image push", func() bool { return len(em.screenshots()) > 0 })
	id := em.screenshots()[0].RequestID
	if id == "" {
		t.Fatal("the image push carries no request id; the window cannot stop the OCR without it")
	}
	if !within(ocr.started, 5*time.Second) {
		t.Fatal("the OCR engine was never called")
	}
	if !svc.CancelTranslate(id, "") {
		t.Errorf("CancelTranslate(%q, \"\") = false while OCR runs; want true", id)
	}
	if !within(ocr.sawDone, 5*time.Second) {
		t.Fatal("the OCR engine never saw its context end: the cancel did not reach Recognize (OCR must run under the request's ctx)")
	}
	if !within(finished, 5*time.Second) {
		t.Fatal("ScreenshotTranslate did not return after the cancel")
	}
	if err != nil || res != nil {
		t.Errorf("ScreenshotTranslate = %+v, %v; a cancelled OCR returns neither a result nor an error", res, err)
	}
	if shots := em.screenshots(); len(shots) != 1 {
		t.Errorf("%d screenshot pushes, want only the image push (a cancelled OCR pushes nothing): %+v", len(shots), shots)
	}
	if n := translated.Load(); n != 0 {
		t.Errorf("the translation engine ran %d times after a cancelled OCR, want 0", n)
	}
	if n := historyRows(t, hist, ""); n != 0 {
		t.Errorf("%d History rows after a cancelled OCR, want 0", n)
	}
	line := log.await("request="+id, "engine=stubocr", "outcome=cancelled")
	if line == "" {
		t.Errorf("no result line request=%s engine=stubocr outcome=cancelled:\n%s", id, log)
	} else if !hasAttr(line, "level=INFO") {
		t.Errorf("the cancelled OCR line is not at Info (the level of a cancelled translation): %s", line)
	}
	if l := requestLineFor(log, id); l != "" {
		t.Errorf("a cancelled OCR wrote a translation request line: %s", l)
	}
	noLineAt(t, log, "ERROR")
	waitUntil(t, "the registry to empty", func() bool { return svc.activeRequestCount() == 0 })
}

// ---- criterion 3: no fixed time limit -------------------------------------------------------

// AC 3, AC 5 (second Go bullet): neither the region capture nor the OCR of the screenshot flow runs
// under a fixed deadline (today: a 30 s WithTimeout on the flow, and the built-in 60 s + 10 s OCR
// limit when TimeoutSec is unset).
func TestScreenshotFlowHasNoFixedDeadline(t *testing.T) {
	var translated atomic.Int32
	svc, _, _ := newCancelService(t, countingEngine("probe", &translated))
	ocr := &deadlineOCR{name: "deadlineocr"}
	svc.registry.RegisterOcr(ocr)
	var captureHadDeadline atomic.Bool
	svc.captureRegion = func(ctx context.Context) ([]byte, error) {
		if _, ok := ctx.Deadline(); ok {
			captureHadDeadline.Store(true)
		}
		return []byte("png"), nil
	}
	if _, err := svc.ScreenshotTranslate(events.ScreenshotSessionScreenshot); err != nil {
		t.Fatalf("ScreenshotTranslate: %v", err)
	}
	if captureHadDeadline.Load() {
		t.Error("the region capture's ctx has a deadline; the screenshot flow must have no fixed time limit (ADR-0001)")
	}
	if ocr.calls.Load() != 1 {
		t.Fatalf("OCR called %d times, want 1", ocr.calls.Load())
	}
	if ocr.hadDeadline.Load() {
		t.Error("the OCR engine's ctx has a deadline with TimeoutSec unset; there must be no Go-side deadline")
	}
}

// AC 3: the Ocr binding (no window, so no registry entry) also hands its engine a ctx without a
// deadline when the request sets no TimeoutSec.
func TestOcrHasNoFixedDeadline(t *testing.T) {
	svc, _, _ := newCancelService(t)
	ocr := &deadlineOCR{name: "deadlineocr"}
	svc.registry.RegisterOcr(ocr)
	if _, err := svc.Ocr(model.OcrRequest{ImageData: []byte("png"), Engine: "deadlineocr"}); err != nil {
		t.Fatalf("Ocr: %v", err)
	}
	if ocr.calls.Load() != 1 {
		t.Fatalf("OCR called %d times, want 1", ocr.calls.Load())
	}
	if ocr.hadDeadline.Load() {
		t.Error("Ocr hands its engine a ctx with a deadline (the built-in 60 s + 10 s); want none")
	}
}

// ---- criterion 1: the region picker's Esc is a cancel ------------------------------------

// AC 1 (capture), AC 4, AC 5: capture has no window, so its stop is the native picker's Esc. The
// real engine.CaptureRegion runs here, against a stand-in screencapture that exits 1 as the picker
// does when the user presses Esc (the existing comment in CaptureRegion states that exit status).
// The flow ends quietly with (nil, nil), as a superseded run does: no request is opened, nothing is
// pushed, OCR never runs, no History row, a cancelled result line at Info, and no Error line (the
// callers in hotkey/manager.go and main.go log any returned error at Error).
func TestARegionPickerEscIsACancelNotAFailure(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("engine.CaptureRegion runs the macOS screencapture picker only")
	}
	dir := t.TempDir()
	picker := filepath.Join(dir, "screencapture")
	if err := os.WriteFile(picker, []byte("#!/bin/sh\n# The region picker after the user pressed Esc.\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)

	var translated atomic.Int32
	svc, em, hist := newCancelService(t, countingEngine("probe", &translated))
	ocr := &deadlineOCR{name: "deadlineocr"}
	svc.registry.RegisterOcr(ocr)
	log := captureActivity(t, slog.LevelInfo)

	res, err := svc.ScreenshotTranslate(events.ScreenshotSessionScreenshot)
	if err != nil || res != nil {
		t.Errorf("ScreenshotTranslate after a picker Esc = %+v, %v; want nil, nil (a cancel, not a failure)", res, err)
	}
	if shots := em.screenshots(); len(shots) != 0 {
		t.Errorf("%d screenshot pushes after a picker Esc, want none", len(shots))
	}
	if n := ocr.calls.Load(); n != 0 {
		t.Errorf("OCR ran %d times after a picker Esc, want 0", n)
	}
	if n := historyRows(t, hist, ""); n != 0 {
		t.Errorf("%d History rows after a picker Esc, want 0", n)
	}
	if n := svc.activeRequestCount(); n != 0 {
		t.Errorf("%d requests open after a picker Esc, want none (the request opens only after a region is chosen)", n)
	}
	line := log.find("outcome=cancelled")
	if line == "" {
		t.Errorf("no outcome=cancelled line for the picker Esc:\n%s", log)
	} else if !hasAttr(line, "level=INFO") || !strings.Contains(line, "request=") {
		t.Errorf("the capture cancel line is not an Info result line with a request id: %s", line)
	}
	noLineAt(t, log, "ERROR")
}

// ---- criterion 2: grammar correction stops by its request id ------------------------------

// AC 2, AC 4, AC 5 (first Go bullet, correction): CorrectSource is a registry request named by the
// request's request_id. Cancelling it ends the provider's ctx, the answer is "cancelled" with the
// text exactly as it came (so the window does not translate), nothing is written to History, the
// result line says cancelled at Info, and there is no failure line.
func TestCorrectionIsCancelledByItsRequestID(t *testing.T) {
	const id = "corr-stop-1"
	hist, err := historystore.Open("")
	if err != nil {
		t.Fatalf("historystore.Open: %v", err)
	}
	t.Cleanup(func() { _ = hist.Close() })
	pc := newStoppableCorrector()
	svc := newCorrectService(t, &fakeCorrector{}, spanishEverywhere())
	svc.corrector = pc
	svc.history = hist
	log := captureActivity(t, slog.LevelInfo)

	req := correctionReqJSON(t, `{"text":"`+badMX+`","from":"es-MX","request_id":"`+id+`"}`)
	var (
		got      model.Correction
		finished = make(chan struct{})
	)
	go func() {
		defer close(finished)
		got = svc.CorrectSource(req)
	}()
	t.Cleanup(func() {
		close(pc.release)
		within(finished, 5*time.Second)
	})

	if !within(pc.started, 5*time.Second) {
		t.Fatal("the corrector was never called")
	}
	if !svc.CancelTranslate(id, "") {
		t.Errorf("CancelTranslate(%q, \"\") = false while the correction runs; the correction must be a request named by its request_id", id)
	}
	if !within(pc.sawDone, 2*time.Second) {
		t.Fatal("the corrector never saw its context end: the cancel did not reach the correction")
	}
	if !within(finished, 5*time.Second) {
		t.Fatal("CorrectSource did not return after the cancel")
	}
	if got.Status != model.CorrectionStatus("cancelled") {
		t.Errorf("Status = %q, want \"cancelled\" (do not translate)", got.Status)
	}
	if got.Corrected || got.Text != badMX || len(got.Changes) != 0 {
		t.Errorf("a cancelled correction must leave the text as it came: %+v", got)
	}
	if n := historyRows(t, hist, ""); n != 0 {
		t.Errorf("%d History rows after a cancelled correction, want 0", n)
	}
	line := log.await("request="+id, "outcome=cancelled")
	if line == "" {
		t.Errorf("no result line request=%s outcome=cancelled:\n%s", id, log)
	} else if !hasAttr(line, "level=INFO") {
		t.Errorf("the cancelled correction line is not at Info: %s", line)
	}
	noLineAt(t, log, "WARN")
	noLineAt(t, log, "ERROR")
	waitUntil(t, "the registry to empty", func() bool { return svc.activeRequestCount() == 0 })
}

// AC 3, AC 5 (second Go bullet): the correction runs under the request's own cancellable context,
// with no fixed deadline (today: the 30 s defaultCorrectTimeout).
func TestCorrectionContextHasNoDeadline(t *testing.T) {
	dc := &deadlineCorrector{}
	svc := newCorrectService(t, &fakeCorrector{}, spanishEverywhere())
	svc.corrector = dc
	got := correct(svc, badMX, model.ESMX)
	if dc.calls.Load() != 1 {
		t.Fatalf("corrector called %d times, want 1 (answer %+v)", dc.calls.Load(), got)
	}
	if dc.hadDeadline.Load() {
		t.Error("the corrector's ctx has a deadline; a correction has no fixed time limit (ADR-0001)")
	}
	if !got.Corrected {
		t.Errorf("the correction was not applied: %+v", got)
	}
}
