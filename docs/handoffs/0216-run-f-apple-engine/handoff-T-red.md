# Handoff-T-red: Phase 4 - Run F: Apple engine (#10 quality check, #156 decision)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (head 64ddd0a)
**Brief / wireframe reviewed:** docs/handoffs/0216-run-f-apple-engine/brief.md (amended in 24c2e06); handoff-A.md (round 2); no wireframe (no UI surface)

## A precondition
Confirmed: A returned PASS on the plan (round 2, commit 64ddd0a), with six warns. Warns 1-3 are applied in the tests below.

## The contract F implements against

The tests fix these names and values. F may choose everything else.

- **Knob:** `KAI_ENGINE_PROBE_STRATEGY`, parsed strictly in `probeConfigFromEnv` (`plan.go`), following the `KAI_ENGINE_PROBE_DEEPL` pattern. Unset or `standard` selects the standard path, which is today's behaviour. `fast` selects Apple's `.lowLatency` mode. Any other value is an error, including `1`, `Fast`, `turbo` and `lowLatency`. A session measures one strategy, so a comparison takes two sessions, one per strategy.
- **Plan:** `qualityPoint` gains a string field named `strategy`, set to `"standard"` or `"fast"` on every point. `buildQualityPlan(cfg probeConfig, includeJA bool) []qualityPoint` **keeps its signature**. The knob changes only the strategy and never the plan's points or their order.
- **es>en:** a new pair `es>en` (A warn 1: a `pairESEN` constant next to `pairENES`). In `qualityPairs` it comes right after `en>es`, so the order is en>zh-Hans, zh-Hans>en, en>es, es>en, then the optional ja>en last. It is planned at all six sizes for both strategies. The latency probe's `ladders` / `buildPlan` do not change. The existing `TestPlanDefaultLadderThenBoundary` already fails on any extra ladder pair.
- **The tagged probe** (`quality_probe_test.go`, which the suite cannot run). Its code, comments stripped, must:
  - call `engine.SetAppleFastTranslate(` and restore it with `t.Cleanup(func() { ... engine.SetAppleFastTranslate(false) ... })`;
  - reference `swiftbridge.KaiTranslateStrategy` (in `quality_probe_test.go` or `probe_test.go`) as a prerequisite (A warn 2a);
  - read a result's `.Notice` (the fallback rule).
- **Docs:** `docs/quality-limits.md` documents `KAI_ENGINE_PROBE_STRATEGY` in its run guide and has a `##`-`####` heading naming `#10` (the fast-against-standard results). `docs/engine-limits.md` has a heading naming `#156` (the batch decision).

