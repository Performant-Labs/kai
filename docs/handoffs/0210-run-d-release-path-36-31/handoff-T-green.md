# Handoff-T-green: Phase 7 - Run D: release path (#36, #31)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Issue:** #210
**Handoff-F reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-F.md
**Handoff-T-red:** docs/handoffs/0210-run-d-release-path-36-31/handoff-T-red.md

## GREEN confirmation
Command: `bash scripts/test-unit.sh` (the authoritative suite, `.aftersight/project.json`). Exit 0.
- Go: 20 packages `ok`.
- Frontend: `Test Files 82 passed (82)`, `Tests 895 passed (895)`.
- Release script tests: `PASS` x3 (`release.test.sh`, `release-ask-ai.test.sh`, plus the install-release test; I also ran `scripts/install-release.test.sh` alone: PASS).
- 0 `FAIL` lines. All 26 `#210/` checks (25 after the rework below) print `ok`, including the invariant guard `#210/secrets (guard)`. Every one of the 25 Phase-4 FAIL lines is now `ok`.

The hook refused this run's build-env prefix again (it maps this session to run 214, as it did to 211 for T-red and 214 for F). I ran with no prefix, under the plugin's automatic guard. This suite uses none of the prefix's values.

**Spot-check that the tests pin behavior.** I copied the four files plus an extract of the `#210` section into a scratch dir (outside the worktree, removed on exit) and mutated one thing at a time. Each mutation fails the named test and the baseline is clean:
- append `gh release create` -> `#210/role: never creates a GitHub Release`
- `runs-on: macos-26` -> `#210/runner`
- job `name:` back to `..., draft` -> `#210/checkname` (job)
- add a `secrets.` reference -> `#210/secrets (guard)`
- `contents: write` -> `#210/role: no contents: write` and `#210/perms`
- delete the `DEVELOPER_DIR` line -> `#210/xcode`
- change `release-local.sh`'s `EXCLUDE_CHECK` -> `#210/checkname` (release-local)

