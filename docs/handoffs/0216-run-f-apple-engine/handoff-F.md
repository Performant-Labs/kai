# Handoff-F: Phase 6 - Run F: Apple engine (#10 quality check, #156 decision), round 2 (S rework)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (base a60eda0, T's RED)
**Issue:** #216 (stories #10, #156; epic #198)

## Round 2: S rework (docs only)

S's REWORK had two items, both in `docs/quality-limits.md`, section "Fast mode against standard (#10)". No production, probe or test file changed in this round, no table value changed, and the probe was not re-run.

1. **The load claim and "reproduce #152's scores exactly".** The paragraph after the host line now says only what was measured: the load figures bear on latency, and whether load also moves the scores was not measured. Of the four pairs #152 measured, two standard 400-rune points reproduce exactly (`en>es` 0.8700, `zh-Hans>en` 0.7000) and two differ slightly (`en>zh-Hans`, `ja>en`). The paragraph under the round-trip table now states that the cause of the two differences is open (macOS 27.0 against 27.2.1, load, or run-to-run variation). It also says #152's `en>es` row is the counterpart because the one `en>es` standard point this run measured (400 runes) matched it, and that the larger `en>es` sizes were not re-measured on this build.
2. **"How to read this", first bullet.** It is now headed "No size trend from 1,600 runes up". It keeps "flat from 1,600 runes up" for the fast mode in both pairs and limits "matches the standard mode" to `en>es`. It states the fast `es>en` drop (0.9586 at 400 to 0.8684 at 1,600), and says that whether the standard mode shows the same drop (that is, whether the drop comes from the text rather than from the fast mode or from size) is open until the standard `es>en` row is filled. "A long text in the fast mode is no worse than a short one" is removed.

Same claim, fixed too: "What is left for #10", item 1, said fast output "is expected to repeat, as the standard mode's did". It now says repeatability across sessions is untested, and that the standard mode repeated two of four 400-rune scores exactly in this run. A sweep of `docs/quality-limits.md`, `docs/engine-limits.md` and `CHANGELOG.md` for "reproduce", "exactly", "no worse than" and the load claim found no other instance.

S's advisories were not routed to F and are left as recorded in handoff-S.md. The note on "47 languages" is about evidence in handoff-F.md, not about the docs. The `measure()` latency-before-Notice order affects only the budget projection. Test trims are T's.

Tier 1 for this round, under the build env and process guard: `bash scripts/test-unit.sh` exit 0 (Go packages ok, frontend 82 files and 891 tests passed, release scripts PASS). `go test ./internal/engine/enginelimits/ -run TestFastModeResultsAndBatchDecisionAreRecorded -v` PASS.

Round 2 files changed: `docs/quality-limits.md` only (plus this handoff and the `decisions.md` entry).

## What was done
- `internal/engine/enginelimits/plan.go`: the `KAI_ENGINE_PROBE_STRATEGY` knob (`qualityStrategyEnv`; `standard` by default, `fast`, any other value an error, on the `KAI_ENGINE_PROBE_DEEPL` pattern). Adds `strategyStandard` / `strategyFast`, `probeConfig.strategy`, `pairESEN` placed right after `pairENES` in `qualityPairs`, `qualityPoint.strategy` (set on every point; `buildQualityPlan` keeps its signature, and the zero value means standard), and `qualityPhase` (the progress-file phase: `quality`, or `quality_fast`).
- `internal/engine/enginelimits/probe_test.go` (tagged): the `spanish` script, real Spanish prose for es>en with no digit or numeral, added to `scripts` so the existing reserved-digit check covers it. `TestProbeApple`'s ladders and plan are unchanged.
- `internal/engine/enginelimits/quality_probe_test.go` (tagged): the fast-mode session.
  - `useFastMode` loads the bridge, stops when `swiftbridge.KaiTranslateStrategy == nil`, calls `engine.SetAppleFastTranslate(true)`, and restores `false` in `t.Cleanup`.
  - `fastReady` / `fastPrecheck` / `fastVerdict` translate each ready pair's warm sentence forward and back in the fast mode, and drop a pair whose result carries the missing-pack Notice, an error or an empty result.
  - `TestProbeQuality` makes es>en a required pair, filters the plan to ready pairs, and logs `dropped_pairs`.
  - `fellBack`: a Notice on a measured forward or round-trip call fails the point (`t.Errorf`), writes status kind `quality_forward_fallback` / `quality_roundtrip_fallback`, and counts it in `quality_done ... fallbacks=N`. Such a point is never scored.
  - Every point log line carries `strategy=`.
