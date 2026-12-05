# Handoff-S: Phase 8 - Run F: Apple engine (#10 quality check, #156 decision)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (head 5787fac; diff base fbdad51, the merge of run C's PR #218)
**Issue:** #216 (stories #10, #156; epic #198)
**Handoff-T reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-T-red.md, docs/handoffs/0216-run-f-apple-engine/handoff-T-green.md
**Handoff-A reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-A.md (plan review, PASS), docs/handoffs/0216-run-f-apple-engine/handoff-A-dup.md (anti-duplication gate, PASS)
**Handoff-F reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-F.md (and evidence.md, decisions.md)
**Operator-facing report:** not applicable. This run has no rendered surface (see below), so there is no HTML report.

## A precondition
Confirmed: A returned PASS twice (the plan, round 2, with six warns; the anti-duplication gate, with two warns that are not blocks).

## T precondition
Confirmed: T reported zero blocking issues (handoff-T-green.md "Blocking issues: None"). The authoritative suite `bash scripts/test-unit.sh` was GREEN under the run's build env and process guard.

## Visual-diff-tool precondition (visual / web projects only)
Not applicable. The diff is one opt-in Go probe package (`internal/engine/enginelimits`), Markdown docs and `CHANGELOG.md`. No UI, no rendered page, no frontend file changed (`frontend/**` is Out and untouched). The browser and pixel-diff preconditions do not apply, and no visual diff was made.

## Visual diff results (visual / web projects only)
Not applicable (no visual surface).

## Spec compliance