## Tier 1 results
| Check | Command | Result |
|---|---|---|
| Full suite | `bash scripts/test-unit.sh` | exit 0, PASS |
| Workflow lint | `actionlint -ignore 'label ".*" is unknown' -ignore 'shellcheck reported issue' .github/workflows/release-kai.yml` (CI's flags, `ci.yml:31`) | exit 0, PASS (matches F) |
| Shell syntax | `bash -n scripts/release-local.sh scripts/release.test.sh` | clean, PASS |
| Tree after the suite | `git status --short` | clean (the suite leaves no change), PASS |
| Stale names | grep for `Build, verify, package, draft`, `Release (draft)`, `Automated release (draft)`, `dry_run`, "cannot build the app today", `macos-26` outside handoffs and tests | none left in release-kai.yml, release-local.sh or the docs. The only hits are `release.sh`'s own unrelated `dry_run_plan` function and upstream's untouched `release.yml` (`macos-26`), PASS |
| Server / API smoke | N/A: no server or API surface in this change | N/A |

Cross-check of F's commands: every F-reported result reproduced (suite exit 0, 895/895, 20 Go packages, 26 `#210` ok, actionlint exit 0, `bash -n` clean). No discrepancy.

## Tier 2 results
- **Coverage per criterion:** PASS. Each brief item 1-6 and A warns #1-#7 has a named assertion (table in handoff-T-red.md). A warn #8 (keep Run T's smoke-matrix lines) is a merge concern and is not testable; the diff leaves those lines untouched.
- **Test quality (test-quality.md section 7):** PASS. Each assertion names one behavior and fails alone for the right reason (mutation run above). Tier is the cheapest sufficient one: static checks over repo files, since Actions cannot run headlessly and `release-local.sh` needs the signing Mac. The `#210/secrets (guard)` check is the single assertion that passed before F; it is labelled as an invariant guard on purpose. See the advisory note on proportion.
- **Type safety:** N/A (shell, YAML, Markdown).
- **Error handling:** PASS. The workflow's new "Check the Xcode pin" step fails with a named error if the image drops Xcode 27.1. A tag with a bad name still stops at "Check the tag name".
- **Data integrity / migration safety:** N/A (no data or schema).
- **API contract:** PASS. The interface that changed is the workflow's `workflow_dispatch` inputs (`dry_run` removed), the check-run name and the artifact name; A found no ruleset or consumer of the old ones, and all three copies of the check name agree (tested).
- **Security:** PASS. No `secrets.` anywhere in the workflow (guard test), no `contents: write`, and job permissions are `contents: read` + `checks: read`, so `GITHUB_TOKEN` cannot create a release. `release-local.sh` signing rules and its `gh release create` (line 161) are unchanged, so it stays the only signer and the only producer of the draft.
- **Docs link:** PASS. `docs/dev-signing.md` links `releasing.md#signing-and-what-it-costs-users`; the target heading `## Signing, and what it costs users` exists at `docs/releasing.md:136`, and GitHub drops the comma to give that anchor.
- **Playwright / e2e:** N/A (no UI surface, no Playwright in this change).
- **Evidence appendix:** PASS. `evidence.md` lists 6 facts from unchanged code (`release-gates.sh` x3 lines, `codesign-app.sh:7-8`, `release-local.sh:161`, `ci.yml:31`). I compared each excerpt to source and they are verbatim. The tests rely on nothing else outside the diff, so I added no entry.

## Acceptance criteria status
- Brief 1 (workflow: `xcode-27`, `DEVELOPER_DIR` pin, no draft step, no `contents: write`, no `dry_run`, artifact named as verification, renamed workflow and job, header rewritten): PASS. Tests `#210/runner`, `xcode`, `role` x5, `perms`, `gates` x2, `artifact`, `header` x2, `checkname` x3, `stale` (release-kai.yml).
- Brief 2 (`release-local.sh`: note retired, `EXCLUDE_CHECK` renamed, no signing change): PASS. `#210/checkname` (release-local), `#210/stale` x2. Diff shows comments and one string only.
- Brief 3 (`release.sh` untouched): PASS. Not in the diff.
- Brief 4 (`releasing.md`: one path, "Automated verification build", failed-build meaning, note retired): PASS. `#210/docs` x2, `#210/stale` (releasing.md). The failed-build paragraph is present (prose, not pinned by a test, by design).
- Brief 5 (`dev-signing.md` claim replaced by a link): PASS. `#210/docs: dev-signing.md drops...` and `...links releasing.md`.
- Brief 6 (assertions in `scripts/release.test.sh`; `test-unit.sh` and `ci.yml` not edited): PASS. Neither file is in the diff.
- #31 (Closes) and #36 (Refs only; the second-Mac check is a hand check): consistent with the diff.

## Blocking issues
None. F flagged no wrong tests, and I changed none.

## Advisory notes
- **Coverage hole for U/S, not a pass:** the hosted build itself (the app compiling and `release-verify.sh` launching on the `xcode-27` image, and the Xcode_27.1 path existing there) cannot be run here. The first tag push or a `workflow_dispatch` after merge is the real check; F and A both hedge the same point. The pin guard step makes a missing Xcode a named failure.
- **Proportion:** 26 assertions for four text files is on the high side. The three `stale` checks (one loop) and the two `header` checks could merge without losing a failure mode; I left them because each currently fails alone for a distinct file or phrase and the section is a single contiguous block. Not blocking.
- The prose of the "failed verification build" guidance is a human-judgement item for S, not pinned by a test.
- UI surface: none, so U is N/A.

## Test-only rework (round 2, S finding)

S (reworkKind test-only) found `fhasnt "#210/gates: the gates call carries no per-run condition"` (`scripts/release.test.sh`, was line 1844, regex `release-gates\.sh.*\$\{\{`) a duplicate-signal sibling of `#210/gates: release-gates.sh always runs with --no-release-check`. The realistic regression (the old `${{ env.DRY_RUN == 'true' && '--no-release-check' || '' }}` shape) is caught by the surviving test alone; the deleted one failed alone only when the flag stayed and a `${{ }}` expression was appended, which changes no behavior.

Changed: deleted that one line. The comment above the surviving check still describes it. No production code, workflow, script or doc changed; no other `#210/` check touched.

Re-run: `bash scripts/release.test.sh` -> exit 0, 0 `FAIL`, 25 `ok   #210/` lines (was 26). `bash -n scripts/release.test.sh` clean. Diff is exactly one deleted line. I did not re-run the full `test-unit.sh`: the change removes one assertion from a shell test and touches no Go or frontend code.

Verdict unchanged: no blocking issues; U is N/A, ready for S.
