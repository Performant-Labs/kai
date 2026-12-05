//go:build enginelimits && darwin

package enginelimits

// The Apple quality probe (issues #152/#153, epic #151): does translation quality degrade before
// Apple's Translation.framework fails outright, on input that still succeeds? Opt-in exactly like
// TestProbeApple: build tag enginelimits (darwin) AND KAI_ENGINE_PROBE=1. See
// docs/quality-limits.md for the exact command and the knobs. It shares TestMain, the prober, the
// scripts (latin/cjk/latinES/japanese) and buildInput with probe_test.go, and the budget/settle/
// status mechanics (shouldStart, projectPoint, settle, statusLine) with the latency probe's
// session, rather than reimplementing any of it — this file adds only what #152/#153 need beyond
// that: the per-point flow (forward call, structural check, round trip, optional DeepL reference)
// and its own plan (buildQualityPlan, plan.go), which has no ladder repeats or boundary phase.
//
// At each planned (pair, size) point:
//  1. translate forward with Apple (prober.call) and run checkStructure on the result, logging
//     enough of the output for a human to read directly when a defect fired (#152's "direct read");
//  2. translate the forward result back to the source language (a second Apple call) and score it
//     against the original input with similarity (plan.go) — a round-trip drift score;
//  3. with KAI_ENGINE_PROBE_DEEPL=1, call DeepL on the same source text (engine.NewDeepL, config
//     loaded the same way internal/service/engine_wrapper.go loads it) and score Apple's forward
//     result against DeepL's with the same similarity helper (#153's divergence signal). Off by
//     default: #152's checks above cost nothing and make no DeepL call.
//
// KAI_ENGINE_PROBE_STRATEGY=fast (issue #10) runs the same plan with Apple's .lowLatency mode on
// (engine.SetAppleFastTranslate, restored off when the test ends). Two things can make such a
// session measure the standard path while calling it fast, and the probe refuses both: a bridge
// without kai_translate_strategy (the engine then drops the strategy and says so only in a Debug
// line), which stops the session before any call; and the engine's missing-pack fallback, which
// re-runs the call in the standard mode and marks the result with a Notice. Each pair's one-sentence
// precheck (forward and back) runs in the fast mode first, and a Notice there means the pair's
// .lowLatency pack is missing: that pair is dropped from the plan and logged. A Notice on a measured
// call fails that point: it is logged, written with its own status kind, and never recorded as a
// fast measurement.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"cnb.cool/dtapp/kai/internal/buildinfo"
	"cnb.cool/dtapp/kai/internal/configstore"
	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
	"cnb.cool/dtapp/kai/pkg/swiftbridge"
)

// reversed returns the script with source and target swapped, for the round-trip call: the same
// prose, the same pair's two codes, in the other direction. Sentences and separators are unchanged
// (only used to build the *forward* input; the round trip translates whatever Apple returned).
func (s script) reversed() script {
	s.from, s.to = s.to, s.from
	s.fromCode, s.toCode = s.toCode, s.fromCode
	return s
}

// translateFunc is one text translated from -> to, the shape deeplRef returns: enough to score
// against Apple's own result with similarity, and nothing engine-specific leaks into qualitySession.
type translateFunc func(ctx context.Context, text string, from, to model.Language) (string, error)