The spec is the brief (`brief.md`, amended in 24c2e06) and the issues it copies (#10, #156). I read the issues on GitHub, the diff `fbdad51..HEAD` for every file outside the handoff directory, and the source facts the diff relies on.

### #10: the quality check only

| Requirement (brief) | Checked | Compliant |
|---|---|---|
| A strategy knob on the opt-in quality probe that calls `engine.SetAppleFastTranslate(true)` | `KAI_ENGINE_PROBE_STRATEGY` in `plan.go` (`standard` default, `fast`, anything else an error, on the `KAI_ENGINE_PROBE_DEEPL` pattern); `useFastMode` in `quality_probe_test.go` turns the flag on and restores `false` in `t.Cleanup` | YES |
| Fails any point whose result carries a Notice | `fellBack` is called on a Notice after the forward call and after the round-trip call; it counts it, writes status kind `quality_forward_fallback` / `quality_roundtrip_fallback`, calls `t.Errorf` and returns before the point is scored | YES |
| Checks the `.lowLatency` pack as a prerequisite for each pair | `fastReady` / `fastPrecheck` / `fastVerdict` translate each ready pair's warm sentence forward and back with fast mode on and drop a pair on a Notice, an error or an empty result; `useFastMode` also stops the session when `swiftbridge.KaiTranslateStrategy == nil` (A warn 2a, the old-dylib silent downgrade); the plan is filtered to the ready pairs so `qualitySession.run` cannot hit its "no ready script" Fatalf | YES |
| en>es, es>en and one CJK pair | en>es and es>en are planned at all six sizes (`pairESEN` right after `pairENES`; a real Spanish-prose `spanish` script in `scripts`, A warn 1). The CJK pair dropped on the precheck's Notice: this Mac has no `.lowLatency` packs for en>zh-Hans, zh-Hans>en or ja>en | PARTLY, by the brief's own allowance ("the CJK pair waits and the PR says `Refs #10`") |
| Pure plan helpers in `plan.go`, tested in `plan_test.go` in the normal suite | `strategy` on `probeConfig` / `qualityPoint`, `strategyStandard` / `strategyFast`, `pairESEN`, `qualityPhase`; `plan.go` still imports neither the engine nor the bridge; seven new or amended unit tests (see Test quality) | YES |
| Results in a new section of `docs/quality-limits.md` | New section "Fast mode against standard (#10)" plus run-guide updates (knob, strategy guards, log lines, `quality_fast` phase, DeepL cost for five pairs). Tables match the raw PROBE lines in handoff-F.md (every cell checked). Two prose claims in the section are wrong or go past the data: see REWORK 1 and 2 | NO until REWORK 1 and 2 |
| Known Issues sentence updated in `CHANGELOG.md` `[Unreleased]` | New `### Known Issues` under `[Unreleased]` with the reworded #10 line (the 2dbee40 pattern, A warn 4); released sections untouched; a `changelog-skip` comment for `#156 #216` that deliberately omits `#10` | YES |
| `Closes #10` only with the measured run and recorded results; else `Refs #10` | The CJK pair is unmeasured, and es>en's standard counterpart exists only at 400 runes. The PR must say **`Refs #10`** | YES (as `Refs #10`) |

I read the tagged probe's new code, which no suite test can run (T asked S to do this). `useFastMode`, `fastReady` and `fellBack` are correct: the flag is set once per session before any call, never concurrently, and restored on cleanup; the bridge symbol is checked before the flag is set; the precheck reads the Notice in both directions (a pack can be missing in one direction only); a fallen-back point is never scored. F's real-bridge run corroborates it: fast `en>es` forward latency of 1,469 ms at 400 runes against 6,103 ms in the standard smoke run shows the fast path was engaged, `fallbacks=0`, and the three CJK pairs were dropped with `low_latency_pack=missing`.

### #156: a recorded decision, no dispatch code

| Requirement (brief) | Checked | Compliant |
|---|---|---|
| Decision recorded as a section of `docs/engine-limits.md` next to "Probe runs (#119)" | "Apple's batch API: not adopted (#156)" sits right after "Probe runs (#119)", before "How to re-run the apple probe (#119)" | YES |
| Evidence: batch 24.1 s against 23.2 s for four 1,500-character calls; Apple serializes | Figures, the 0.93x to 1.15x parallel result and the 2026-09-30 date match the "What did not help" section of issue #10. The section names #10's one-off probe (`zz_parallel_test.go` on PR #12's branch) as the source, not `TestProbeApple` (A warn 5) | YES |
| Same-source-language rule compatible as built (`service_chunk.go:110-140`) | I read the loop: an auto-source request sends chunk 1 alone, then pins `from` to chunk 1's detection or the user's pin; `maxChunksInFlight = 2`; `callEngineChunked` exists at `service_chunk.go:71` | YES (one edge case, advisory 4) |
| Cancel drain and quality under batch stay unmeasured | Stated, with the reason (nothing adopts it) and what would reopen it | YES |
| As a comment on #156 (the PR body carries the text; O posts it) | A draft is in handoff-F.md, accurate against the section | YES |
| No dispatch code | `pkg/swiftbridge/**`, `internal/translate/**`, `internal/engine/*.go` and `frontend/**` are unchanged | YES |
| `Closes #156` | The decision is recorded and the three "should determine" questions each have an answer or a stated reason they stay open | YES |

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | No endpoint or public interface changed. `buildQualityPlan` keeps its signature; `probeConfig` and `qualityPoint` only gain a field. |
| Error handling | PASS | A Notice on a measured call fails the point and is counted; a Notice on the precheck drops the pair; an old dylib or a nil symbol stops the session before any call; a bad strategy value is an error in `probeConfigFromEnv`, never a silent default; an empty plan after the filter is a Fatalf that names the precheck lines. |
| UI/UX match to spec | N/A | No UI surface. |
| Accessibility | N/A | No UI surface. |
| Architecture gate | PASS | A returned PASS for the plan and PASS for the anti-duplication gate. F extended exactly the objects A named; I found no conflict with either A verdict. |
| Code organization | PASS | `plan.go` stays free of engine and bridge imports; the engine flag is called only from the tagged test file; the new helpers are small functions on the existing session. `doc.go`, `guard_test.go` and `probe_test.go` are edited although they are not in the brief's In list; they are in `enginelimits`, not in the Out list, and A cleared them (warns 1 and 3). |
| Security | N/A | No input, auth or secret surface. The DeepL key path is unchanged and not exercised. |
| Performance | PASS | Test-only code; the fast precheck adds two one-sentence calls per ready pair. See advisory 3 for one budget-projection detail. |
| Visual regression | N/A | No visual surface. |
| Naming consistency | PASS | `KAI_ENGINE_PROBE_STRATEGY`, `strategyStandard` / `strategyFast`, `pairESEN`, `qualityPhase` follow the DEEPL knob and the existing `pair*` / `quality*` names. The brief's terms (fast, standard, `.lowLatency`, Notice) are used consistently. |
| Test quality (`testing/test-quality.md` §7) | PASS | Eight tests (T's seven plus `TestQualityPhaseNamesTheStrategyInTheStatusFile`), proportionate to a probe-extension story. Each names one behaviour and fails alone; T's three mutations of `plan.go` each reddened the matching test. Tiers are the cheapest sufficient: pure plan and config tests are unit tests, and the probe, which needs real Apple calls, is pinned only by a source contract that the repo already uses (`pkg/swiftbridge/*_source_test.go`). No smell blocks. Four non-blocking trims are in advisory 5. |

## Scope check
F delivered the brief's scope. The #10 quality check is built and measured for en>es and es>en in the fast mode; the CJK pair waits, as the brief allows. #156 is a recorded decision with no code. The Out list is respected (no change in `pkg/swiftbridge/**`, `internal/engine/*.go` outside `enginelimits`, `internal/translate/**` or `frontend/**`). Over-delivery: a correction to the DeepL cost estimate in `docs/quality-limits.md` (five pairs instead of four), which the new pair makes necessary. Under-delivery: the es>en standard row above 400 runes and the CJK pair, both documented in "What is left for #10".

## Verdict

REWORK — two sentences in the new results section of `docs/quality-limits.md` say more than the measured data supports. Everything else passes. The fix is a docs edit and needs no probe re-run.

1. **A claim the section itself contradicts.** In "Fast mode against standard (#10)", the paragraph after the host line says: "Apple's output for a given text does not depend on the load. The standard 400-rune points below reproduce #152's scores exactly." Only `en>es` (0.8700) and `zh-Hans>en` (0.7000) reproduce. `en>zh-Hans` is 0.7568 against 0.7698 and `ja>en` is 0.5556 against 0.5637, as the section says itself under the round-trip table ("moved slightly"). Two of the four comparable points differ, and the cause is not established (macOS 27.0 against 27.2.1, load, or run-to-run variation are not separated). Rewrite the two sentences to say what was measured: two of four points match exactly and two differ slightly, the cause is not established, and #152's `en>es` row is used as the counterpart because the one 400-rune `en>es` point matched. Drop the unsupported claim that load has no effect, or mark it an assumption. The table values are correct; do not change them.
2. **A trend claim for `es>en` with no standard counterpart.** In "How to read this", the first bullet says: "Like the standard mode, the fast mode is flat from 1,600 runes up, in both pairs. A long text in the fast mode is no worse than a short one." The standard `es>en` row exists only at 400 runes, so "like the standard mode" holds for `en>es` only. The fast `es>en` score also falls from 0.9586 at 400 runes to 0.8684 at 1,600, and the section attributes that to the text without a measurement that separates it from a size effect (the standard mode scoring the same 400-rune text 0.9561 shows the high 400-rune score is not the mode's doing, and nothing more). Scope "like the standard mode" to `en>es`. Keep "flat from 1,600 runes up" for the fast mode in both pairs. State that whether `es>en`'s drop between 400 and 1,600 runes also occurs in the standard mode is open until the standard `es>en` row from "What is left for #10" is filled. Remove "no worse than a short one" or limit it to `en>es`.

Required file: `docs/quality-limits.md` only. No production, probe or test change is needed. F makes the edit (T cannot edit docs, and no test is affected: `TestFastModeResultsAndBatchDecisionAreRecorded` checks only the section heading).

## Advisory notes
1. **For O (not rework):** the PR body should say `Refs #10`, `Closes #156`, `Closes #216`, `Refs #198`, and should carry the #156 comment text from handoff-F.md for O to post. O ticks the six shipped items on #10 (A warn 6) and decides whether the #156 decision gets an ADR row once the ADR docs change lands (A warn 5).
2. **The "47" language count** in "Fast mode against standard (#10)" ("the standard languages installed (47, including Chinese and Japanese)") is not among the raw PROBE lines in handoff-F.md. It most likely comes from the run's `PROBE precheck languages=47` line. F may confirm that or drop the number.
3. **`measure` records latency before it reads the Notice.** In `quality_probe_test.go`, a fell-back forward call's latency (the standard-mode retry) is appended to `qs.msPerRune` before `fwd.Notice` is checked, so it feeds the budget projection of later points of that pair. It only makes the projection conservative (the point itself is never scored), and `fallbacks=0` in the recorded run. Moving the append below the Notice check would match the "not recorded" wording of `fellBack`'s message.
4. **#156's "chunks 2 to n would always share one source"** is one case short: when chunk 1's detection is unusable and there is no pin, `from` stays auto (`service_chunk.go` after the detection branch). It does not change the decision.
5. **Test trims, not routed (F cannot edit tests; T would):** (a) the last two blocks of `TestBuildQualityPlanFastMatchesTheStandardPlan` (the required-pairs check and the `maxRunes = 1000` check) repeat what `TestBuildQualityPlanAllPairsAllSizesOneRunEach` and `TestBuildQualityPlanMaxRunesFilter` already pin, and the filter does not read the strategy; (b) `TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath`'s `.Notice` check passes on any use of `.Notice` in the file, and the whole test is structural by necessity (it pins that the guards exist, not that they are correct, as T said); (c) `TestFastModeResultsAndBatchDecisionAreRecorded` pins a heading, which is a deliverable and not a behaviour. All three follow repo precedent and are cheap. Not worth a cycle by themselves.
6. **The CHANGELOG reword** drops "Apple's fast mode reads noticeably worse than the standard one" from Known Issues and keeps "its label says it is lower quality". The round-trip score cannot rank the modes (F and the docs say so), and the owner's own observation in #10 (the fast mode dropped a subject and mixed forms) is not refuted by this check. The new line is honest about what was found. If O wants the earlier, stronger wording kept until a reference translator or a human read ranks the two modes, it is a one-line change.
7. **The "11 times faster" figure** compares the fast session with #119's standard medians from a different session and macOS build. The docs say so and hedge it, and the changelog says "about". Fine as written.
