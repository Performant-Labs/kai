# Handoff-A-dup: Run D (#210) - release path, #36 / #31  (anti-duplication gate, round 2)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Diff base:** 8e1027f   **Diff head:** 6585b9e
**Reuse map:** brief.md "What this run builds" (extend in place; no new workflow file, no new script)
**Verdict:** PASS

## Summary
The cycle's diff still extends the analogous objects in place. Outside the handoff directory it changes five files: `.github/workflows/release-kai.yml`, `scripts/release-local.sh`, `docs/releasing.md`, `docs/dev-signing.md` and `scripts/release.test.sh`. It adds no file, so there is no parallel workflow, script or doc section. Since my round-1 PASS (head 9d40a3e), the only code change is S's test-only rework. T deleted one assertion in `scripts/release.test.sh`, `#210/gates: the gates call carries no per-run condition`, which duplicated the signal of `#210/gates: release-gates.sh always runs with --no-release-check`. That reduces duplication and adds no new object or path.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `scripts/release.test.sh` (`rk_perms`, `rk_val`) | These block-local helpers were flagged in round 1. They are still not a parallel path: plain greps reuse the shared `fhas` and `fhasnt`, and the two helpers cover cases those cannot (a job-scoped permissions block, a captured value that must match and must not match). | None. Fold into the shared helpers only if a later run needs them elsewhere. |
| 2 | warn | `.github/workflows/release-kai.yml` artifact name | F used `-verification-adhoc`, not the brief's example `-verification-unsigned`. This was accepted in round 1: the brief said "e.g.", and the build is ad-hoc signed. | None. |

No duplication; extension is clean. The rework diff against 9d40a3e is exactly one deleted line in `scripts/release.test.sh`. It touches no production code and introduces no drift in layering or naming. `scripts/test-unit.sh`, `ci.yml` and `release.sh` stay untouched, as the brief requires.

## Notes for F
None (PASS).
