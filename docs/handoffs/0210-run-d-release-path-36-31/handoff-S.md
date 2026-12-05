# Handoff-S: Phase 8 - Run D: release path (#36, #31)  (round 2)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Issue:** #210
**Handoff-T reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-T-green.md (including its "Test-only rework (round 2, S finding)" section) and handoff-T-red.md
**Handoff-A reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-A.md (round 2, PASS) and handoff-A-dup.md (round 2, PASS)
**Handoff-F reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-F.md
**Operator-facing report:** N/A (no visual surface; markdown handoff only)

Round 1 of this audit (commit 31855c7) returned REWORK (test-only): delete one duplicate-signal assertion. This file replaces it. It re-audits the whole diff, then checks that the rework did what was asked and nothing more.

## A precondition
Confirmed: A returned PASS on the plan (round 2, after the round-1 BLOCK was settled by the amended brief) and PASS on the anti-duplication gate after the rework (handoff-A-dup.md, diff head 6585b9e).

## T precondition
Confirmed: T-green reports zero blocking issues, both before and after the test-only rework. F flagged no wrong tests.

## Visual-diff-tool precondition (visual / web projects only)
Not applicable. The change is a GitHub workflow, a shell script's comments and one string, two Markdown docs and a shell test. There is no rendered surface, so the browser and pixel-diff preconditions do not apply and no HTML report is produced.

## Visual diff results
N/A (no visual surface).

## Preview / spec sanity check
The source of truth is the amended brief with the owner decision of 2026-12-04: the GitHub workflow only verifies, never creates a release, and no signing secret goes to GitHub. I found no defect in it. It removes a real hazard (two producers of one draft on a tag push; an ad-hoc release that bypasses the "Kai Release" rules) and matches the key-custody rule in docs/releasing.md "Signing". It knowingly overrides #31 step 5 and the `dry_run` input (advisory note 2). No ADVISORY-HOLD.

## Round-1 finding: is it closed?
Round-1 REWORK item: delete `fhasnt "#210/gates: the gates call carries no per-run condition"` from `scripts/release.test.sh` and touch nothing else.

- `git diff 9d40a3e..HEAD -- scripts .github docs/releasing.md docs/dev-signing.md` is exactly one deleted line: that `fhasnt` at the former `scripts/release.test.sh:1844`. The surviving sibling (`#210/gates: release-gates.sh always runs with --no-release-check`) and its comment are intact. No production file, workflow or doc changed in the rework.
- I ran `bash scripts/release.test.sh` under the run's build-env prefix: exit 0, 0 FAIL lines, 25 `ok   #210/` lines (was 26), final `PASS`; `git status --short` is clean afterwards.
- Closed.

## Spec compliance
Checked against the brief's six items, the out-of-scope list and A's warns #1-#8, from `git diff 8e1027f` (five files changed outside the handoff directory) and from re-running what can run here.