### Behaviour F must build that no suite test can pin
The probe is tagged and makes real Apple calls, so the tests below cannot pin the following. S and the diff gate review them; the measured run is the evidence.
- A forward **or round-trip** call in a fast session whose result carries a Notice fails that point. It is logged and given its own status kind, and it is never recorded as a fast measurement.
- Each pair's one-sentence precheck runs with fast mode on. A Notice on it means the `.lowLatency` pack is missing: that pair is dropped from the plan and logged, and the session does not stop. `qualitySession.run` currently calls `Fatalf` on a planned pair that has no ready script, so F filters the plan by ready pairs in the probe; the plan builder does not do this.
- The Spanish-prose script for es>en (real Spanish text, not Apple's output) must pass the reserved-digit check. Adding it to `scripts` in `probe_test.go` does that, because `TestProbeQuality` already checks `scripts` (A warn 1).
- The probe's log lines and status lines carry the strategy, so a fast result can be told apart from a standard one in the log.

## Tests authored

All of them are in the authoritative suite: untagged files, no Apple call. They use literals and reflection, never symbols that do not exist yet, so the package compiles at RED and every other test in it still runs (run C's precedent).

| Test | File | Criterion / behaviour pinned | Tier, and why |
|---|---|---|---|
| `TestBuildQualityPlanAllPairsAllSizesOneRunEach` (amended) | plan_test.go | The plan gains es>en right after en>es: 4 pairs x 6 sizes, in order (#10's es>en pair; A warn 1) | unit: `buildQualityPlan` is pure |
| `TestBuildQualityPlanMaxRunesFilter` (amended) | plan_test.go | The 1000-rune smoke run keeps es>en's 400-rune point | unit |
| `TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict` (new) | plan_test.go | The strategy knob: default standard, `fast` opt-in, strict parse (bad values are errors, never a silent default that would measure standard and record it as fast); every planned point carries its strategy (A warn 3) | unit: `probeConfigFromEnv` and `buildQualityPlan` are pure |
| `TestBuildQualityPlanFastMatchesTheStandardPlan` (new) | plan_test.go | A fast plan has the same (pair, size) points in the same order as the standard plan, with or without ja>en. It includes en>es, es>en and a CJK pair, and the smoke filter still applies. So each fast result has a standard counterpart (#10's "fast against standard") | unit |
| `TestQualityProbeRunGuideTimeoutAndKnobs` (amended) | guard_test.go | `docs/quality-limits.md` documents `KAI_ENGINE_PROBE_STRATEGY` (A warn 3) | unit: reads text, the existing pattern |
| `TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath` (new) | guard_test.go | The probe turns fast mode on through the engine, restores it in `t.Cleanup` (A warn 2c), requires `swiftbridge.KaiTranslateStrategy` (A warn 2a) and reads `.Notice` (the brief's fallback rule) | source contract: the probe is tagged and needs real Apple calls, so this is the repo's Swift-half pattern (`pkg/swiftbridge/*_source_test.go`). It pins that the guards are present, not that they are correct. S checks that they are correct. |
| `TestFastModeResultsAndBatchDecisionAreRecorded` (new) | guard_test.go | #10's results section in `docs/quality-limits.md` and #156's decision section in `docs/engine-limits.md` exist | unit: reads text. It does not test `CHANGELOG.md`, because a release empties `[Unreleased]`, and `release.sh:489-494` already gates Known Issues |

`strategyOf` reads `qualityPoint.strategy` by reflection, so the file compiles before the field exists. At Phase 6, T replaces it with direct field access, a mechanical change that keeps the behaviour.

Not tested, on purpose: the `CHANGELOG.md` Known Issues line (see the table above), the content of the measured results, and the #156 comment text (O posts it). These are reviewed by S.

## RED confirmation

The authoritative suite was run under the run's build environment and process guard: `bash scripts/test-unit.sh`. The Swift bridge built, then `go test -vet=off ./internal/... ./pkg/... -count=1` exited 1. Only `cnb.cool/dtapp/kai/internal/engine/enginelimits` failed. All 19 other Go packages with tests returned `ok`, and there was no compile error. Because of `set -e`, the frontend and release-script steps did not run; this phase touched no file they cover. `CGO_ENABLED=1 go vet -tags enginelimits ./internal/engine/enginelimits/` passes, so the new helpers (`strategyOf`, `codeOnly`) do not clash with names in the tagged files.

Each failure, verbatim (paths shortened to the repo root):

```
--- FAIL: TestQualityProbeRunGuideTimeoutAndKnobs
    guard_test.go:289: docs/quality-limits.md: the run guide does not document KAI_ENGINE_PROBE_STRATEGY
--- FAIL: TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath
    guard_test.go:322: quality_probe_test.go never calls engine.SetAppleFastTranslate: the strategy knob cannot turn the fast mode on
    guard_test.go:326: quality_probe_test.go does not restore engine.SetAppleFastTranslate(false) in a t.Cleanup: the process-wide fast mode would leak into the other probe and cancel tests in the binary
    guard_test.go:329: neither quality_probe_test.go nor probe_test.go checks swiftbridge.KaiTranslateStrategy: an old dylib drops the strategy silently, so a fast session would measure the standard path
    guard_test.go:332: quality_probe_test.go never reads a result's Notice: a call that fell back to the standard mode would be recorded as a fast point
--- FAIL: TestFastModeResultsAndBatchDecisionAreRecorded
    guard_test.go:349: docs/quality-limits.md has no section heading naming #10
    guard_test.go:349: docs/engine-limits.md has no section heading naming #156
--- FAIL: TestBuildQualityPlanAllPairsAllSizesOneRunEach
    plan_test.go:770: buildQualityPlan(includeJA=false) has 18 points, want 24 (4 pairs x 6 sizes, one run each)
--- FAIL: TestBuildQualityPlanMaxRunesFilter
    plan_test.go:820: pair es>en: the 400-rune point is missing under MAX_RUNES=1000
--- FAIL: TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict
    plan_test.go:849: probeConfigFromEnv(KAI_ENGINE_PROBE_STRATEGY="1") = {repeats:3 ... deepl:false}, want an error (only standard or fast)
    plan_test.go:849: probeConfigFromEnv(KAI_ENGINE_PROBE_STRATEGY="turbo") = {...}, want an error (only standard or fast)
    plan_test.go:849: probeConfigFromEnv(KAI_ENGINE_PROBE_STRATEGY="Fast") = {...}, want an error (only standard or fast)
    plan_test.go:849: probeConfigFromEnv(KAI_ENGINE_PROBE_STRATEGY="lowLatency") = {...}, want an error (only standard or fast)
    plan_test.go:870: qualityPoint {pair:en>zh-Hans runes:400} has no string field strategy: every planned point must say which Apple strategy it measures (#10), so a fast result can never be read as a standard one
--- FAIL: TestBuildQualityPlanFastMatchesTheStandardPlan
    plan_test.go:902: fast plan has no es>en point; #10's quality check needs en>es, es>en and a CJK pair
FAIL	cnb.cool/dtapp/kai/internal/engine/enginelimits
```

Each failure is the missing feature's own assertion: the knob is ignored, the field is absent, the pair is absent, the guards are absent, the docs sections are absent. None is an import, typo or setup failure.

## Ready for F
RED is valid. F may implement against these tests. F edits no test file, with one exception: the probe itself (`quality_probe_test.go`, and the Spanish script in `probe_test.go`) is F's deliverable under the brief and A's "Object for Phase 7", even though Go's naming puts it in a `_test.go` file. F does not touch `plan_test.go` or `guard_test.go`.
