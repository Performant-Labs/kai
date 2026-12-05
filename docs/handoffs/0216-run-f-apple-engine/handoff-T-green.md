# Handoff-T-green: Phase 7 - Run F: Apple engine (#10 quality check, #156 decision), round 2 (after S's REWORK)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (head 44e8a81)
**Issue:** #216 (stories #10, #156; epic #198)
**Handoff-F reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-F.md (round 2: docs only)
**Handoff-T-red:** docs/handoffs/0216-run-f-apple-engine/handoff-T-red.md
**Handoff-S reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-S.md (REWORK, two docs findings)

## What changed since my round-1 GREEN
`git diff --stat 511872e..HEAD` shows three files: `docs/quality-limits.md`, `handoff-F.md`, `decisions.md`. No production, probe or test file changed in this round, and I made no test change in this round. My round-1 test edits (`strategyOf` removed in favour of `pt.strategy`; new `TestQualityPhaseNamesTheStrategyInTheStatusFile`) are already in the branch and still pass.

## GREEN confirmation
`bash scripts/test-unit.sh`, run under the run's build env and process guard: `exit=0`.
```
ok   cnb.cool/dtapp/kai/internal/engine/enginelimits  (and 19 other Go packages, all ok)
 Test Files  82 passed (82)
      Tests  891 passed (891)
(release-script tests) PASS
```
This matches F's report; no discrepancy. `go test -vet=off ./internal/engine/enginelimits/ -count=1 -v` shows every test PASS, including all seven Phase-4 tests and `TestQualityPhaseNamesTheStrategyInTheStatusFile`.

Behaviour-removal spot-check: I did not repeat the three `plan.go` mutations from round 1, because `plan.go` and the tests are unchanged since (`git diff --stat` above). Those results stand.

## Tier 1 results
| Check | Command | Result |
|---|---|---|
| Full suite | `bash scripts/test-unit.sh` (guarded) | exit 0, PASS |
| Package, verbose | `go test -vet=off ./internal/engine/enginelimits/ -count=1 -v` | all PASS |
| Tagged probe compiles and vets | `CGO_ENABLED=1 go vet -tags enginelimits ./internal/engine/enginelimits/` | vet-ok, PASS |
| gofmt | `gofmt -l internal/engine/enginelimits` | empty, PASS |
| Whitespace | `git diff --check` | clean, PASS |
| Server start / API smoke | not applicable: no server, endpoint, bridge, engine or frontend code changed | N/A |

## Tier 2 results
- **S's two findings, checked in the text of `docs/quality-limits.md` (lines 261-352):**
  1. The load claim and "reproduce #152's scores exactly" are gone. The text now says the load figures bear on latency, that whether load moves scores was not measured, and that two of four pairs match exactly (`en>es` 0.8700, `zh-Hans>en` 0.7000) while two differ slightly (`en>zh-Hans` 0.7568 against 0.7698, `ja>en` 0.5556 against 0.5637), with the cause open. It explains why #152's `en>es` row is the counterpart. PASS.
  2. The first "How to read this" bullet is now "No size trend from 1,600 runes up". "Matches the standard mode" is limited to `en>es`. The fast `es>en` drop (0.9586 at 400 runes to 0.8684 at 1,600) is stated, and whether the standard mode shows it is marked open until the standard `es>en` row is filled. "No worse than a short one" is removed. PASS.
  - Sibling sweep: `grep` for "reproduce", "exactly", "no worse than", "does not depend on the load", "like the standard mode" over `docs/quality-limits.md`, `docs/engine-limits.md` and `CHANGELOG.md` finds no remaining unsupported instance. The remaining "exactly" hits are the two measured exact matches, the "exactly the standard plan's points" statement (pinned by `TestBuildQualityPlanFastMatchesTheStandardPlan`), and unrelated older text. PASS.
- **Table values against the raw PROBE lines in handoff-F.md:** unchanged in this round and, as in round 1, every fast and standard score and latency cell matches. PASS.
- **Test quality (test-quality.md section 7):** unchanged from round 1. Eight tests, each naming one behaviour and failing alone for its own assertion, at the cheapest tier, proportionate to a probe-extension story. PASS.
- **Type safety / error paths / API contract / data integrity / security / migration:** no code changed this round; round-1 results stand (no `any`, vet clean with and without the tag, invalid strategy values are errors and tested, `buildQualityPlan` keeps its signature, no database, auth or schema surface). PASS or N/A.
- **Evidence appendix:** no test relies on a fact in unchanged code beyond what `evidence.md` already lists (verified verbatim in round 1). No entries added. PASS.
- **Playwright / e2e:** none for this change; no UI surface, so U is N/A.

## Acceptance criteria status
- Knob `KAI_ENGINE_PROBE_STRATEGY` (default standard, `fast`, strict): PASS (`TestProbeConfigQualityStrategyDefaultStandardFastOptInStrict`).
- es>en at all six sizes after en>es, both strategies: PASS (`TestBuildQualityPlanAllPairsAllSizesOneRunEach`, `TestBuildQualityPlanMaxRunesFilter`, `TestBuildQualityPlanFastMatchesTheStandardPlan`).
- A fast plan has the standard plan's points: PASS (`TestBuildQualityPlanFastMatchesTheStandardPlan`).
- Status-file phase names the strategy: PASS (`TestQualityPhaseNamesTheStrategyInTheStatusFile`).
- Probe turns fast mode on, restores it, requires the bridge symbol, reads the Notice: PASS as a source contract (`TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath`); correctness was read in the diff by me and S, and corroborated by F's real-bridge run (0 fallbacks, CJK pairs dropped on the precheck Notice).
- Docs: run guide names the knob, #10 results section, #156 decision section: PASS (`TestQualityProbeRunGuideTimeoutAndKnobs`, `TestFastModeResultsAndBatchDecisionAreRecorded`); S's two wording defects fixed.
- #10 quality check for the CJK pair: NOT MET, by the brief's own allowance (`.lowLatency` packs not installed on this Mac). The PR must say `Refs #10`, not `Closes #10`.

## Blocking issues
None.

## Advisory notes
- **Coverage hole (unchanged):** the tagged probe (`quality_probe_test.go`) is not run by the suite and I did not re-run it live. It makes real Apple calls and is load-gated. The measured evidence is F's real-bridge run.
- **S's advisory 5 (test trims) left as is:** the overlap in the last two blocks of `TestBuildQualityPlanFastMatchesTheStandardPlan` is cheap, follows repo precedent, and S judged it not worth a cycle. I agree and made no test change this round.
- **S's advisory 3 (`measure` appends latency before reading the Notice)** only makes the budget projection conservative; `fallbacks=0` in the recorded run. Not blocking.
- For O: tick #10's six shipped checklist items, post the #156 comment from handoff-F.md, and use `Refs #10`, `Closes #156`, `Closes #216`, `Refs #198` in the PR body.
- Scratch lived only in the session scratchpad (`unit.log`), not the worktree.

## Files changed by T this phase
- `docs/handoffs/0216-run-f-apple-engine/handoff-T-green.md`
- `docs/handoffs/0216-run-f-apple-engine/decisions.md` (entry appended)
