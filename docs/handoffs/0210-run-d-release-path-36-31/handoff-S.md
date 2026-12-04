# Handoff-S: Phase 8 - Run D: release path (#36, #31)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Issue:** #210
**Handoff-T reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-A.md (round 2, PASS) and handoff-A-dup.md (PASS)
**Handoff-F reviewed:** docs/handoffs/0210-run-d-release-path-36-31/handoff-F.md
**Operator-facing report:** N/A (no visual surface; markdown handoff only)

## A precondition
Confirmed: A returned PASS on the plan (round 2, after the round-1 BLOCK was settled by the amended brief, b1383bb) and PASS on the anti-duplication gate (handoff-A-dup.md).

## T precondition
Confirmed: T-green reports zero blocking issues. F flagged no wrong tests and T changed none.

## Visual-diff-tool precondition (visual / web projects only)
Not applicable. The change is a GitHub workflow, a shell script's comments and one string, two Markdown docs and a shell test. There is no rendered surface, so the browser and pixel-diff preconditions do not apply and no HTML report is produced.

## Visual diff results
N/A (no visual surface).

## Preview / spec sanity check
The source of truth is the amended brief with the owner decision of 2026-12-04: the GitHub workflow only verifies, never creates a release, and no signing secret goes to GitHub. I found no defect in it. It removes a real hazard (two producers of one draft on a tag push; an ad-hoc release that bypasses the "Kai Release" rules) and matches the key-custody rule in docs/releasing.md "Signing". It knowingly overrides #31 step 5 and the `dry_run` input (advisory note 2). No ADVISORY-HOLD.

## Spec compliance
Checked against the brief's six items, the out-of-scope list and A's warns #1-#8, from `git diff 8e1027f` (five files changed outside the handoff directory) and from re-running what can run here.