- `internal/engine/enginelimits/doc.go`: names the new knob next to `KAI_ENGINE_PROBE_DEEPL`.
- `docs/quality-limits.md`: the run guide documents es>en, the strategy and its guards, the knob, the new log lines and the `quality_fast` phase. Corrects the DeepL cost estimate for five pairs. Adds a status line and a new section, "Fast mode against standard (#10)", with the measured results.
- `docs/engine-limits.md`: a new section, "Apple's batch API: not adopted (#156)", right after "Probe runs (#119)".
- `CHANGELOG.md` `[Unreleased]`: a new `### Known Issues` with the reworded #10 line (the 2dbee40 pattern, per A warn 4; released sections untouched), and a `<!-- changelog-skip: #156 #216 ... -->` comment so the PR is covered outside Known Issues. The comment deliberately does not mention `#10`, so a later PR that closes #10 is not counted as covered.

## Design decisions
- **Where the `.lowLatency` check runs.** `p.ready` accepts any non-empty answer. With fast mode on, a pair whose pack is missing passes it, because the engine falls back and succeeds. Rather than change the shared `ready`, which `TestProbeApple` and the cancel checks also use, the quality probe adds `fastReady` after it, which reads the Notice. Its precheck goes forward and back, because a point makes both calls and a pack can be missing in one direction only.
- **The bridge-symbol check runs before any call.** Without it, an old dylib would make every "fast" call silently use the standard path (`translateEntryFor`). `useFastMode` uses `p.bridgeLanguages()` to load the bridge, reusing its prerequisite message, before it reads the symbol.
- **A mid-session fallback is a test failure (`t.Errorf`), not just a log line.** The brief says the probe fails the point. The session still continues, so the other points stay usable. A pair dropped at the precheck is not a failure: the brief has the CJK pair wait.
- **The strategy goes in the status file's `phase`, not in a new `statusLine` field.** A new field would change the latency probe's documented line format (doc.go, `docs/engine-limits.md`). `quality` stays as #152/#153 wrote it, and fast sessions write `quality_fast`.
- **es>en is a required pair in both strategies.** Spanish is already required by en>es, so this adds no prerequisite.
- **Measurement scope.** The fast session ran in full. The standard counterpart for es>en exists only at 400 runes (the smoke run), because two capped standard sessions hit the quiet-machine gate (load about 58 to 63 from other sessions on this Mac). There is no pair filter, so a standard session that only covers es>en is not possible without a new knob, which this run's contract does not include. The remaining standard rows and the CJK pair are one follow-up session pair, documented in "What is left for #10".

## Reuse / extend-vs-new
Extended exactly the objects A named for Phase 7: `TestProbeQuality` / `qualitySession` (`quality_probe_test.go`), `probeConfig` / `probeConfigFromEnv`, `qualityPoint` / `buildQualityPlan` / `qualityPairs` (`plan.go`), and the `script` set (`probe_test.go`). There is no second Test function, session type, plan builder or probe file. The new helpers (`useFastMode`, `fastReady`, `fastPrecheck`, `fastVerdict`, `fellBack`, `qualityPhase`) are small functions on the same session and plan, and they reuse `prober.call`, `prober.bridgeLanguages`, `script.reversed`, `writeStatus` and `appendStatus`.

