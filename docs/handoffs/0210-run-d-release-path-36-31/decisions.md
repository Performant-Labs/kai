# Run decision journal — issue #210 (Run D: release path, #36 and #31)

Run: `0210-run-d-release-path-36-31` · worktree `.worktrees/issue-0210-run-d-release-path` · branch
`issue-0210-run-d-release-path`. Format: pipeline-conventions §1 (Decided / Assumed / Hedged / Evidence).

## A — architecture review, up front (Phase 3) — 2026-12-04T14:01:46-07:00
- **Decided:** BLOCK, with 3 block and 4 warn findings (`handoff-A.md`).
  - (1) [completeness] The brief names no change for this run. Every criterion it copies already shipped (60b965e; ad9a03b, 7a1fdf7, c18ab27), and it drops the epic's "#31 on the `xcode-27` runner".
  - (2) [correctness] Once `release-kai.yml` builds, it would ship ad-hoc draft releases (`make darwin-package` with no `KAI_SIGN_IDENTITY`, no `--require-stable`). That bypasses the #36 signing rules in `release-local.sh` and conflicts with the documented key custody.
  - (3) [correctness] A tag push would start two producers of the same draft: `release.sh` pushes the tag and then runs `release-local.sh`, while `release-kai.yml` triggers on the same push.
  - The object to extend is `release-kai.yml`, in place. No new workflow file.
- **Assumed:** epic #198's row D wording ("on the `xcode-27` runner") is the owner's intended #31 change for this run. GitHub may allow more than one draft release for the same tag, which is why finding #3 says "a second draft or an already-exists stop" rather than claiming one outcome.
- **Hedged:** which signing approach (verification-only workflow, or one that signs from a protected secret) and which owner of the draft are owner decisions. A states the options and does not choose. I did not check whether `apple_correct.swift` compiles on the `xcode-27` image; that is F's Tier 1/2 check. The image's default Xcode 27.1 matches the release Mac.
- **Evidence:** read `brief.md`; issues #210, #31, #36 and epic #198 (`gh issue view`); `release-kai.yml`, `release-local.sh`, `release-gates.sh`, `release.sh:705-775`, `codesign-app.sh`, `sign-check.sh`, `release-verify.sh`, `Makefile:16-18,228-232`, `build/darwin/Taskfile.yml:200-238`, `docs/releasing.md`, `docs/dev-signing.md:40-80,135-147`, `ci.yml`, `scripts/test-unit.sh`. `gh run list --workflow release-kai.yml`: every tag run from v0.4.0 to v0.6.2 failed. `gh release list` shows v0.6.2's draft created about 1.5 min after its tag run started. `gh api repos/actions/runner-images` README: `xcode-27` / `xcode-27-xlarge` is a GitHub-hosted arm64 label, and `xcode-27-arm64-Readme.md` lists macOS 27.0.1, Xcode 27.0/27.1 (default)/27.2 and SDKs macosx27.0/27.2. Repo and org runners: no self-hosted macOS runner. Local `xcodebuild -version` → 27.1.

## A — architecture review, up front (Phase 3), round 2 — 2026-12-04T14:16:42-07:00
- **Decided:** PASS, with 0 block and 8 warn findings (`handoff-A.md`, round 2). The amended brief (b1383bb) settles all three round-1 blocks:
  - (B-1) It names the change: extend `release-kai.yml` in place on `runs-on: xcode-27`, plus items 2-6.
  - (B-2) The owner decided the workflow only verifies (ad-hoc, no secret, never creates a release), so `release-local.sh` is the only signer.
  - (B-3) The workflow has no `gh release create` and no `contents: write`, so `release-local.sh` is the only producer of the draft.
  - The warns tell F what to do where the brief's wording leaves room. (1) Pass `--no-release-check` unconditionally, following the existing rule that a run creating no release passes it. (2) Set the job permission to `contents: read`; do not delete the line. (3) Pin `DEVELOPER_DIR` to `/Applications/Xcode_27.1.app/...`, because `Xcode.app` on the image is a symlink to the default. (4) Name the artifact "adhoc", not "unsigned". (5) Do not put `release-local.sh`'s steps under a "verification build" heading; fix the `releasing.md:221` reference. (6) Fix stale comments: the Summary step and `release-local.sh:19-21,94-95,119-121`. (7) The test compares all three copies of the check name. (8) The `releasing.md` smoke-matrix lines overlap with Run T's #157.
