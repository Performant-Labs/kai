# Handoff-S: Phase 8 - Run F: Apple engine (#10 quality check, #156 decision), round 2

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine (head adb2d94; diff base fbdad51, the merge of run C's PR #218; round 1 of S was commit 511872e)
**Issue:** #216 (stories #10, #156; epic #198)
**Handoff-T reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-T-red.md, docs/handoffs/0216-run-f-apple-engine/handoff-T-green.md (round 2)
**Handoff-A reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-A.md (plan review, PASS), docs/handoffs/0216-run-f-apple-engine/handoff-A-dup.md (anti-duplication gate, round 2, PASS)
**Handoff-F reviewed:** docs/handoffs/0216-run-f-apple-engine/handoff-F.md (round 2, docs only), evidence.md, decisions.md
**Operator-facing report:** not applicable. This run has no rendered surface, so there is no HTML report.

## A precondition
Confirmed: A returned PASS for the plan (round 2, six warns) and PASS for the anti-duplication gate in both rounds (two warns, neither a block).

## T precondition
Confirmed: T reported zero blocking issues (handoff-T-green.md round 2, "Blocking issues: None"). `bash scripts/test-unit.sh` was GREEN (exit 0) under the run's build env and process guard.

## Visual-diff-tool precondition (visual / web projects only)
Not applicable. The diff is one opt-in Go probe package (`internal/engine/enginelimits`), Markdown docs and `CHANGELOG.md`. No UI, rendered page or frontend file changed (`frontend/**` is Out and untouched). The browser and pixel-diff preconditions do not apply, and no visual diff was made.

## Visual diff results (visual / web projects only)
Not applicable (no visual surface).

## What changed since my round 1 (REWORK)
`git diff --stat 511872e..HEAD`: `docs/quality-limits.md` (28 lines) plus handoff files. No Go, probe, test, CHANGELOG or `engine-limits.md` file changed. My two REWORK items:

| Round 1 item | Where | Result now |
|---|---|---|
| 1. "Apple's output does not depend on the load" and "the standard 400-rune points reproduce #152's scores exactly" | "Fast mode against standard (#10)", the paragraph after the host line, and the paragraph under the round-trip table | FIXED. The load claim is gone: load now bears on latency, and "whether load also moves the scores was not measured". The text says two of the four pairs #152 measured reproduce exactly (`en>es` 0.8700, `zh-Hans>en` 0.7000) and two differ slightly (`en>zh-Hans` 0.7568 against 0.7698, `ja>en` 0.5556 against 0.5637), that the cause is not established (macOS 27.0 against 27.2.1, load, or run-to-run variation), and that #152's `en>es` row is the counterpart because the one `en>es` standard point of this run matched it. Table values unchanged and correct. |
| 2. "Like the standard mode, the fast mode is flat from 1,600 runes up, in both pairs ... no worse than a short one" | "How to read this", first bullet | FIXED. The bullet is now "No size trend from 1,600 runes up". "Flat from 1,600 runes up" is kept for the fast mode in both pairs. "Matches the standard mode" is limited to `en>es`. The fast `es>en` drop (0.9586 at 400 to 0.8684 at 1,600) is stated, and whether the standard mode shows it is marked open until the standard `es>en` row is filled. "No worse than a short one" is removed. |

F also hedged the sibling claim in "What is left for #10", item 1 ("repeats ... as the standard mode's did" became "untested"). I swept `docs/quality-limits.md`, `docs/engine-limits.md` and `CHANGELOG.md` for "reproduce", "exactly", "no worse than", "like the standard mode" and the load claim: no unsupported instance remains.

## Independent real-path verification (S ran the tagged probe)
Round 1 relied on F's raw lines. This round I re-ran the tagged probe on this Mac under the build env and process guard, scratch logs in the session scratchpad. It closes two claims F's handoff does not carry evidence for.

Standard smoke (`KAI_ENGINE_PROBE=1 KAI_ENGINE_PROBE_MAX_RUNES=1000`, load1 9.9 at start, PASS in 101 s, `fallbacks=0`):

| Pair (400 runes) | S's score | F's score | Docs |
|---|---|---|---|
| en>zh-Hans | 0.7568 | 0.7568 | 0.7568 |
| zh-Hans>en | 0.7000 | 0.7000 | 0.7000 |
| en>es | 0.8700 | 0.8700 | 0.8700 |
| es>en | 0.9561 | 0.9561 | 0.9561 |
| ja>en | 0.5556 | 0.5556 | 0.5556 |

- All five `PROBE quality structural` lines read `dropped=[] reordered=false repeated_sentences=0 repeated_paragraphs=0`. This confirms the docs sentence "The 5 standard smoke points are clean too", which F's handoff never recorded.
- `PROBE precheck languages=47 en=true zh_hans=true es=true ja=true`. This confirms the "47" in the docs (round 1 advisory 2).
- The five standard scores are identical at load1 9.9 (this run) and load1 51 (F's run). So load did not move the standard scores between these two sessions. The docs still say load's effect on scores "was not measured" and keep the cause of the two #152 differences open. That is the careful reading and I do not ask for a change. The macOS build (27.0 against 27.2.1) is now the leading candidate, but one repeat does not establish it.

Fast (`KAI_ENGINE_PROBE_STRATEGY=fast KAI_ENGINE_PROBE_MAX_RUNES=1000`, load1 7.5, PASS in 34 s, `fallbacks=0`): `en>es` 400 runes score 0.8900 (fwd 1,508 ms) and `es>en` 400 runes score 0.9586 (fwd 925 ms), both identical to F's fast session. `en>zh-Hans`, `zh-Hans>en` and `ja>en` were dropped at the precheck with `low_latency_pack=missing` and the engine's missing-pack Notice, and `dropped_pairs="en>zh-Hans,zh-Hans>en"` is logged. This confirms the fast path was engaged (about 1.5 s against 4.9 s for the same pair in the standard run), that the Notice guard and the precheck behave as read, and that the fast scores repeat across sessions for these two points.

Sibling checks: `go test -vet=off ./internal/engine/enginelimits/ -count=1` ok; `gofmt -l` empty; `git diff --check` clean; no file changed under `pkg/swiftbridge/**`, `internal/translate/**`, `frontend/**` or `internal/engine/*.go` outside `enginelimits`.

## Spec compliance

The spec is the brief (`brief.md`, amended in 24c2e06) and the issues it copies (#10, #156).

### #10: the quality check only

| Requirement (brief) | Checked | Compliant |
|---|---|---|
| A strategy knob on the opt-in quality probe that calls `engine.SetAppleFastTranslate(true)` | `KAI_ENGINE_PROBE_STRATEGY` in `plan.go` (`standard` default, `fast`, anything else an error); `useFastMode` turns the flag on and restores `false` in `t.Cleanup`. Exercised for real in this round's fast run | YES |
| Fails any point whose result carries a Notice | `fellBack` after the forward and after the round-trip call: counts it, writes status kind `quality_forward_fallback` / `quality_roundtrip_fallback`, calls `t.Errorf`, never scores the point. `fallbacks=0` in every recorded and re-run session | YES |
| Checks the `.lowLatency` pack as a prerequisite for each pair | `fastReady` / `fastPrecheck` / `fastVerdict` run each ready pair forward and back in the fast mode and drop a pair on a Notice, an error or an empty result; `useFastMode` stops the session when `swiftbridge.KaiTranslateStrategy == nil`. Seen working in this round's fast run (three CJK pairs dropped with the Notice) | YES |
| en>es, es>en and one CJK pair | en>es and es>en measured in the fast mode at all six sizes (12 points); es>en has a real Spanish-prose script. The CJK pair is unmeasured because this Mac has no `.lowLatency` pack for en>zh-Hans, zh-Hans>en or ja>en | PARTLY, by the brief's own allowance ("the CJK pair waits and the PR says `Refs #10`") |
| Pure plan helpers in `plan.go`, tested in `plan_test.go` in the normal suite | `strategy` on `probeConfig` / `qualityPoint`, `strategyStandard` / `strategyFast`, `pairESEN`, `qualityPhase`; `plan.go` imports neither the engine nor the bridge; unit tests run in the normal suite | YES |
| Results in a new section of `docs/quality-limits.md` | "Fast mode against standard (#10)" plus run-guide updates. Every table cell matches the raw PROBE lines (F's and my re-runs). Both round 1 wording defects are fixed | YES |
| Known Issues sentence updated in `CHANGELOG.md` `[Unreleased]` | New `### Known Issues` under `[Unreleased]` with the reworded #10 line (the 2dbee40 pattern); released sections untouched; a `changelog-skip` comment for `#156 #216` that omits `#10`. `scripts/changelog-check.sh` reads issue numbers in the comment, so the format works | YES |
| `Closes #10` only with the measured run and recorded results; else `Refs #10` | The CJK pair is unmeasured and es>en's standard counterpart exists only at 400 runes. The PR must say **`Refs #10`** | YES (as `Refs #10`) |

### #156: a recorded decision, no dispatch code

| Requirement (brief) | Checked | Compliant |
|---|---|---|
| Decision recorded as a section of `docs/engine-limits.md` next to "Probe runs (#119)" | "Apple's batch API: not adopted (#156)" sits right after "Probe runs (#119)" and before "How to re-run the apple probe (#119)" | YES |
| Evidence: batch 24.1 s against 23.2 s for four 1,500-character calls; Apple serializes | Figures and the 0.93 to 1.15 times parallel result match issue #10's "What did not help". The source is named as #10's one-off probe (`zz_parallel_test.go` on PR #12's branch), not `TestProbeApple` (A warn 5) | YES |
| Same-source-language rule compatible as built (`service_chunk.go:110-140`) | I re-read the loop: with an auto source, chunk 1 goes alone, then `from` is pinned to chunk 1's detection or the user's pin; `maxChunksInFlight = 2`; `callEngineChunked` is at line 71 | YES (one edge case, advisory 4) |
| Cancel drain and quality under batch stay unmeasured | Stated, with the reason and what would reopen the question | YES |
| As a comment on #156 (the PR body carries the text; O posts it) | Draft in handoff-F.md, accurate against the section | YES |
| No dispatch code | `pkg/swiftbridge/**`, `internal/translate/**`, `internal/engine/*.go` and `frontend/**` are unchanged | YES |
| `Closes #156` | The three "should determine" questions each have an answer or a stated reason they stay open | YES |

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | No endpoint or public interface changed. `buildQualityPlan` keeps its signature. |
| Error handling | PASS | A Notice on a measured call fails the point and is counted; a Notice on the precheck drops the pair; an old dylib or nil symbol stops the session before any call; a bad strategy value is an error. |
| UI/UX match to spec | N/A | No UI surface. |
| Accessibility | N/A | No UI surface. |
| Architecture gate | PASS | A returned PASS for the plan and for the anti-duplication gate in both rounds; F extended the objects A named and built no parallel path. No conflict between A's verdicts and my findings. |
| Code organization | PASS | `plan.go` stays free of engine and bridge imports; the engine flag is called only from the tagged test file. `doc.go`, `guard_test.go` and `probe_test.go` are edited although they are not in the brief's In list; they are in `enginelimits`, not in the Out list, and A cleared them (warns 1 and 3). |
| Security | N/A | No input, auth or secret surface. The DeepL key path is unchanged and not exercised. |
| Performance | PASS | Test-only code; the fast precheck adds two one-sentence calls per ready pair. |
| Visual regression | N/A | No visual surface. |
| Naming consistency | PASS | `KAI_ENGINE_PROBE_STRATEGY`, `strategyStandard` / `strategyFast`, `pairESEN`, `qualityPhase` follow the DEEPL knob and the existing `pair*` / `quality*` names. |
| Test quality (`testing/test-quality.md` §7) | PASS | Eight tests, proportionate to a probe-extension story, each naming one behaviour and failing alone; T's three `plan.go` mutations each reddened the matching test (round 1). Cheapest sufficient tier: pure plan and config tests are unit tests; the probe, which needs real Apple calls, is pinned by a source contract (repo precedent, `pkg/swiftbridge/*_source_test.go`) and by the real runs above. I looked again at the over-production question (advisory 5) and keep it advisory: the cost is about ten lines, it follows precedent, and a cycle to remove it costs more than it saves. |

## Scope check
F delivered the brief's scope. The #10 quality check is built and measured for en>es and es>en in the fast mode; the CJK pair waits, as the brief allows. #156 is a recorded decision with no code. The Out list is respected. Over-delivery: the DeepL cost estimate in `docs/quality-limits.md` is corrected for five pairs, which the new pair makes necessary. Under-delivery: the es>en standard row above 400 runes and the CJK pair, both documented in "What is left for #10".

## Verdict

PASS — all acceptance criteria that this run can meet are met, both round 1 findings are fixed in the text, and the recorded numbers and claims were re-verified against a fresh run on this Mac. Ready for O to commit.

The PR body must say `Refs #10` (not `Closes #10`), `Closes #156`, `Closes #216`, `Refs #198`, and carry the #156 comment text from handoff-F.md.

## Advisory notes
1. **For O (not rework):** post the #156 comment from handoff-F.md. Tick the six shipped items on #10 (A warn 6). Decide whether the #156 decision gets an ADR row once the ADR docs change lands (A warn 5). #10 stays open for the CJK pair and the standard `es>en` row; "What is left for #10" in `docs/quality-limits.md` is the follow-up session pair, and it needs the owner to install the `.lowLatency` pack for Chinese (and Japanese) first.
2. **"About 0.03 above" in "How to read this"** is loose at the small sizes: the fast `en>es` score is 0.0200 above #152's at 400 runes and 0.0224 at 1,600, then 0.027 to 0.029 from 6,400 up. "About 0.02 to 0.03" would match the table. Not a conclusion-changing claim.
3. **A stale count in the run guide:** the `KAI_ENGINE_PROBE_MAX_RUNES` knob text says "the four 400-rune points". With `es>en` the smoke plan has four points without Japanese and five with it (the standard smoke run above had five). A one-word fix.
4. **`measure` records latency before it reads the Notice.** A fell-back forward call's latency is appended to `qs.msPerRune` before `fwd.Notice` is checked, so it feeds the budget projection. It only makes the projection conservative, and `fallbacks=0` in every session. Moving the append below the Notice check would match `fellBack`'s "not recorded" wording.
5. **#156's "chunks 2 to n would always share one source"** is one case short: when chunk 1's detection is unusable and there is no pin, `from` stays auto. It does not change the decision.
6. **Test trims, not routed:** (a) the last two blocks of `TestBuildQualityPlanFastMatchesTheStandardPlan` repeat what `TestBuildQualityPlanAllPairsAllSizesOneRunEach` and `TestBuildQualityPlanMaxRunesFilter` already pin (the `maxRunes` block is the only one that could catch a fast-only filter bug, which is unlikely); (b) `TestQualityProbeFastModeGuardsAgainstMeasuringTheStandardPath`'s `.Notice` check passes on any use of `.Notice` in the file, and the whole test is structural by necessity; (c) `TestFastModeResultsAndBatchDecisionAreRecorded` pins a heading. All follow repo precedent and are cheap.
7. **The CHANGELOG reword** drops "Apple's fast mode reads noticeably worse than the standard one" from Known Issues and keeps "its label says it is lower quality". The round-trip score cannot rank the modes (the docs say so), and the owner's observation in #10 is not refuted by this check. If O wants the stronger earlier wording kept until a reference translator or a human read ranks the modes, it is a one-line change.
8. **The "11 times faster" figure** compares the fast session with #119's standard medians from a different session and macOS build, and it holds at 6,400 runes. The docs hedge it and the changelog says "about". Fine as written.