## Architecture notes for A
- Layers touched: only the opt-in probe package `internal/engine/enginelimits` (one untagged file, `plan.go`, which still imports neither the engine nor the bridge) and docs. No production package, public interface or dependency direction changed. The tagged probe already imported `engine` and `swiftbridge` (`probe_test.go`); `quality_probe_test.go` now imports `swiftbridge` too.
- The fast mode is a process-wide flag (`engine.SetAppleFastTranslate`). The probe sets it once per session, before any call, never concurrently, and restores it in `t.Cleanup`.
- Out-list respected: no change in `pkg/swiftbridge/**`, `internal/engine/*.go` outside `enginelimits`, `internal/translate/**` or `frontend/**`.

## Deviations from spec / wireframe
- `doc.go` is edited (one sentence naming the new knob). It is not in the brief's In list and not in its Out list. It follows the DEEPL knob's pattern, which A warn 3 asked for.
- #10's "fast against standard … and one CJK pair" is partly met: en>es and es>en are measured in the fast mode at all six sizes. The CJK pair could not be measured, because its `.lowLatency` packs are not installed on this Mac. es>en's standard counterpart covers 400 runes only. As the brief prescribes for a missing CJK pack, **the PR must say `Refs #10`, not `Closes #10`.** `Closes #156`, `Closes #216` and `Refs #198` stand.

## Tier 1 self-check (incl. tests now GREEN)
The authoritative suite ran under the run's build env and process guard: `bash scripts/test-unit.sh` gave `exit=0`.
```
ok   cnb.cool/dtapp/kai/internal/buildinfo
ok   cnb.cool/dtapp/kai/internal/configstore
ok   cnb.cool/dtapp/kai/internal/doublecopy
ok   cnb.cool/dtapp/kai/internal/engine
ok   cnb.cool/dtapp/kai/internal/engine/enginelimits
ok   cnb.cool/dtapp/kai/internal/events
ok   cnb.cool/dtapp/kai/internal/execkey
ok   cnb.cool/dtapp/kai/internal/historystore
ok   cnb.cool/dtapp/kai/internal/hotkey
ok   cnb.cool/dtapp/kai/internal/httplogstore
ok   cnb.cool/dtapp/kai/internal/i18n
ok   cnb.cool/dtapp/kai/internal/langpref
ok   cnb.cool/dtapp/kai/internal/model
ok   cnb.cool/dtapp/kai/internal/network
ok   cnb.cool/dtapp/kai/internal/selection
ok   cnb.cool/dtapp/kai/internal/service
ok   cnb.cool/dtapp/kai/internal/settings
ok   cnb.cool/dtapp/kai/internal/translate
ok   cnb.cool/dtapp/kai/pkg/swiftbridge
ok   cnb.cool/dtapp/kai/pkg/wails-updater-providers
 Test Files  82 passed (82)
      Tests  891 passed (891)
(release-script tests) PASS
```
T's seven tests, run with `-v`:
```
--- PASS: TestQualityProbeRunGuideTimeoutAndKnobs
--- PASS: TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath
--- PASS: TestFastModeResultsAndBatchDecisionAreRecorded
--- PASS: TestBuildQualityPlanAllPairsAllSizesOneRunEach
--- PASS: TestBuildQualityPlanMaxRunesFilter
--- PASS: TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict
--- PASS: TestBuildQualityPlanFastMatchesTheStandardPlan
ok  	cnb.cool/dtapp/kai/internal/engine/enginelimits
```
`CGO_ENABLED=1 go vet -tags enginelimits ./internal/engine/enginelimits/` passes, `gofmt -l` is empty, and `git diff --check` is clean.

**The real path, not a proxy.** The tagged probe ran against real Apple calls (host: Apple M1 Max, macOS 27.2.1 (26B131), Go go1.27.4, bridge sha256 `c341266e01ed82b86e382cb8218fc2e1d801562400db0f689ce41ade862afd50`). Raw lines follow; the Notice text is shortened.

