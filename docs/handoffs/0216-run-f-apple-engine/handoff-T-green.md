# Handoff-T-green: Phase 7 - Run F: Apple engine (#10 quality check, #156 decision)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (head 41be731 plus T's test edit below)
**Issue:** #216 (stories #10, #156; epic #198)
**Handoff-F reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-F.md
**Handoff-T-red:** docs/handoffs/0216-run-f-apple-engine/handoff-T-red.md

## GREEN confirmation
The authoritative suite, `bash scripts/test-unit.sh`, ran under the run's build env and process guard: `exit=0`. 20 Go packages `ok` (including `internal/engine/enginelimits`), frontend `82 files / 891 tests passed`, release-script tests `PASS`. This matches F's report; no discrepancy.

All seven Phase-4 tests pass (`go test ./internal/engine/enginelimits/ -v`): TestQualityProbeRunGuideTimeoutAndKnobs, TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath, TestFastModeResultsAndBatchDecisionAreRecorded, TestBuildQualityPlanAllPairsAllSizesOneRunEach, TestBuildQualityPlanMaxRunesFilter, TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict, TestBuildQualityPlanFastMatchesTheStandardPlan.

**Spot-check that the tests fail when the behaviour is removed** (temporary edits to `plan.go`, restored byte for byte from a scratch copy; `git diff -- plan.go` against HEAD is empty):
- strategy knob ignored (`cfg.strategy = strategyFast` removed): `TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict` FAILS.
- `qualityPhase` returns `quality` for fast: `TestQualityPhaseNamesTheStrategyInTheStatusFile` FAILS.
- es>en dropped from `qualityPairs`: `TestBuildQualityPlanAllPairsAllSizesOneRunEach`, `TestBuildQualityPlanMaxRunesFilter`, `TestBuildQualityPlanFastMatchesTheStandardPlan` FAIL.

## Test changes in this phase (T owns tests; no production code touched)
In `internal/engine/enginelimits/plan_test.go` only:
1. `strategyOf` (the reflection shim that let the package compile at RED) is removed; callers read `pt.strategy` directly, and the unused `reflect` import is gone. Mechanical, behaviour unchanged.
2. New `TestQualityPhaseNamesTheStrategyInTheStatusFile`: `standard` gives `quality`, `fast` gives `quality_fast`, `""` gives `quality`. This covers F's note that `qualityPhase` had no test and pins the status-file contract `docs/quality-limits.md` documents. Unit tier: the helper is pure.

## Tier 1 results
| Check | Command | Result |
|---|---|---|
| Full suite | `bash scripts/test-unit.sh` (guarded) | exit 0, PASS |
| Package after T's edit | `go test -vet=off ./internal/engine/enginelimits/ -count=1` | ok |
| Tagged probe compiles and vets | `CGO_ENABLED=1 go vet -tags enginelimits ./internal/engine/enginelimits/` | PASS |
| gofmt | `gofmt -l internal/engine/enginelimits` | empty, PASS |
| whitespace | `git diff --check` | clean, PASS |
| Server start / API smoke | not applicable: no server, endpoint, bridge, engine or frontend code changed (the out-list holds) | N/A |

## Tier 2 results
- **Coverage per criterion:** every untagged criterion has a test (see below). PASS.
- **Test quality (test-quality.md section 7):** each test names one behaviour and fails alone for its own assertion (shown by the mutations above). Tiers are the cheapest sufficient: pure plan and config tests are unit tests; the two docs-presence tests and the source-contract guard read text, and the guard is declared in the RED handoff as pinning that the guards exist, not that they are correct. No test duplicates another: the `FastMatchesTheStandardPlan` test checks plan shape across strategies, while the knob test checks parsing and the per-point label. The suite is proportionate (8 tests for this change). PASS.
- **Type safety:** no `any`, no unchecked casts in the changed Go; vet passes with and without the tag. PASS.
- **Error paths:** invalid strategy values (`1`, `turbo`, `Fast`, `lowLatency`) are errors and are tested. In the tagged probe, a Notice on the precheck drops the pair, and a Notice on a measured forward or round-trip call fails the point (`t.Errorf`, own status kind, counted, never scored); an old dylib stops the session before any call. Read in the diff; correct. PASS.
- **Data integrity / migration / security:** no database, schema, auth or input surface touched. N/A.
- **API contract:** `buildQualityPlan` keeps its signature; `probeConfig` and `qualityPoint` only gain a field; the latency probe's ladders are unchanged (`TestPlanDefaultLadderThenBoundary` still passes). PASS.
- **Evidence appendix:** I checked every excerpt in `evidence.md` against source (`apple_speed.go:25-32, 137-144, 179-194`, `model.go:298`, `service_chunk.go:22, 132-141`, `probe_test.go:424-430`, `quality_probe_test.go:274`): all verbatim. My tests rely on nothing in unchanged code beyond these, so I added no entries.
- **Docs claims against the raw lines:** the fast and standard score and latency tables in `docs/quality-limits.md` match the PROBE lines in handoff-F.md. The honest limits (CJK pair unmeasured, es>en standard counterpart only at 400 runes, round-trip score cannot rank the modes) are stated in the docs and in the changelog line. PASS.
- **Playwright / e2e:** the project has none for this change; no UI surface.

## Acceptance criteria status
- Knob `KAI_ENGINE_PROBE_STRATEGY` (default standard, `fast`, strict): PASS (`TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict`).
- es>en pair at all six sizes, after en>es, in both strategies: PASS (the two amended plan tests and `FastMatchesTheStandardPlan`).
- A fast plan has the standard plan's points, so each fast result has a counterpart: PASS (`TestBuildQualityPlanFastMatchesTheStandardPlan`).
- Status-file phase names the strategy: PASS (new `TestQualityPhaseNamesTheStrategyInTheStatusFile`).
- Probe turns fast mode on, restores it, requires the bridge symbol, reads the Notice: PASS as a source contract (`TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath`). Correctness of the guards was read in the diff and by F's real run (0 fallbacks; CJK pairs dropped on the precheck's Notice).
- Docs: run guide names the knob; #10 results section; #156 decision section: PASS (`TestQualityProbeRunGuideTimeoutAndKnobs`, `TestFastModeResultsAndBatchDecisionAreRecorded`).
- #10 quality check for the CJK pair: NOT MET, by the brief's own allowance (the `.lowLatency` packs are not installed on this Mac). The PR must say `Refs #10`, not `Closes #10`.

## Blocking issues
None.

## Advisory notes
- **Coverage hole:** the tagged probe itself (`quality_probe_test.go`) cannot run in the suite. I did not re-run it live: it makes real Apple calls, is gated on a quiet machine (F's own capped runs were refused by the load gate), and the host is busy. I checked that it compiles and vets with the tag, and I read the new code against F's raw lines. The measured evidence is F's real-bridge run; S and the diff gate should read `useFastMode`, `fastReady` and `fellBack` for correctness.
- The changelog line says "about 11 times faster on long text". The docs derive 11x at 6,400 runes, comparing today's fast session with #119's standard medians (a different session). The claim is documented and hedged in `docs/quality-limits.md`, so I leave it.
- For O, as F noted: tick #10's six shipped checklist items, post the #156 comment, and use `Refs #10`, `Closes #156`, `Closes #216`, `Refs #198` in the PR body.
- Scratch (a backup copy of `plan.go`) lived only in the session scratchpad, not the worktree.

## Files changed by T this phase
- `internal/engine/enginelimits/plan_test.go`
- `docs/handoffs/0216-run-f-apple-engine/handoff-T-green.md`
- `docs/handoffs/0216-run-f-apple-engine/decisions.md` (entry appended)
