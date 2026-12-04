# Handoff-A-dup: Run D (#210) - release path, #36 / #31  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Diff base:** 8e1027f   **Diff head:** 9d40a3e
**Reuse map:** brief.md "What this run builds" (extend in place; no new workflow file, no new script)
**Verdict:** PASS

## Summary
F extended the analogous objects in place. Five files changed: `release-kai.yml`, `release-local.sh`, `docs/releasing.md`, `docs/dev-signing.md` and `scripts/release.test.sh`. No file was added outside the handoff directory, so there is no parallel workflow, script or doc section. The workflow keeps using `scripts/release-gates.sh`, `release-check-version.sh`, `release-notes.sh`, `release-tree-check.sh`, `release-verify.sh` and `release-package.sh` unchanged. The Xcode pin follows the `DEVELOPER_DIR` mechanism of `release-local.sh`. The signer and draft creator stay in `release-local.sh`, as the owner decision in the brief requires.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `scripts/release.test.sh` (new `rk_perms`, `rk_val`) | Two small block-local helpers were added. They reuse the existing `fhas` and `fhasnt` for all plain grep checks. `rk_perms` and `rk_val` cover cases `fhas` cannot (a job-scoped permissions block, a captured value that must match and must not match). This is not a parallel path. | None. Fold into the shared helpers only if a later run needs them elsewhere. |
| 2 | warn | `.github/workflows/release-kai.yml` artifact name | The brief's example was `...-verification-unsigned`. F used `...-verification-adhoc`, which is more accurate because the build is ad-hoc signed. The brief said "e.g.", and the test pins "verification" and not "unsigned". | None. |

No duplication; extension is clean. The job name `Build, verify, package` matches the workflow's `EXCLUDE_CHECK` and the one in `release-local.sh`. All three were renamed together. There is no drift in layering or naming, and no drive-by edit of `scripts/test-unit.sh` or `ci.yml`, which belong to Run T.

## Notes for F
None (PASS).