| Requirement | Checked | Compliant |
|---|---|---|
| 1. `runs-on: xcode-27` | `release-kai.yml:46`. I read `actions/runner-images` README: `xcode-27` is a listed arm64 label | YES |
| 1. Xcode pinned with `DEVELOPER_DIR` | job `env:` is `/Applications/Xcode_27.1.app/Contents/Developer`. I read `xcode-27-arm64-Readme.md` live: 27.1 (default, 27A9275) is at that path, `Xcode.app` is a symlink to it, and 27.0 and 27.2 are also installed. Local `xcodebuild -version` is 27.1, build 27A9275, the same build. A guard step names the failure if the image drops 27.1. SDK `macosx27.0` ships with 27.1, and the app's deployment target is 27.0 (`build/darwin/Taskfile.yml:85`) | YES |
| 1. Draft step, `contents: write`, `dry_run` input and `DRY_RUN` plumbing removed | no `gh release create`, `contents: write`, `dry_run` or `DRY_RUN` in the file | YES |
| 1. Job token still allows checkout, `git fetch`, the CI query (A warn #2) | job block is `contents: read` + `checks: read`. `release-gates.sh` needs only a `git fetch` and `commits/<sha>/check-runs` | YES |
| 1. Gates never look for a release (A warn #1) | `release-gates.sh "$TAG" --no-release-check`, unconditional, with a comment | YES |
| 1. Ad-hoc build, artifact named so it is not taken for a release | bare `make darwin-package`, no `secrets.`; artifact `kai-<version>-verification-adhoc`. The brief's `-unsigned` was an "e.g."; A warn #4 asked for "adhoc" because the build is ad-hoc signed (`codesign-app.sh:7-8`) | YES (deviation, accepted by A) |
| 1. Header says verification build, never distributed; "cannot build today" note gone | header rewritten; note gone | YES |
| 1. Workflow, job and both `EXCLUDE_CHECK` copies renamed together | "Release verification"; `Build, verify, package` at `release-kai.yml:44`, `:92`, `release-local.sh:100`. No other job in `ci.yml` has that name, so the exact-match exclusion cannot hide another check | YES |
| 2. `release-local.sh`: SDK note retired, `EXCLUDE_CHECK` renamed, signing rules untouched | diff is comments and one string; the `ident` / `--require-stable` logic and the only `gh release create` (`:161`) are unchanged | YES |
| 3. `release.sh` untouched | not in the diff; nothing in it claims the workflow makes the draft (I searched). It does push the tag (`:701`, `:707`), as the new text says | YES |
| 4. `releasing.md`: one path, failed-build meaning, note retired | "One release path" paragraph; new `## Automated verification build` section replaces "Why not a hosted runner"; the `:230` cross-reference is updated; smoke-matrix lines left word-for-word for Run T (A warn #8) | YES |
| 4. "Automated release (draft)" renamed "Automated verification build" | F instead gave the release Mac its own heading (`## The release Mac: scripts/release-local.sh`) and made "Automated verification build" the hosted job's section, as A warn #5 recommends. The old section's content is `release-local.sh`'s, so the brief's literal rename would have mislabelled it | YES (documented deviation, A-endorsed) |
| 5. `dev-signing.md:47` claim replaced by a link | now says it is unverified and links `releasing.md#signing-and-what-it-costs-users`. The target is `## Signing, and what it costs users` (`releasing.md:136`) | YES |
| 6. Assertions in `scripts/release.test.sh`; `test-unit.sh` and `ci.yml` not edited | one labelled section; neither file is in the diff | YES |
| Out of scope respected | no signing in CI, no Developer ID, upstream `release.yml` untouched, no second-Mac claim | YES |
| PR body `Closes #31`, `Refs #36`, `Refs #198` | not written yet (O's step); see advisory note 2 | PENDING (O) |

What I ran myself: `bash scripts/release.test.sh` under the run's build-env prefix: exit 0, 0 FAIL lines, all 26 `#210/` checks `ok`, final `PASS`; the tree stayed clean. `actionlint` with CI's exact flags (`ci.yml:31`) exits 0; plain `actionlint` reports only `label "xcode-27" is unknown`, the class CI already ignores because actionlint 1.7.7 predates the label. `bash -n` is clean on both scripts. I did not re-run the full `test-unit.sh` (Go, frontend): T and F both ran it green, and this diff touches no Go or frontend code.

Failed-build guidance (the human-judgement item T left to S): accurate and consistent with the repo. A failure in the gates, version check, build, tree check, `release-verify.sh` or packaging is a tag fault until shown otherwise (do not publish; release the next patch, matching `release.sh:280`'s "fix forward and cut the next tag"). A runner failure does not block, and is recorded as an override in the checklist issue as `releasing.md` already requires of any failing check. It also states that the build neither stops `release-local.sh` nor touches the draft.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | no API |
| Error handling | PASS | tag-name check kept; new "Check the Xcode pin" step fails with a named message; `if-no-files-found: error` kept |
| UI/UX match to spec | N/A | no UI |
| Accessibility | N/A | no UI |
| Architecture gate | PASS | A round 2 PASS and A-dup PASS; all eight warns were followed or documented |
| Code organization | PASS | four objects extended in place; no new file, script or dependency; no dead or commented-out code, no TODOs. The job id is still `release` while its name is `Build, verify, package` (cosmetic, not in the brief) |
| Security | PASS | no `secrets.` in the workflow; job token is `contents: read` + `checks: read`, so it cannot create a release; no signing identity reaches the build; the tag is regex-validated before use; triggers are tag push and dispatch only |
| Performance | PASS | unchanged build steps; one added `xcodebuild -version` step |
| Visual regression | N/A | no visual surface |
| Naming consistency | PASS, one nit | one check name in three places, one artifact name. Nit: `docs/releasing.md:297` says "the workflow's `EXCLUDE_CHECK`" for `release-kai.yml`'s, in a doc that says one paragraph earlier (`:58`) that "the workflow" means `release.sh`. Advisory only |
| Test quality (`testing/test-quality.md` §7) | FAIL (one test) | see below |

### Test-quality audit (rubric §7, over the one new section in `scripts/release.test.sh`, 26 checks)
Per test, tier and behavior: 25 of the 26 name one cause, fail alone for the right reason, sit at the cheapest sufficient tier (static checks over repo files; Actions cannot run headlessly and `release-local.sh` needs the signing Mac, and the file already pins doc and workflow strings this way in the AC7 block) and assert the contents of configuration and docs, which here is the behavior. I confirmed this with my own mutations, in a scratch copy outside the worktree, one change at a time. Each fails exactly the named test(s), and the baseline passes: append `gh release create`; `macos-26`; job name back to `..., draft`; add `secrets.`; `contents: write` (fails `role` and `perms`); delete `DEVELOPER_DIR`; change `release-local.sh`'s `EXCLUDE_CHECK`; add the `dry_run` text; delete `checks: read`; drop `--no-release-check`; artifact `-unsigned`; restore the flat claim in `dev-signing.md`; break its link. `#210/secrets (guard)` passes before and after F but can fail, so it is an invariant guard and not a tautology.

**One finding (delete or merge): `scripts/release.test.sh:1844`, `#210/gates: the gates call carries no per-run condition`.** It is a duplicate-signal sibling of `:1843` (§1, §3, §6).
- The behavior is "the gates always skip check 4". `:1843` owns it. The realistic regression is the old `${{ env.DRY_RUN == 'true' && '--no-release-check' || '' }}` shape. I applied it: `:1843` alone goes red, and `:1844` goes red with it (T-red's own note, `handoff-T-red.md:47`, says the same).
- The only case where `:1844` fails alone is the flag kept and a `${{ }}` expression appended after it (I applied that too). That changes no behavior: `release-gates.sh` still gets the flag and ignores a third argument. So it pins the shape of one workflow line, not a regression, which fails §7 items 2 and 4.
- Deleting it loses no failure mode that matters. The comment above (`:1841-1842`) still describes the surviving test.

Suite proportion (§5), not a finding: 26 checks where the brief listed five assertions. About ten are behavior or configuration. The rest pin prose (two header phrases, the retired-note greps, the docs headings, the `dev-signing.md` link). Each fails alone for a distinct file or phrase, each traces to a brief item or an A warn, and they guard the docs-truth class this story exists to fix (the `dev-signing.md:47` contradiction survived two passes), so I do not call them padding. The merge candidates (`#210/header` x2, the `#210/stale` loop) are advisory.

## Scope check
F delivered exactly the brief's scope: `release-kai.yml`, `release-local.sh`, `docs/releasing.md`, `docs/dev-signing.md`, `scripts/release.test.sh`. `release.sh`, `scripts/test-unit.sh` and `ci.yml` are untouched. There is no CHANGELOG entry, which is correct for a `ci(...)`/`chore(...)` PR title. No over-delivery beyond the Xcode pin guard step, which "pin Xcode" implies. Under-delivery: none within what can be built here; the hosted run itself is the one thing not exercised (advisory note 1).

## Verdict

REWORK (test-only) — one change before commit; everything else is spec-compliant and acceptable.

1. In `scripts/release.test.sh`, delete line 1844, the `fhasnt "#210/gates: the gates call carries no per-run condition" ...` check. `:1843` already fails on every realistic regression of that line. No other test, no production file and no doc changes. After it the section has 25 checks. Re-run `bash scripts/release.test.sh` (exit 0, 0 FAIL, 25 `#210/` ok).

TEST-ONLY: no `src/`, workflow, script or doc change is required. Do not touch the other `#210/` checks: they pass the rubric.

## Advisory notes
1. **The hosted build has never run on `xcode-27`, and #31 is `Closes`.** The brief's headline is "make `release-kai.yml` actually run", and every tag run from v0.4.0 to v0.6.2 failed (A's journal entry). Nobody in this pipeline can run Actions. Whether the app compiles, `release-verify.sh` launches it on a hosted runner (macOS 27.0.1 image) and the Xcode 27.1 path exists is proven only by a real run. Before merging, O may want to try `gh workflow run release-kai.yml --ref <branch> -f tag=<an existing tag>`; if that cannot run this branch's file, the first run after merge is the check. If that run fails for a reason that is not the tag, #31 is not done even though the PR says `Closes #31`. This is an owner call; I did not change it.
2. **The PR body must record the override.** The owner decision overrides #31's step 5 ("creates a draft GitHub Release") and its `dry_run` input. Use `Closes #31`, `Refs #36` (the second-Mac permissions check is a hand check), `Refs #198`. The decision is also recorded in `docs/releasing.md` ("Automated verification build").
3. **Docs wording nit:** `docs/releasing.md:297`, "the workflow's" should read "the verification build's" to keep A warn #5's naming rule. Not worth a cycle by itself; fix it if the file is touched again.
4. **Until one hosted run passes**, "a tag fault until shown otherwise; release the next patch" could send a release manager the wrong way if the first runs fail for a hosted-runner reason such as a headless launch. The docs already treat a runner failure as non-blocking. After the first passing run no change is needed.
5. **Merge with Run T (#213):** A warn #8 stands. Run T's #157 edit to `docs/releasing.md` lands in the two sections F rewrote ("The operator" and "The release Mac"). F left the smoke-matrix bullets word-for-word, so the rebase should be small.
6. **Hook mapping:** F and both T phases reported the process-guard hook refusing this run's build-env prefix and mapping the session to another run (211 or 214). The prefix worked for me. O may still want to look at why the hook's run mapping pointed elsewhere.