Fast session (`KAI_ENGINE_PROBE_STRATEGY=fast`, full ladder, started 17:27 MST, PASS in 223 s):
```
PROBE load at=start load1=9.14 load5=48.02 load15=90.49 quiet=true
PROBE quality_precheck pair=en>zh-Hans strategy=fast low_latency_pack=missing stage=forward skipped=true detail="(the missing-pack Notice)"
PROBE quality_precheck pair=zh-Hans>en strategy=fast low_latency_pack=missing stage=forward skipped=true detail="(the missing-pack Notice)"
PROBE quality_precheck pair=en>es strategy=fast low_latency_pack=ok
PROBE quality_precheck pair=es>en strategy=fast low_latency_pack=ok
PROBE quality_precheck pair=ja>en strategy=fast low_latency_pack=missing stage=forward skipped=true detail="(the missing-pack Notice)"
PROBE quality_plan points=12 strategy=fast include_ja=false deepl=false dropped_pairs="en>zh-Hans,zh-Hans>en"
PROBE quality roundtrip pair=en>es runes=400 strategy=fast score=0.8900 fwd_latency_ms=1469 back_latency_ms=919
PROBE quality roundtrip pair=en>es runes=1600 strategy=fast score=0.9021 fwd_latency_ms=2019 back_latency_ms=1423
PROBE quality roundtrip pair=en>es runes=6400 strategy=fast score=0.9021 fwd_latency_ms=4818 back_latency_ms=3640
PROBE quality roundtrip pair=en>es runes=12800 strategy=fast score=0.9004 fwd_latency_ms=8732 back_latency_ms=5936
PROBE quality roundtrip pair=en>es runes=16400 strategy=fast score=0.9011 fwd_latency_ms=11102 back_latency_ms=7092
PROBE quality roundtrip pair=en>es runes=18200 strategy=fast score=0.9007 fwd_latency_ms=12298 back_latency_ms=7583
PROBE quality roundtrip pair=es>en runes=400 strategy=fast score=0.9586 fwd_latency_ms=941 back_latency_ms=980
PROBE quality roundtrip pair=es>en runes=1600 strategy=fast score=0.8684 fwd_latency_ms=1345 back_latency_ms=1693
PROBE quality roundtrip pair=es>en runes=6400 strategy=fast score=0.8657 fwd_latency_ms=3158 back_latency_ms=4347
PROBE quality roundtrip pair=es>en runes=12800 strategy=fast score=0.8671 fwd_latency_ms=5765 back_latency_ms=9268
PROBE quality roundtrip pair=es>en runes=16400 strategy=fast score=0.8692 fwd_latency_ms=7318 back_latency_ms=14699
PROBE quality roundtrip pair=es>en runes=18200 strategy=fast score=0.8691 fwd_latency_ms=7792 back_latency_ms=12625
PROBE quality_done elapsed_s=223 strategy=fast partial=false fallbacks=0 load1=27.75
```
All 12 `PROBE quality structural` lines read `dropped=[] reordered=false repeated_sentences=0 repeated_paragraphs=0`.

Standard smoke session (`KAI_ENGINE_PROBE_MAX_RUNES=1000`, started 17:37 MST, PASS in 117 s):
```
PROBE load at=start load1=51.04 load5=39.24 load15=61.69 quiet=false
PROBE quality_plan points=5 strategy=standard include_ja=true deepl=false dropped_pairs=""
PROBE quality roundtrip pair=en>zh-Hans runes=400 strategy=standard score=0.7568 fwd_latency_ms=5174 back_latency_ms=5248
PROBE quality roundtrip pair=zh-Hans>en runes=400 strategy=standard score=0.7000 fwd_latency_ms=14448 back_latency_ms=13305
PROBE quality roundtrip pair=en>es runes=400 strategy=standard score=0.8700 fwd_latency_ms=6103 back_latency_ms=3450
PROBE quality roundtrip pair=es>en runes=400 strategy=standard score=0.9561 fwd_latency_ms=4374 back_latency_ms=6203
PROBE quality roundtrip pair=ja>en runes=400 strategy=standard score=0.5556 fwd_latency_ms=12285 back_latency_ms=12646
PROBE quality_done elapsed_s=117 strategy=standard partial=false fallbacks=0 load1=27.35
```
Two capped standard attempts (`KAI_ENGINE_PROBE_MAX_RUNES=6400`, 17:31 and 17:39 MST) stopped before any Apple call: `probe stopped: the 1-minute load average is 63.11, above 10, after waiting 5m0s` (the second; the first gave up at about 58).

