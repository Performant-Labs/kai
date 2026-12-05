# Handoff-A-dup: Phase 7 - Run F: Apple engine (#10, #156)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0216-run-f-apple-engine
**Diff base:** fbdad51 (merge of run C's PR #218)   **Diff head:** fe37c427512d1da090d120ef92724c35f3314480
**Reuse map:** none (no survey.md); the object named in handoff-A.md "Object for Phase 7" is the baseline.
**Verdict:** PASS

## Summary
PASS. F extended every object handoff-A.md named and built no parallel path. The strategy knob is one more `probeConfig` field and `probeConfigFromEnv` case on the DEEPL pattern. `qualityPoint` and `buildQualityPlan` gained a `strategy` label (one plan builder). `pairESEN` sits in `qualityPairs`. `spanish` is one more `script` in `scripts`, so `p.ready` and the reserved-digit check cover it. `TestProbeQuality` and `qualitySession.measure` carry the fast mode. The diff stays inside the brief's In list (`pkg/swiftbridge`, `internal/engine/*.go`, `internal/translate` and `frontend` are untouched). The other files are in `enginelimits` and A cleared them, and the docs and CHANGELOG are In.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/engine/enginelimits/quality_probe_test.go` (`fastPrecheck`, `fastVerdict`) | Small helpers beside `p.ready`'s own precheck: a second precheck pass that runs forward and back in fast mode. It is a layer on `p.ready`'s output, not a second readiness path, and it is justified (the Notice is the only .lowLatency signal outside the bridge, per handoff-A warn 2). It is not a block. | None. If a later change gives `p.ready` a strategy argument, fold it in then. |
| 2 | warn | `quality_probe_test.go` (`fellBack`) | `fellBack` repeats the shape of the forward and round-trip error branches in `measure`. It is a different outcome (a Notice, counted, `t.Errorf`), and it is shared by both stages. | None. |

Drift re-check: no layering or dependency drift. `plan.go` still has no engine or bridge import. `engine.SetAppleFastTranslate` is called only from the test file, with a `t.Cleanup` restore. `swiftbridge.KaiTranslateStrategy` is checked in the test file. The `#156` section sits next to "Probe runs (#119)" in `docs/engine-limits.md`, as the brief says. `CHANGELOG.md` has `### Known Issues` under `[Unreleased]` (the 2dbee40 pattern, handoff-A warn 4). The guard tests in `guard_test.go` are additions to the existing knob list and source-contract style.

## Notes for F
None; no block.