- **Assumed:** the earlier BLOCK findings could not be read by the driver ("none could be read"). I labelled them B-1..B-3 after round 1's block findings #1-#3 (commit 14ad967) and quoted their first sentences.
- **Hedged:** I did not check whether the build compiles on the `xcode-27` image. That is F's Tier 1/2 check, and the first tag run (or a manual `workflow_dispatch` once merged) shows it. I did not verify GitHub's exact behavior for a `contents: none` token on a public-repo checkout. Finding #2 avoids depending on it.
- **Evidence:** read `brief.md` (diff 14ad967..b1383bb), round-1 `handoff-A.md`, `release-kai.yml`, `release-local.sh`, `release-gates.sh`, `release.sh:198-232,600-730,765-775`, `release.test.sh` (head, `:1780-1823`), `release-gates.test.sh:71-72`, `test-unit.sh`, `docs/releasing.md:1-60,120-170,215-275,385-460`, `docs/dev-signing.md:40-52`, `AGENTS.md:15`. Ran `gh issue view` on #198 and #213. `gh api` checks: rulesets (none), master protection (none), and `actions/runner-images` `xcode-27-arm64-Readme.md` (Xcode table: 27.1 default at `/Applications/Xcode_27.1.app`, and `Xcode.app` is a symlink to it). Searched for consumers of the artifact name (none) and for the old heading and job name.

## T — tests authored, RED (Phase 4) — 2026-12-04T14:34:42-07:00
- **Decided:** RED is valid. I added one section, `#31/#210: release-kai.yml is a verification build only`, to `scripts/release.test.sh` (after AC7, before the R5(5) finale) with 26 static assertions over `release-kai.yml`, `release-local.sh`, `docs/releasing.md` and `docs/dev-signing.md`.
  - 25 assertions fail against the current tree, each for the behavior brief items 1-5 ask for, plus A warns #1-#7.
  - 1 is a labelled invariant guard (no `secrets.` in the workflow, the owner decision) that passes now and must stay passing.
  - I folded paired assertions (the three check-name copies, the permissions pair, the artifact name) so that each check fails on its own now.
  - `test-unit.sh` and `ci.yml` are untouched.
- **Assumed:** a static grep is the cheapest sufficient tier, because Actions cannot run headlessly here and `release-local.sh` needs the signing Mac. The tests accept `DEVELOPER_DIR` set either in `env:` or through `$GITHUB_ENV`, as long as it names a versioned `Xcode_27.x.app`. The new docs heading is exactly `## Automated verification build`, the name the brief gives.
- **Hedged:** the tests do not pin the rewritten prose, the artifact's full name or where `release-local.sh`'s steps end up in `releasing.md`, because the brief and A leave those open. A warn #8 (Run T's smoke-matrix lines) is a merge concern and not testable here. The second-Mac check for #36 stays a hand check.
- **Evidence:**
  - Baseline `bash scripts/release.test.sh`: exit 0, 0 FAIL.
  - After the edit, `bash scripts/test-unit.sh`: exit 1. Go: 20 packages ok. Frontend: 895/895. `release.test.sh`: 25 FAIL, all `#210/`. `release-ask-ai.test.sh` and `install-release.test.sh`, run separately: PASS.
  - A scratch "after" tree passes all 26 checks. The mutations (delete `contents: read`, pin `Xcode.app`, a conditional gates line) each fail the named test.
  - The hook refused the run-210 build-env prefix, saying the session belonged to run 211, so I ran the suite without a prefix (see `handoff-T-red.md`).