## Evidence appendix
`docs/handoffs/0216-run-f-apple-engine/evidence.md`: the fast-mode flag, the old-dylib downgrade, the nil symbol, the fallback's Notice, the `ready` precheck's acceptance rule, `run`'s stop on a pair with no script, and the chunk loop's source pinning and in-flight bound for #156.

## Tests that look wrong (for T)
None. Two notes for T's Phase 6:
- `strategyOf` (plan_test.go) can now switch to direct field access (`pt.strategy`), as T's RED handoff planned.
- `qualityPhase` (plan.go) is a new pure helper that no test covers yet. A one-line test (`standard` gives `quality`, `fast` gives `quality_fast`, `""` gives `quality`) would pin the status-file contract the docs describe.

## Known issues
- **#10 stays open (`Refs #10`).** The CJK pair is not measured: this Mac lacks the `.lowLatency` packs for Chinese and Japanese, and installing them is the owner's action in System Settings > General > Language & Region > Translation Languages. es>en's standard counterpart above 400 runes is not measured either: the quiet-machine gate refused both capped sessions while other sessions loaded the Mac. Both gaps close with the follow-up session pair described in `docs/quality-limits.md`, "What is left for #10".
- The round-trip score cannot rank the two modes. Fast scores about 0.03 higher in en>es, which reflects more literal output, not better output. DeepL's reference signal (`KAI_ENGINE_PROBE_DEEPL=1`, billed, roughly $2.80 for the two Latin pairs in one session) was not run without the operator's approval. The docs and the changelog keep the setting's "lower quality" label.
- Notes for O: tick #10's six shipped checklist items (A warn 6). Post the #156 comment below. The PR body should say `Refs #10`, `Closes #156`, `Closes #216`, `Refs #198`.

Draft comment for #156 (O posts it):

> Decision recorded in `docs/engine-limits.md`, "Apple's batch API: not adopted (#156)": Kai keeps sending each Apple chunk as its own call and does not use `translate(batch:)` / `translations(from:)`. Latency: no gain. In #10's one-off probe, one batch call of four 1,500-character parts took 24.1 s, and four separate calls took 23.2 s; Apple serializes requests. The same-source-language requirement is compatible as built, because the chunk loop pins the source after chunk 1 (`internal/translate/service_chunk.go:110-140`). The batch API's cancel drain and quality were not measured, because nothing adopts it. The adopted speed lever is #10's `.lowLatency` mode. Reopen if a macOS release runs batch parts at the same time, and measure with a gated probe in `internal/engine/enginelimits` first.

## Files changed
- `CHANGELOG.md`
- `docs/engine-limits.md`
- `docs/quality-limits.md`
- `internal/engine/enginelimits/doc.go`
- `internal/engine/enginelimits/plan.go`
- `internal/engine/enginelimits/probe_test.go` (the tagged probe's script set: F's deliverable per T's RED handoff and A's Object for Phase 7; not a suite test)
- `internal/engine/enginelimits/quality_probe_test.go` (the tagged probe itself: F's deliverable, as above)

Run artifacts: `docs/handoffs/0216-run-f-apple-engine/handoff-F.md`, `evidence.md`, and the `decisions.md` entry.
