# Handoff-A-dup: Phase 7 - Run F: Apple engine (#10, #156)  (anti-duplication gate, round 2)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine
**Diff base:** fbdad51 (merge of run C's PR #218)   **Diff head:** 8c9ba12 (round 1 reviewed at fe37c42)
**Reuse map:** none (no survey.md); the object named in handoff-A.md "Object for Phase 7" is the baseline.
**Verdict:** PASS

## Summary
PASS. Round 2 is S's rework, docs only. Since the round-1 gate (fe37c42), the only non-handoff file that changed is `docs/quality-limits.md` (18 insertions, 10 deletions): wording of the "Fast mode against standard (#10)" section. No Go, probe, plan, test, CHANGELOG or engine-limits file changed. So the round-1 finding stands: F extended `TestProbeQuality` / `qualitySession`, `probeConfig` / `probeConfigFromEnv`, `qualityPoint` / `buildQualityPlan` / `qualityPairs` and the `script` set, and built no parallel path. The whole diff (fbdad51..HEAD) still avoids the brief's Out list: `pkg/swiftbridge/**`, `internal/translate/**`, `frontend/**` and `internal/engine/*.go` outside `enginelimits` are untouched (checked by file list).

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/engine/enginelimits/quality_probe_test.go` (`fastPrecheck`, `fastVerdict`) | Unchanged from round 1. A second precheck layered on `p.ready`'s output, justified because the Notice is the only `.lowLatency` signal outside the bridge (handoff-A warn 2). Not a second readiness path. | None. Fold into `p.ready` if it ever gets a strategy argument. |
| 2 | warn | `quality_probe_test.go` (`fellBack`) | Unchanged from round 1. Repeats the shape of `measure`'s error branches but is a distinct outcome, shared by both stages. | None. |

Drift re-check (round 2): no architectural change was reported by F and none exists in the diff. No layering, dependency-direction, naming or pattern drift was introduced by the docs rework.

## Notes for F
None; no block.