## F — implementation against the RED (Phase 5/6) — 2026-12-04T14:47:37-07:00
- **Decided:**
  - Extended `release-kai.yml` in place as a verification build: `xcode-27`; `DEVELOPER_DIR` pinned to `/Applications/Xcode_27.1.app/...` with a guard step; `contents: read` + `checks: read`; no `dry_run`/`DRY_RUN` and no draft step; the gates always run with `--no-release-check`; the artifact is `kai-<version>-verification-adhoc`; the name is "Release verification" and the job is `Build, verify, package`.
  - `release-local.sh`: comments and the `EXCLUDE_CHECK` string only.
  - `releasing.md`: a "One release path" paragraph in "The operator"; `release-local.sh`'s section renamed "The release Mac: `scripts/release-local.sh`"; a new "Automated verification build" section, including what a failed run means for a release.
  - `dev-signing.md:47` now links releasing.md (#36).
  - Every choice follows A's warns #1-#7.
- **Assumed:**
  - Xcode 27.1 stays on the `xcode-27` image for now (A read the runner-images README). The guard step turns its removal into a named failure.
  - The PR title will be `ci(...)`/`chore(...)`, so `changelog-check.sh` needs no CHANGELOG entry.
- **Hedged:**
  - Whether the app builds and `release-verify.sh` launches on the hosted image is not verified: Actions cannot run here, and that is a Tier 2/3 check.
  - Smoke-matrix wording is left untouched for Run T's #157 rebase (A warn #8).
- **Evidence:**
  - `bash scripts/test-unit.sh` exits 0: all 26 `#210` checks ok, Go 20 packages ok, frontend 895/895, the release scripts PASS.
  - `actionlint` with CI's flags exits 0.
  - `bash -n scripts/release-local.sh` is clean.
  - `evidence.md` has 6 source facts.
  - The hook refused the run-210 build-env prefix, claiming run 214, so the suite ran without a prefix.

## T — verify GREEN + Tier 2 (Phase 7) — 2026-12-04
- **Decided:** GREEN with no blocking issue. `bash scripts/test-unit.sh` exits 0 (Go 20 packages, frontend 895/895, release scripts PASS), all 26 `#210/` checks ok. Seven one-at-a-time mutations in a scratch copy each fail the named test, so the tests pin behavior. I changed no test and no production code.
- **Assumed:** a static check over the repo files is the right tier for the final suite, as in Phase 4. The GitHub anchor `#signing-and-what-it-costs-users` resolves to the `## Signing, and what it costs users` heading (GitHub drops the comma).
- **Hedged:** I did not verify that the app builds or launches on the hosted `xcode-27` image, or that `/Applications/Xcode_27.1.app` exists there. Actions cannot run here. The first tag push or a manual run after merge shows it. I did not judge the prose quality of the failed-build guidance (S's job).
- **Evidence:** re-ran F's commands (suite, actionlint with CI's flags, `bash -n`) and got F's results. `git status` is clean after the suite. Compared all 6 `evidence.md` excerpts to source: verbatim. Grep for stale names found none outside upstream's `release.yml` and the unrelated `dry_run_plan`. The hook refused the run-210 build-env prefix (it maps the session to run 214), so I ran without a prefix.

## A — anti-duplication gate (Phase 7) — 2026-12-04
- **Decided:** PASS. F extended `release-kai.yml`, `release-local.sh`, `docs/releasing.md`, `docs/dev-signing.md` and `release.test.sh` in place. No new file and no parallel path.
- **Assumed:** the two block-local test helpers (`rk_perms`, `rk_val`) are a warn at most. `fhas` and `fhasnt` are reused for the plain checks.
- **Hedged:** I did not review the prose of the docs (S's job) or run the workflow.
- **Evidence:** `git diff 8e1027f..9d40a3e --name-status` lists five modified files outside `docs/handoffs`, and none added.

## S - spec audit (Phase 8) - 2026-12-04
- **Decided:** REWORK, test-only, one change (`handoff-S.md`). Delete `scripts/release.test.sh:1844` (`#210/gates: the gates call carries no per-run condition`). It is a duplicate-signal sibling of `:1843` under test-quality.md §1/§3/§6: the realistic regression (the old `DRY_RUN` conditional on the gates line) fails `:1843` alone, and `:1844`'s only solo failure (flag kept, `${{ }}` appended) changes no behavior. Everything else passes: brief items 1-6, the out-of-scope list and A's eight warns are met, and the other 25 `#210/` checks each fail alone for the right reason.
- **Assumed:** no visual surface, so the browser and pixel-diff preconditions do not apply. The owner decision (2026-12-04) that the GitHub workflow only verifies is the source of truth and is not itself defective. The other prose-pinning checks (header x2, stale loop) are advisory, not findings: each fails alone for a distinct file or phrase and traces to a brief item or A warn.
- **Hedged:** the hosted build has not run, here or anywhere in the pipeline. Whether the app compiles and `release-verify.sh` launches on the `xcode-27` image is unverified, and #31 is `Closes`. O may want a pre-merge `workflow_dispatch` of the branch's file, or to treat the first post-merge run as the acceptance. I did not re-run the full `test-unit.sh`: T and F ran it green and this diff touches no Go or frontend code.
- **Evidence:** read `brief.md`, `handoff-A.md` (round 2), `handoff-A-dup.md`, `handoff-T-red.md`, `handoff-T-green.md`, `handoff-F.md`, `evidence.md` and `git diff 8e1027f` for all five changed files. Ran `bash scripts/release.test.sh` under the run's build-env prefix: exit 0, 0 FAIL, 26 `#210/` ok. Ran actionlint with CI's flags (exit 0) and `bash -n`. Ran 15 one-at-a-time mutations of the `#210` block in a scratch copy outside the worktree, each failing the named test(s); the two gates-line mutations show the duplicate. Read `actions/runner-images` (`README.md`, `xcode-27-arm64-Readme.md`): label `xcode-27` exists and Xcode 27.1 (27A9275) is at `/Applications/Xcode_27.1.app`; local `xcodebuild -version` is 27.1, 27A9275. Searched the repo for stale names and for any other job named `Build, verify, package` (none). The earlier untracked S draft in this folder was not relied on; its PASS differed from this audit only on the test-quality finding.

## T - verify GREEN, test-only rework (Phase 7, round 2) - 2026-12-04
- **Decided:** Deleted `scripts/release.test.sh` line 1844 (`#210/gates: the gates call carries no per-run condition`) per S's test-only finding; it duplicated `#210/gates: release-gates.sh always runs with --no-release-check` and pinned the shape of one line, not a behavior. No other test, and no production code, touched. PASS.
- **Assumed:** a full `test-unit.sh` re-run is unnecessary, since the diff is one removed shell assertion and no Go or frontend code changed.
- **Hedged:** the hosted `xcode-27` build is still unrun; that is a coverage hole for the first post-merge run, as S noted.
- **Evidence:** `bash scripts/release.test.sh` after the edit: exit 0, 0 FAIL, 25 `ok   #210/`; `bash -n` clean; `git diff scripts/release.test.sh` shows exactly one deleted line.

## A - anti-duplication gate, round 2 (Phase 7) - 2026-12-04
- **Decided:** PASS. The diff base 8e1027f to head 6585b9e still changes only the five files extended in place, with no added file. The only change since round 1 is T's deletion of one duplicate-signal assertion in `scripts/release.test.sh`, which reduces duplication.
- **Assumed:** the round-1 warns (block-local helpers `rk_perms` and `rk_val`, artifact name `-adhoc`) still stand as warns and need no change.
- **Hedged:** I did not run the workflow or review the doc prose (S's job).
- **Evidence:** `git diff 9d40a3e HEAD --stat` outside `docs/handoffs` shows only `scripts/release.test.sh` (1 deletion); `git diff --stat` from the merge base shows the same five files as round 1.