// deeplRef opens the app's own config database (buildinfo.DBDir, ~/.kai.dev or ~/.kai) and builds
// the DeepL engine from its "deepl" row, exactly the way internal/service/engine_wrapper.go and
// internal/translate/service.go load an engine: configstore.Open then GetEngineByName. Called only
// when cfg.deepl (KAI_ENGINE_PROBE_DEEPL=1); a missing or key-less row stops the run with the cause,
// since the operator asked for the DeepL reference explicitly.
func deeplRef(t *testing.T) translateFunc {
	t.Helper()
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatalf("probe prerequisite failed: %s=1 but $HOME could not be resolved: %v", qualityDeeplEnv, err)
	}
	dbPath := filepath.Join(buildinfo.DBDir(home), "config.db")
	store, err := configstore.Open(dbPath)
	if err != nil {
		t.Fatalf("probe prerequisite failed: %s=1 but opening %s failed: %v", qualityDeeplEnv, dbPath, err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	row, err := store.GetEngineByName(ctx, "deepl")
	if err != nil {
		t.Fatalf("probe prerequisite failed: %s=1 but reading the deepl engine from %s failed: %v", qualityDeeplEnv, dbPath, err)
	}
	if row == nil || row.APIKey == "" {
		t.Fatalf("probe prerequisite failed: %s=1 but %s has no deepl engine with an API key configured. "+
			"Configure DeepL in Kai's own Settings first (internal/engine/deepl.go reads it the normal way; nothing new to wire).",
			qualityDeeplEnv, dbPath)
	}
	tr := engine.NewDeepL(row, http.DefaultClient)
	return func(ctx context.Context, text string, from, to model.Language) (string, error) {
		res, err := tr.Translate(ctx, model.TranslateRequest{Text: text, From: from, To: to})
		if err != nil {
			return "", err
		}
		return res.Result, nil
	}
}

// snippet returns up to n runes of s, so a PROBE log line carries enough of a defective output for
// a human to read directly (#152's "direct read" requirement), without dumping the whole thing.
func snippet(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

// snippetList joins snippet(x, each) for every x, for logging a short list of repeated units.
func snippetList(xs []string, each int) string {
	if len(xs) == 0 {
		return "-"
	}
	parts := make([]string, len(xs))
	for i, x := range xs {
		parts[i] = snippet(x, each)
	}
	return strings.Join(parts, " | ")
}

// qualitySession is one #152/#153 run: as many quality-probe points as the budget and the ready
// scripts allow, in plan order (cheapest size first per pair). It has no ladder repeats and no
// boundary phase (buildQualityPlan is a flat list), so it is simpler than session, but reuses the
// same budget/settle/status building blocks that session uses.
type qualitySession struct {
	p         *prober
	cfg       probeConfig
	started   time.Time
	scripts   map[string]script
	deepl     translateFunc // nil unless cfg.deepl and configured (deeplRef)
	msPerRune map[string][]float64
	lastKind  string // drives settle before the next point; "" before the first
	partial   bool
	fallbacks int // points whose Apple call fell back to the standard mode (a Notice): none measured
}

func (qs *qualitySession) elapsed() time.Duration { return time.Since(qs.started) }
func (qs *qualitySession) elapsedS() int          { return int(qs.elapsed().Seconds()) }
func (qs *qualitySession) budgetLeftS() int {
	return max(0, int((qs.cfg.budget - qs.elapsed()).Seconds()))
}

// warm is the one-sentence request settle drains the framework's queue with, the same pattern
// session.warm uses.
func (qs *qualitySession) warm(s script) func() (time.Duration, error) {
	return func() (time.Duration, error) {
		res, d, err := qs.p.call(s, s.warm, precheckCeiling)
		if err == nil && res.Result == "" {
			err = errors.New("empty result")
		}
		qs.p.t.Logf("PROBE quality_warm pair=%s latency_ms=%d error=%q", s.pair(), d.Milliseconds(), errText(err))
		return d, err
	}
}

// writeStatus appends one line to the progress file, reusing appendStatus/statusLine as-is (the
// latency probe's watcher can tail the same file).
func (qs *qualitySession) writeStatus(pt qualityPoint, kind string, latency time.Duration, load1 float64) {
	if err := appendStatus(qs.cfg.statusPath, statusLine{
		Time: time.Now(), ElapsedS: qs.elapsedS(), Phase: qualityPhase(pt.strategy), Pair: pt.pair, Runes: pt.runes,
		LatencyMs: latency.Milliseconds(), Kind: kind, Load1: load1, Next: "-", BudgetLeftS: qs.budgetLeftS(),
	}); err != nil {
		qs.p.t.Logf("PROBE quality_status_error path=%q error=%q", qs.cfg.statusPath, err.Error())
	}
}

// admit lets the framework settle after the previous point (settle: a pause, or a queue drain after
// an error) and reports whether the budget still has room for pt. A quality point costs roughly
// double a plain probe point (forward call plus round trip), so it projects 2x projectPoint's
// latency-probe estimate; the DeepL call, when on, runs over the network and is not Apple-bound, so
// it is not part of this projection.
func (qs *qualitySession) admit(pt qualityPoint) bool {
	if qs.elapsed() >= qs.cfg.budget {
		return false
	}
	if qs.lastKind != "" {
		began := time.Now()
		drain := settle(qs.lastKind, realClock{}, qs.warm(qs.scripts[pt.pair]))
		qs.p.t.Logf("PROBE quality_settle after=%s queue_drain=%s waited_ms=%d", qs.lastKind, drain, time.Since(began).Milliseconds())
	}
	projected := 2 * projectPoint(pt.runes, qs.msPerRune[pt.pair])
	return shouldStart(qs.elapsed(), qs.cfg.budget, projected)
}

// measure runs one quality-probe point: forward translate, structural check, round trip, and
// (cfg.deepl) the DeepL reference call. Any Apple-call failure stops that point (logged, status
// written) rather than the whole session: a run that fails midway still leaves every point before
// it usable.
func (qs *qualitySession) measure(s script, pt qualityPoint) {
	t := qs.p.t
	text, paragraphs := s.buildInput(pt.runes)
	load1 := loadAvg(t)[0]

	fwd, fwdLatency, err := qs.p.call(s, text, pointCeiling)
	if err != nil {
		qs.lastKind = kindError
		t.Logf("PROBE quality_error pair=%s runes=%d strategy=%s stage=forward latency_ms=%d error=%q", pt.pair, pt.runes, pt.strategy, fwdLatency.Milliseconds(), err.Error())
		qs.writeStatus(pt, "quality_forward_error", fwdLatency, load1)
		return
	}
	qs.lastKind = kindPass
	// Recorded before the Notice check on purpose: msPerRune only projects the time budget, and a
	// call that fell back took this long, as the pair's next call likely will. The point itself is
	// never scored (fellBack).
	qs.msPerRune[pt.pair] = append(qs.msPerRune[pt.pair], float64(fwdLatency.Milliseconds())/float64(pt.runes))
	if fwd.Notice != "" {
		qs.fellBack(pt, "forward", fwd.Notice, fwdLatency, load1)
		return
	}

	d := checkStructure(text, fwd.Result, paragraphs)
	t.Logf("PROBE quality structural pair=%s runes=%d strategy=%s paragraphs=%d dropped=%v reordered=%t repeated_sentences=%d repeated_paragraphs=%d latency_ms=%d",
		pt.pair, pt.runes, pt.strategy, paragraphs, d.Dropped, d.Reordered, len(d.RepeatedSentences), len(d.RepeatedParagraphs), fwdLatency.Milliseconds())
	if d.any() {
		// Enough of the actual output for a human to read directly and judge fluency (#152's brief),
		// not just the boolean verdict above.
		t.Logf("PROBE quality structural_detail pair=%s runes=%d strategy=%s repeated_sentences=%q repeated_paragraphs=%q output_sample=%q",
			pt.pair, pt.runes, pt.strategy, snippetList(d.RepeatedSentences, 200), snippetList(d.RepeatedParagraphs, 200), snippet(fwd.Result, 1200))
	}

	back, backLatency, err := qs.p.call(s.reversed(), fwd.Result, pointCeiling)
	if err != nil {
		qs.lastKind = kindError
		t.Logf("PROBE quality_error pair=%s runes=%d strategy=%s stage=roundtrip latency_ms=%d error=%q", pt.pair, pt.runes, pt.strategy, backLatency.Milliseconds(), err.Error())
		qs.writeStatus(pt, "quality_roundtrip_error", fwdLatency+backLatency, load1)
		return
	}
	qs.lastKind = kindPass
	if back.Notice != "" {
		qs.fellBack(pt, "roundtrip", back.Notice, fwdLatency+backLatency, load1)
		return
	}
	roundTrip := similarity(text, back.Result)
	t.Logf("PROBE quality roundtrip pair=%s runes=%d strategy=%s score=%.4f fwd_latency_ms=%d back_latency_ms=%d",
		pt.pair, pt.runes, pt.strategy, roundTrip, fwdLatency.Milliseconds(), backLatency.Milliseconds())

	if qs.deepl != nil {
		dctx, cancel := context.WithTimeout(context.Background(), pointCeiling)
		deeplText, derr := qs.deepl(dctx, text, s.from, s.to)
		cancel()
		if derr != nil {
			t.Logf("PROBE quality_error pair=%s runes=%d strategy=%s stage=deepl error=%q", pt.pair, pt.runes, pt.strategy, derr.Error())
		} else {
			divergence := similarity(fwd.Result, deeplText)
			t.Logf("PROBE quality deepl_divergence pair=%s runes=%d strategy=%s score=%.4f", pt.pair, pt.runes, pt.strategy, divergence)
		}
	}

	qs.writeStatus(pt, "quality_pass", fwdLatency+backLatency, load1)
}

// fellBack fails a point whose Apple call (stage forward or roundtrip) came back with a Notice:
// the engine's missing-pack fallback re-ran it in the standard mode (apple_speed.go,
// translateWithSpeedMode), so the point did not measure the strategy it is labelled with. It is
// logged, written with its own status kind, counted, and never scored. The call completed, so the
// framework is idle and the next point needs only settle's pause.
func (qs *qualitySession) fellBack(pt qualityPoint, stage, notice string, latency time.Duration, load1 float64) {
	qs.lastKind = kindPass
	qs.fallbacks++
	qs.p.t.Errorf("PROBE quality_fallback pair=%s runes=%d strategy=%s stage=%s latency_ms=%d notice=%q: the engine fell back to the standard mode, so this point is not a %s measurement and is not recorded",
		pt.pair, pt.runes, pt.strategy, stage, latency.Milliseconds(), notice, pt.strategy)
	qs.writeStatus(pt, "quality_"+stage+"_fallback", latency, load1)
}

// run works through plan in order, admitting each point against the budget and stopping (not
// failing) the session once the cap is reached.
func (qs *qualitySession) run(plan []qualityPoint) {
	for i, pt := range plan {
		s, ok := qs.scripts[pt.pair]
		if !ok {
			qs.p.t.Fatalf("probe bug: the quality plan has pair %s, which has no ready script", pt.pair)
		}
		if !qs.admit(pt) {
			qs.exhausted(plan[i:])
			return
		}
		qs.measure(s, pt)
	}
}

// exhausted logs what the budget cap left unmeasured and marks the session partial.
func (qs *qualitySession) exhausted(remaining []qualityPoint) {
	qs.partial = true
	parts := make([]string, len(remaining))
	for i, pt := range remaining {
		parts[i] = fmt.Sprintf("%s %d", pt.pair, pt.runes)
	}
	qs.p.t.Logf("PROBE quality_budget_exhausted elapsed_s=%d remaining=%q", qs.elapsedS(), strings.Join(parts, ", "))
}

// finish logs the session's end state. It runs deferred, so a run the probe stops early (budget or
// a Fatalf) still reports what it measured as partial.
func (qs *qualitySession) finish() {
	t := qs.p.t
	if t.Failed() {
		qs.partial = true
	}
	l := loadAvg(t)
	t.Logf("PROBE quality_done elapsed_s=%d strategy=%s partial=%t fallbacks=%d load1=%.2f", qs.elapsedS(), qs.cfg.strategy, qs.partial, qs.fallbacks, l[0])
}

// useFastMode is a fast session's setup (issue #10), before any Apple call. It loads the bridge
// and requires kai_translate_strategy: without it the engine drops the strategy with no Notice
// (translateEntryFor, apple_speed.go), so every "fast" point would measure the standard path. It
// then turns the engine's process-wide fast mode on, and off again when the test ends, so it never
// leaks into the other probe and cancel tests in the binary. The session runs its calls one at a
// time, so no call sees the flag change under it.
func useFastMode(t *testing.T, p *prober) {
	t.Helper()
	p.bridgeLanguages() // swiftbridge.Init; stops with the cause when the bridge does not load
	if swiftbridge.KaiTranslateStrategy == nil {
		t.Fatalf("probe prerequisite failed: %s=%s, but the loaded Swift bridge has no kai_translate_strategy, so the engine would drop the strategy and measure the standard path. Rebuild the bridge: (cd pkg/swiftbridge/scripts && bash ./build.sh)",
			qualityStrategyEnv, strategyFast)
	}
	engine.SetAppleFastTranslate(true)
	t.Cleanup(func() { engine.SetAppleFastTranslate(false) })
}

// fastReady is a fast session's .lowLatency pack check (issue #10), run on the scripts p.ready
// found ready (whose own prechecks already ran in the fast mode). For each pair it translates the
// one-sentence warm text forward and back, the two directions a point calls, with the fast mode on.
// A Notice on either means the engine fell back to the standard mode because that direction's
// .lowLatency pack is missing; an error or an empty result means the pair cannot run. Either way
// the pair is logged and left out, and the session goes on with the rest. It returns the pairs that
// can be measured in the fast mode.
func fastReady(p *prober, ready []script) []script {
	t := p.t
	t.Helper()
	var out []script
	for _, s := range ready {
		if pack, stage, detail := fastPrecheck(p, s); pack != "ok" {
			t.Logf("PROBE quality_precheck pair=%s strategy=%s low_latency_pack=%s stage=%s skipped=true detail=%q", s.pair(), strategyFast, pack, stage, detail)
			continue
		}
		t.Logf("PROBE quality_precheck pair=%s strategy=%s low_latency_pack=ok", s.pair(), strategyFast)
		out = append(out, s)
	}
	return out
}

// fastPrecheck translates s's warm sentence forward, then Apple's result back, in the fast mode.
// It returns "ok", or the first failing stage (forward or roundtrip) with its verdict and detail.
func fastPrecheck(p *prober, s script) (pack, stage, detail string) {
	fwd, _, err := p.call(s, s.warm, precheckCeiling)
	if pack, detail := fastVerdict(fwd, err); pack != "ok" {
		return pack, "forward", detail
	}
	back, _, err := p.call(s.reversed(), fwd.Result, precheckCeiling)
	if pack, detail := fastVerdict(back, err); pack != "ok" {
		return pack, "roundtrip", detail
	}
	return "ok", "", ""
}

// fastVerdict reads one fast-mode precheck call: "error" when it failed or came back empty,
// "missing" when its Notice says the engine fell back to the standard mode (the .lowLatency pack is
// not installed), "ok" otherwise.
func fastVerdict(res *model.TranslateResult, err error) (pack, detail string) {
	switch {
	case err != nil:
		return "error", err.Error()
	case res.Result == "":
		return "error", "empty result"
	case res.Notice != "":
		return "missing", res.Notice
	}
	return "ok", ""
}

// TestProbeQuality is #152/#153's probe. It shares its gate (KAI_ENGINE_PROBE=1), prerequisites and
// scripts with TestProbeApple, but plans and runs independently (buildQualityPlan, qualitySession):
// it never calls buildPlan or session, and TestProbeApple never calls buildQualityPlan or
// qualitySession, so a session of one never contends with a session of the other beyond the
// prerequisites they share.
func TestProbeQuality(t *testing.T) {
	if os.Getenv(gateEnv) != "1" {
		t.Skip("set " + gateEnv + "=1 to run the Apple quality probe (the full command is in docs/quality-limits.md)")
	}
	started := time.Now()
	cfg, err := probeConfigFromEnv(os.Getenv)
	if err != nil {
		t.Fatalf("probe settings: %v", err)
	}
	for _, s := range scripts {
		for _, sentence := range append([]string{s.warm}, s.sentences...) {
			if strings.ContainsAny(sentence, reservedDigits) {
				t.Fatalf("probe bug: %s sentence %q contains a digit or a numeral; digits are reserved for the paragraph numbers", s.name, sentence)
			}
		}
	}
	logHost(t, cfg)
	waitQuiet(t, cfg)
	p := &prober{t: t, tr: engine.NewApple()}
	if cfg.strategy == strategyFast {
		useFastMode(t, p)
	}
	_, ready := p.ready([]script{latin, cjk, latinES, spanish}, japanese)
	if cfg.strategy == strategyFast {
		ready = fastReady(p, ready)
	}
	includeJA := slices.ContainsFunc(ready, func(s script) bool { return s.pair() == pairJAEN })
	plan := buildQualityPlan(cfg, includeJA)
	// A fast session drops a pair whose .lowLatency pack is missing (fastReady), so the plan keeps
	// only the pairs that have a ready script; the plan builder itself knows nothing of packs.
	var dropped []string
	plan = slices.DeleteFunc(plan, func(pt qualityPoint) bool {
		ok := slices.ContainsFunc(ready, func(s script) bool { return s.pair() == pt.pair })
		if !ok && !slices.Contains(dropped, pt.pair) {
			dropped = append(dropped, pt.pair)
		}
		return !ok
	})
	t.Logf("PROBE quality_plan points=%d strategy=%s include_ja=%t deepl=%t dropped_pairs=%q", len(plan), cfg.strategy, includeJA, cfg.deepl, strings.Join(dropped, ","))
	if len(plan) == 0 {
		t.Fatalf("probe plan: no quality-probe points (check %s, and the PROBE quality_precheck lines)", maxRunesEnv)
	}

	var deepl translateFunc
	if cfg.deepl {
		deepl = deeplRef(t)
	}

	qs := &qualitySession{p: p, cfg: cfg, started: started, scripts: map[string]script{}, deepl: deepl, msPerRune: map[string][]float64{}}
	for _, s := range ready {
		qs.scripts[s.pair()] = s
	}
	defer qs.finish()
	qs.run(plan)
}