| Requirement | Checked | Compliant |
|---|---|---|
| 1. `runs-on: xcode-27` | `release-kai.yml:46`. Round 1: I read the `actions/runner-images` README, where `xcode-27` is a listed arm64 label | YES |
| 1. Xcode pinned with `DEVELOPER_DIR` | job `env:` is `/Applications/Xcode_27.1.app/Contents/Developer` (`:58`). Round 1: I read `xcode-27-arm64-Readme.md` live: 27.1 (default) is at that path, `Xcode.app` is a symlink to it. Local `xcodebuild -version` is 27.1, the same build. A guard step (`:67-72`) names the failure if the image drops 27.1 | YES |
| 1. Draft step, `contents: write`, `dry_run` input and `DRY_RUN` plumbing removed | none of `gh release create`, `contents: write`, `dry_run`, `DRY_RUN` in the file (read in full this round) | YES |
| 1. Job token still allows checkout, `git fetch`, the CI query (A warn #2) | job block `contents: read` + `checks: read` (`:49-51`) | YES |
| 1. Gates never look for a release (A warn #1) | `scripts/release-gates.sh "$TAG" --no-release-check`, unconditional (`:93`), with a comment | YES |
| 1. Ad-hoc build; artifact named so it is not taken for a release | bare `make darwin-package` (`:132`), no `secrets.` anywhere; artifact `kai-<version>-verification-adhoc` (`:149`). The brief's `-unsigned` was an "e.g."; A warn #4 asked for "adhoc" because the build is ad-hoc signed | YES (deviation, accepted by A) |
| 1. Header says verification build, never distributed; "cannot build today" note gone | header `:1-21` rewritten; note gone | YES |
| 1. Workflow, job and both `EXCLUDE_CHECK` copies renamed together | "Release verification" (`:22`); `Build, verify, package` at `:44`, `:92` and `release-local.sh` `EXCLUDE_CHECK` | YES |
| 2. `release-local.sh`: SDK note retired, `EXCLUDE_CHECK` renamed, signing rules untouched | diff is comments and one string; `ident` / `--require-stable` logic and the only `gh release create` are unchanged | YES |
| 3. `release.sh` untouched | not in the diff (`git diff --stat` over it, `test-unit.sh`, `ci.yml` and upstream's `release.yml` is empty) | YES |
| 4. `releasing.md`: one path, failed-build meaning, note retired | "One release path" paragraph; new `## Automated verification build` replaces "Why not a hosted runner"; the cross-reference is updated; smoke-matrix lines left word-for-word for Run T (A warn #8) | YES |
| 4. "Automated release (draft)" renamed "Automated verification build" | F instead gave the release Mac its own heading (`## The release Mac: scripts/release-local.sh`) and made "Automated verification build" the hosted job's section, as A warn #5 recommends. The old section's content is `release-local.sh`'s, so a literal rename would have mislabelled it | YES (documented deviation, A-endorsed) |
| 5. `dev-signing.md:47` claim replaced by a link | now says it is unverified and links `releasing.md#signing-and-what-it-costs-users`; the target `## Signing, and what it costs users` exists at `releasing.md:136` | YES |
| 6. Assertions in `scripts/release.test.sh`; `test-unit.sh` and `ci.yml` not edited | one labelled `#210` section, 25 checks; neither file is in the diff | YES |
| Out of scope respected | no signing in CI, no Developer ID, upstream `release.yml` untouched, no second-Mac claim | YES |
| PR body `Closes #31`, `Refs #36`, `Refs #198` | not written yet (O's step); see advisory note 2 | PENDING (O) |

What I ran myself this round: `bash scripts/release.test.sh` under the run's build-env prefix (above); `actionlint` with CI's exact flags (`ci.yml:31`) exit 0; `bash -n scripts/release-local.sh scripts/release.test.sh` exit 0; the final tree is clean. I did not re-run the full `test-unit.sh` (Go, frontend): T ran it green before the rework (20 Go packages, 895/895 frontend), and the rework removes one shell assertion and touches no Go or frontend code.

Failed-build guidance (the human-judgement item T left to S): accurate and consistent with the repo. A failure in the gates, version check, build, tree check, `release-verify.sh` or packaging is a tag fault until shown otherwise (do not publish; release the next patch, matching `release.sh`'s "fix forward and cut the next tag"). A runner failure does not block, and is recorded as an override in the checklist issue, as `releasing.md` already requires of any failing check. It also states that the build neither stops `release-local.sh` nor touches the draft.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | no API |
| Error handling | PASS | tag-name check kept; new "Check the Xcode pin" step fails with a named message; `if-no-files-found: error` kept |
| UI/UX match to spec | N/A | no UI |
| Accessibility | N/A | no UI |
| Architecture gate | PASS | A round 2 PASS and A-dup round 2 PASS; all eight warns were followed or documented |
| Code organization | PASS | four objects extended in place; no new file, script or dependency; no dead or commented-out code, no TODOs. The job id is still `release` while its name is `Build, verify, package` (cosmetic, not in the brief) |
| Security | PASS | no `secrets.` in the workflow; job token is `contents: read` + `checks: read`, so it cannot create a release; no signing identity reaches the build; the tag is regex-validated before use; triggers are tag push and dispatch only |
| Performance | PASS | unchanged build steps; one added `xcodebuild -version` step |
| Visual regression | N/A | no visual surface |
| Naming consistency | PASS, one nit | one check name in three places, one artifact name. Nit in advisory note 3 |
| Test quality (`testing/test-quality.md` §7) | PASS | see below |

### Test-quality audit (rubric §7, over the one new section in `scripts/release.test.sh`, now 25 checks)
Per test, tier and behavior: each check names one cause, fails alone for the right reason, sits at the cheapest sufficient tier (static checks over repo files; Actions cannot run headlessly and `release-local.sh` needs the signing Mac, and the file already pins doc and workflow strings this way in the AC7 block) and asserts the contents of configuration and docs, which here is the behavior. In round 1 I confirmed this with mutations in a scratch copy outside the worktree, one change at a time (append `gh release create`; `macos-26`; job name back to `..., draft`; add `secrets.`; `contents: write`; delete `DEVELOPER_DIR`; change `release-local.sh`'s `EXCLUDE_CHECK`; add `dry_run`; delete `checks: read`; drop `--no-release-check`; artifact `-unsigned`; restore the flat claim in `dev-signing.md`; break its link). Each failed exactly the named test(s). T repeated seven of them independently. `#210/secrets (guard)` passes before and after F but can fail, so it is an invariant guard and not a tautology.

The round-1 "delete or merge" finding (the duplicate-signal `fhasnt` on the gates line) is resolved by the deletion. No assertion-free, unreachable, mock-shaped, snapshot or coverage-padding test is left.

Suite proportion (§5), not a finding: 25 checks where the brief listed five assertions. About ten are behavior or configuration. The rest pin prose (two header phrases, the retired-note greps, the docs headings, the `dev-signing.md` link). Each fails alone for a distinct file or phrase, each traces to a brief item or an A warn, and they guard the docs-truth class this story exists to fix (the `dev-signing.md:47` contradiction survived two passes), so I do not call them padding. The merge candidates (`#210/header` x2, the `#210/stale` loop) are advisory only, and T made the same note.

## Scope check
F delivered exactly the brief's scope: `release-kai.yml`, `release-local.sh`, `docs/releasing.md`, `docs/dev-signing.md`, `scripts/release.test.sh`. `release.sh`, `scripts/test-unit.sh` and `ci.yml` are untouched. There is no CHANGELOG entry, which is correct for a `ci(...)`/`chore(...)` PR title. No over-delivery beyond the Xcode pin guard step, which "pin Xcode" implies. Under-delivery: none within what can be built here; the hosted run itself is the one thing not exercised (advisory note 1).

## Verdict

PASS — all acceptance criteria met, spec-compliant, quality acceptable. The round-1 test-only finding is closed: the rework is exactly the one deleted line, `scripts/release.test.sh` passes (25 `#210/` ok, 0 FAIL), and nothing else changed. Ready for O to commit.

## Advisory notes
1. **The hosted build has never run on `xcode-27`, and #31 is `Closes`.** The brief's headline is "make `release-kai.yml` actually run", and every tag run from v0.4.0 to v0.6.2 failed (A's journal entry). Nobody in this pipeline can run Actions. Whether the app compiles, `release-verify.sh` launches it on a hosted runner and the Xcode 27.1 path exists is proven only by a real run. Before merging, O may want to try `gh workflow run release-kai.yml --ref <branch> -f tag=<an existing tag>`; if that cannot run this branch's file, the first run after merge is the check. If that run fails for a reason that is not the tag, #31 is not done even though the PR says `Closes #31`. This is an owner call; I did not change it.
2. **The PR body must record the override.** The owner decision overrides #31's step 5 ("creates a draft GitHub Release") and its `dry_run` input. Use `Closes #31`, `Refs #36` (the second-Mac permissions check is a hand check), `Refs #198`. The decision is also recorded in `docs/releasing.md` ("Automated verification build").
3. **Docs wording nit:** in `docs/releasing.md`, the "Automated verification build" paragraph about the check name says "the workflow's and `release-local.sh`'s `EXCLUDE_CHECK`", in a doc that says earlier ("One release path") that "the workflow" means `release.sh`. "The verification build's" would keep A warn #5's naming rule. Not worth a cycle by itself; fix it if the file is touched again.
4. **Until one hosted run passes**, "a tag fault until shown otherwise; release the next patch" could send a release manager the wrong way if the first runs fail for a hosted-runner reason such as a headless launch. The docs already treat a runner failure as non-blocking. After the first passing run no change is needed.
5. **Merge with Run T (#213):** A warn #8 stands. Run T's #157 edit to `docs/releasing.md` lands in the two sections F rewrote ("The operator" and "The release Mac"). F left the smoke-matrix bullets word-for-word, so the rebase should be small.
6. **Hook mapping:** F and both T phases reported the process-guard hook refusing this run's build-env prefix and mapping the session to another run (211 or 214). The prefix worked for me. O may still want to look at why the hook's run mapping pointed elsewhere.
