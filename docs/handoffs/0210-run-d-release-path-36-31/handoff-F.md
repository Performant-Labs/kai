# Handoff-F: Phase 5/6 - Run D: release path (#36, #31)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Issue:** #210

## What was done
- `.github/workflows/release-kai.yml`: rewritten in place as a verification build (brief item 1).
  - Named "Release verification"; the job is named `Build, verify, package`.
  - Runs on `xcode-27`, with job-level `DEVELOPER_DIR: /Applications/Xcode_27.1.app/Contents/Developer`. A new first step, "Check the Xcode pin", fails with a clear message if the image no longer has that Xcode, then prints `xcodebuild -version`.
  - Job permissions are `contents: read` + `checks: read`.
  - The `dry_run` input, the `DRY_RUN` env and the "Create the draft release" step are removed.
  - The gates always run as `release-gates.sh "$TAG" --no-release-check`.
  - The artifact is `kai-<version>-verification-adhoc`.
  - The Summary step is rewritten for the verification role and points at the release Mac for the draft.
  - The concurrency group is renamed `release-verification-...`.
  - The header comment is rewritten for the new role, and the "cannot build today" note is gone.
- `scripts/release-local.sh` (comments and one string; no logic change, signing rules untouched):
  - `:17-23` "why a Mac" now gives the real reason: the Kai Release key stays on the release Mac, and the hosted runner only builds for verification.
  - `EXCLUDE_CHECK="Build, verify, package"`, and the comment above it describes the verification job (A warn #6).
  - The false "releases are ad-hoc signed" comment is corrected (A warn #6).
- `docs/releasing.md` (brief item 4):
  - "The operator" gains a "One release path" paragraph. The tag push starts the verification build; the release Mac signs, packages and creates the draft. "The workflow" in this doc means `release.sh`, and the GitHub job is always "the verification build".
  - The `:221` cross-reference is updated.
  - "Automated release (draft)" is renamed "The release Mac: `scripts/release-local.sh`". Its content is unchanged, including the smoke-matrix bullets (A warn #5, #8).
  - A new `## Automated verification build` section replaces "Why not a hosted runner". It covers what the build does, what it never does, and what a failed verification build means for a release.
  - The `:143` aside now reads "this repo's notes once said", because dev-signing.md no longer says it.
- `docs/dev-signing.md:44-49`: the flat "does not help on other people's Macs" claim is replaced by a statement that it is unverified, plus a link to `releasing.md#signing-and-what-it-costs-users`, where #36 tracks it (brief item 5).
- `docs/handoffs/0210-run-d-release-path-36-31/evidence.md`: new, with 6 source facts.

## Design decisions
- **Xcode pin is versioned (`Xcode_27.1.app`), not `Xcode.app`** (A warn #3). On the image, `Xcode.app` is a symlink to the default Xcode. 27.1 matches the release Mac. I added a guard step so that if the image drops 27.1 the run fails with "update the pin" instead of an obscure toolchain error. That step uses `xcodebuild` only and needs no checkout.
- **Gates always pass `--no-release-check`** (A warn #1). This follows the existing rule that a run which creates no release skips check 4. Without it, a hand run on a published tag would fail. On a tag push the check is pointless anyway, because a read token cannot see the draft.
- **Job permissions `contents: read` kept explicitly, not deleted** (A warn #2). A job block replaces the workflow block.
- **Artifact suffix `-verification-adhoc`**, not `-unsigned` (A warn #4). The bare `make darwin-package` signs ad-hoc (evidence: `codesign-app.sh:7-8`).
- **Doc structure (A warn #5):** `release-local.sh`'s steps stay under a heading that names the release Mac. "Automated verification build" covers only the hosted job and replaces the old "Why not a hosted runner" paragraph.
- **A failed verification build, in the docs:** a failure in the gates, build, verify or package is a tag fault, so don't publish and release the next patch. A runner failure (lost Xcode pin, an outage) does not block, but is recorded as an override in the checklist issue, consistent with "Were the tests run?". The draft is never deleted (the release.sh rule).
- **Smoke-matrix lines left word-for-word** (`releasing.md` "The operator" :43-50 and "What stays manual"), so Run T's #157 rebase stays small (A warn #8).

## Reuse / extend-vs-new
Extended `release-kai.yml` in place, per brief item 1 ("no new workflow file, no new script"). Reused `scripts/release-gates.sh` unchanged, and reused the `DEVELOPER_DIR` mechanism from `release-local.sh:57-64`. No new object.

## Architecture notes for A
- No new module, script or dependency.
- Interface change: the workflow's `workflow_dispatch` input `dry_run` is removed, and the check-run name changes from `Build, verify, package, draft` to `Build, verify, package` (all three copies renamed together). A found no ruleset or branch protection naming it, and nothing consumes the old artifact name.
- `release.sh` is untouched (brief item 3): nothing in it claims the workflow makes the draft.
- `scripts/test-unit.sh` and `ci.yml` are untouched (Run T owns them).

## Deviations from spec / wireframe
None.
- The brief's artifact example `-verification-unsigned` became `-verification-adhoc`, per A warn #4. The brief says "e.g.", and the test requires "not unsigned".
- The brief's "rename 'Automated release (draft)' to 'Automated verification build'" is done as A warn #5 recommends: the release Mac's steps get their own heading, and "Automated verification build" is the hosted job's section.

## Tier 1 self-check (incl. tests now GREEN)
`bash scripts/test-unit.sh` (the authoritative suite): **exit 0**.
- Go: 20 packages `ok`.
- Frontend: `Test Files 82 passed (82)`, `Tests 895 passed (895)`.
- Release script tests: `PASS` x3.
- 0 `FAIL` lines.

All 26 `#210` checks are ok:
```
ok   #210/runner: the job runs on the GitHub-hosted xcode-27 image
ok   #210/xcode: DEVELOPER_DIR pins a versioned Xcode 27 on the runner
ok   #210/role: the workflow is named Release verification
ok   #210/role: the workflow never creates a GitHub Release
ok   #210/role: the workflow asks for no contents: write
ok   #210/perms: the release job runs with contents: read and checks: read (checkout, git fetch, the CI gate)
ok   #210/role: no dry_run input and no DRY_RUN plumbing remain
ok   #210/role: the summary does not report a draft release it never makes
ok   #210/secrets (guard): no repository secret reaches the verification build
ok   #210/gates: release-gates.sh always runs with --no-release-check
ok   #210/gates: the gates call carries no per-run condition
ok   #210/artifact: the artifact's name says verification, and not unsigned (it is ad-hoc)
ok   #210/header: the header comment calls it a verification build
ok   #210/header: the header comment says the build is never distributed
ok   #210/checkname: the job's name: is Build, verify, package
ok   #210/checkname: the workflow's EXCLUDE_CHECK is the job name
ok   #210/checkname: release-local.sh's EXCLUDE_CHECK is the job name
ok   #210/stale: release-kai.yml drops the old SDK-gap note
ok   #210/stale: release-local.sh drops the old SDK-gap note
ok   #210/stale: releasing.md drops the old SDK-gap note
ok   #210/stale: release-local.sh no longer says releases are ad-hoc signed
ok   #210/docs: releasing.md has an Automated verification build section
ok   #210/docs: releasing.md no longer refers to Automated release (draft)
ok   #210/docs: release-kai.yml no longer points at an Automated release section
ok   #210/docs: dev-signing.md drops the flat other-Macs claim
ok   #210/docs: the stable-certificate paragraph links releasing.md
```

Lint:
- `actionlint -ignore 'label ".*" is unknown' -ignore 'shellcheck reported issue' .github/workflows/release-kai.yml` (the exact flags of CI's `Pre-flight (actionlint)`, `ci.yml:31`) exits 0.
- Without the ignore, actionlint's only finding is `label "xcode-27" is unknown`. That is the class CI already ignores, because actionlint 1.7.7 predates the label.
- `bash -n scripts/release-local.sh` is clean.

Environment note: the process-guard hook refused this run's build-env prefix (issue 210). It claimed the session belonged to issue 214 (`issue-0214-run-b-history`), the same mis-mapping T reported (where it named 211). I did not adopt another run's prefix. I ran the suite with no prefix, which the hook allows, under the plugin's automatic guard. Nothing in this suite uses the prefix's values.

## Evidence appendix
`docs/handoffs/0210-run-d-release-path-36-31/evidence.md` contains 6 facts:
- `release-gates.sh` `--no-release-check` scope and parsing;
- `EXCLUDE_CHECK` exact-match semantics;
- `codesign-app.sh` ad-hoc default;
- `release-local.sh`'s `gh release create` as the only draft producer;
- CI's actionlint unknown-label ignore.

## Tests that look wrong (for T)
None.

## Known issues
- **The hosted build itself was not run.** GitHub Actions cannot run here, so whether the app compiles, launches (`release-verify.sh` on a headless runner) and packages on the `xcode-27` image is unverified. The first tag push, or a `workflow_dispatch` once this is on master, shows it. That is a Tier 2/3 check outside F's scope (A's decisions entry hedges the same point).
- **#36 stays open.** The second-Mac permissions check is a hand check, so the PR uses `Refs #36`, not `Closes`.
- **No CHANGELOG entry.** This is a release-tooling change, so a `ci(...)`/`chore(...)` PR title is skipped by `changelog-check.sh`, and the brief asks for no entry.

## Files changed
- `.github/workflows/release-kai.yml`
- `scripts/release-local.sh`
- `docs/releasing.md`
- `docs/dev-signing.md`
