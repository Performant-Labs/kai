# Handoff-T-red: Phase 4 - Run D: release path (#36, #31)

**Date:** 2026-12-04
**Branch:** issue-0210-run-d-release-path
**Brief / wireframe reviewed:** docs/handoffs/0210-run-d-release-path-36-31/brief.md (as amended in b1383bb); handoff-A.md round 2 (PASS, 8 warns). Wireframe: N/A (no UI surface).

## A precondition
Confirmed: A returned PASS on the plan, round 2 (commit 8a5cb3e, `handoff-A.md`).

## Tests authored
One labelled section in `scripts/release.test.sh`, `# #31/#210: release-kai.yml is a verification build only`. It goes after the AC7 static docs checks and before the R5(5) / `norealbins` finale, as A's warn #7 says. `scripts/test-unit.sh` already runs this file, so no wiring was needed: `test-unit.sh` and `ci.yml` are untouched (Run T, #213, owns them).

**Tier: static repo-file checks (unit-equivalent).** Every behavior in this run is a property of four text files: the workflow YAML, a script comment and string, and two docs. GitHub Actions cannot run headlessly here, and `release-local.sh` needs a signing Mac. A grep over the file is the cheapest tier that can tell right from wrong, and the file already checks repo files this way (`AC7`, `fhas`/`fhasnt`). The section adds two small helpers:
- `rk_perms` prints the permissions the job really runs with: its own block if it has one (a job block replaces the workflow's), otherwise the workflow-level block.
- `rk_val` checks an extracted value: not empty, matches, and optionally does not match.

| # | Test name (`ok`/`FAIL` label) | Behavior pinned (source) |
|---|---|---|
| 1 | `#210/runner` | the job `runs-on: xcode-27` (brief 1) |
| 2 | `#210/xcode` | `DEVELOPER_DIR` is set (job `env:` or `$GITHUB_ENV`) to a versioned `/Applications/Xcode_27.x.app/Contents/Developer`, not the default-symlink `Xcode.app` (brief 1; A warn #3) |
| 3 | `#210/role: ...named Release verification` | top-level `name: Release verification` (brief 1) |
| 4 | `#210/role: ...never creates a GitHub Release` | no `gh release create` (brief 1, 6; owner decision) |
| 5 | `#210/role: ...no contents: write` | no `contents: write` anywhere (brief 1, 6) |
| 6 | `#210/perms` | the effective job permissions include both `contents: read` and `checks: read`. Deleting the line, instead of changing it to read, fails this test (A warn #2) |
| 7 | `#210/role: no dry_run ... DRY_RUN` | the `dry_run` input and the `DRY_RUN` plumbing are gone (brief 1) |
| 8 | `#210/role: the summary does not report a draft release` | the Summary step no longer says "A draft release was created" (A warn #6) |
| 9 | `#210/secrets (guard)` | **invariant guard**: no `secrets.` in the workflow (owner decision: no signing secret goes to GitHub). It already holds, so it passes now; F's change must keep it true. It is the only assertion that is not RED, on purpose |
| 10 | `#210/gates: ...always runs with --no-release-check` | `release-gates.sh "$TAG" --no-release-check`, unconditionally (A warn #1) |
| 11 | `#210/gates: ...no per-run condition` | the gates line carries no `${{ ... }}` expression (A warn #1) |
| 12 | `#210/artifact` | the `upload-artifact` step's `name:` contains `verification` and not `unsigned`, because the build is ad-hoc signed (brief 1; A warn #4) |
| 13 | `#210/header: ...verification build` | the leading comment block says "verification build" (brief 1) |
| 14 | `#210/header: ...never distributed` | the leading comment block says it is never distributed or published (brief 1) |
| 15-17 | `#210/checkname` x3 | the job's `name:`, the workflow's `EXCLUDE_CHECK` and `release-local.sh`'s `EXCLUDE_CHECK` are each exactly `Build, verify, package`, so all three copies match (brief 1, 2, 6; A warn #7) |
| 18-20 | `#210/stale: <file> drops the old SDK-gap note` | the "cannot build today" / "runners do not have yet" / "failed to compile apple_correct.swift" notes are gone from release-kai.yml, release-local.sh and releasing.md (brief 1, 2, 4) |
| 21 | `#210/stale: ...no longer says releases are ad-hoc signed` | `release-local.sh` drops the false "releases are ad-hoc signed" comment (A warn #6) |
| 22 | `#210/docs: ...Automated verification build section` | `docs/releasing.md` has a `## Automated verification build` heading (brief 4) |
| 23 | `#210/docs: ...no longer refers to Automated release (draft)` | neither the heading nor the `:221` cross-reference keeps the old name (brief 4; A warn #5) |
| 24 | `#210/docs: release-kai.yml no longer points at an Automated release section` | the header's `("Automated release")` pointer is updated (A warn #5) |
| 25 | `#210/docs: dev-signing.md drops the flat other-Macs claim` | "does not help on other people's Macs" is gone (brief 5) |
| 26 | `#210/docs: the stable-certificate paragraph links releasing.md` | the paragraph that held the claim (found by "Signing with a stable certificate") has a markdown link to `releasing.md` (brief 5) |

What the tests do not pin, on purpose: the exact wording of the rewritten prose, the artifact's full name (the brief says "e.g."), and the heading under which F puts `release-local.sh`'s steps (A warn #5 leaves that to F). They do not check A warn #8 (keep Run T's smoke-matrix lines intact); that is a merge concern, not a property of the file. The second-Mac check for #36 is a hand check and out of scope.

**Whether the tests can pass.** I made a scratch "after" tree, a plausible F implementation that copies the four files and edits them, and all 26 checks pass on it. Three mutations of that tree each fail the named test:
- deleting the job's `contents: read` line fails `#210/perms`;
- pinning `/Applications/Xcode.app` fails `#210/xcode`;
- adding a `${{ }}` condition to the gates line fails both `#210/gates` checks.

The scratch tree is outside the worktree.

## RED confirmation
Command: `bash scripts/test-unit.sh` (the authoritative suite, `.aftersight/project.json`).

Result: exit 1, failing only in the new section.
- Go: all 20 packages pass.
- Frontend: 82 test files, 895 tests pass.
- `release.test.sh`: every assertion that existed before passes. Of the new ones, 25 FAIL and the guard (#9) is ok, then `FAILED`.
- `test-unit.sh` uses `set -e`, so it stopped there. I ran the two later scripts separately: `release-ask-ai.test.sh` gives PASS (exit 0), and `install-release.test.sh` gives PASS (exit 0).
- Baseline before my edit: `release.test.sh` exit 0, 0 FAIL lines.

Each failure names the behavior F has to deliver: an old string still present, or a new value missing. None is a setup, syntax or harness error (`bash -n` is clean). Exact output:

```
FAIL #210/runner: the job runs on the GitHub-hosted xcode-27 image (wanted /^[[:space:]]+runs-on:[[:space:]]*xcode-27[[:space:]]*$/ in release-kai.yml)
FAIL #210/xcode: DEVELOPER_DIR pins a versioned Xcode 27 on the runner (wanted /DEVELOPER_DIR[[:space:]]*[:=][[:space:]]*"?/Applications/Xcode_27\.[0-9]+(\.[0-9]+)?\.app/Contents/Developer/ in release-kai.yml)
FAIL #210/role: the workflow is named Release verification (wanted /^name:[[:space:]]*["']?Release verification["']?[[:space:]]*$/ in release-kai.yml)
FAIL #210/role: the workflow never creates a GitHub Release (did not want /gh release create/ in release-kai.yml)
FAIL #210/role: the workflow asks for no contents: write (did not want /contents:[[:space:]]*write/ in release-kai.yml)
FAIL #210/perms: the release job's permissions are not contents: read + checks: read (got ' contents: write # gh release create checks: read # CI on the tagged commit')
FAIL #210/role: no dry_run input and no DRY_RUN plumbing remain (did not want /dry_run|DRY_RUN/ in release-kai.yml)
FAIL #210/role: the summary does not report a draft release it never makes (did not want /draft release was created/ in release-kai.yml)
ok   #210/secrets (guard): no repository secret reaches the verification build
FAIL #210/gates: release-gates.sh always runs with --no-release-check (wanted /release-gates\.sh[[:space:]]+"?\$\{?TAG\}?"?[[:space:]]+--no-release-check/ in release-kai.yml)
FAIL #210/gates: the gates call carries no per-run condition (did not want /release-gates\.sh.*\$\{\{/ in release-kai.yml)
FAIL #210/artifact: the artifact's name says verification, and not unsigned (it is ad-hoc) (got 'kai-${{ env.VERSION }}', wanted /verification/ and not /unsigned/)
FAIL #210/header: the header comment calls it a verification build (got 'NOTE: this cannot build the app today. The app targets a newer Apple SDK than the macos-26 runner has (the first run failed to compile apple_correct.swift, issu', wanted /[Vv]erification build/)
FAIL #210/header: the header comment says the build is never distributed (got 'NOTE: this cannot build the app today. The app targets a newer Apple SDK than the macos-26 runner has (the first run failed to compile apple_correct.swift, issu', wanted /[Nn]ever[^.]*(distribut|publish)/)
FAIL #210/checkname: the job's name: is Build, verify, package (got 'Build, verify, package, draft', wanted /^Build, verify, package$/)
FAIL #210/checkname: the workflow's EXCLUDE_CHECK is the job name (got 'Build, verify, package, draft', wanted /^Build, verify, package$/)
FAIL #210/checkname: release-local.sh's EXCLUDE_CHECK is the job name (got 'Build, verify, package, draft', wanted /^Build, verify, package$/)
FAIL #210/stale: release-kai.yml drops the old SDK-gap note (did not want /cannot build the app today|runners do not have yet|failed to compile .?apple_correct\.swift/ in release-kai.yml)
FAIL #210/stale: release-local.sh drops the old SDK-gap note (did not want /cannot build the app today|runners do not have yet|failed to compile .?apple_correct\.swift/ in release-local.sh)
FAIL #210/stale: releasing.md drops the old SDK-gap note (did not want /cannot build the app today|runners do not have yet|failed to compile .?apple_correct\.swift/ in releasing.md)
FAIL #210/stale: release-local.sh no longer says releases are ad-hoc signed (did not want /releases are ad-hoc signed/ in release-local.sh)
FAIL #210/docs: releasing.md has an Automated verification build section (wanted /^##[[:space:]]+Automated verification build[[:space:]]*$/ in releasing.md)
FAIL #210/docs: releasing.md no longer refers to Automated release (draft) (did not want /Automated release \(draft\)/ in releasing.md)
FAIL #210/docs: release-kai.yml no longer points at an Automated release section (did not want /"Automated release"|\("Automated release/ in release-kai.yml)
FAIL #210/docs: dev-signing.md drops the flat other-Macs claim (did not want /does not help on other people/ in dev-signing.md)
FAIL #210/docs: the stable-certificate paragraph links releasing.md (got 'Signing with a stable certificate changes the requirement to `identifier "com.performantlabs.kai" and certificate leaf = H"..."`, which does not change between ', wanted /\]\(releasing\.md(#[^)]*)?\)/)
FAILED
```

Environment note: the process-guard hook refused this run's own build-env prefix (issue 210, this worktree). It reported that the session belonged to issue 211, a parallel run (`issue-0211-run-a-translate-window`). I did not adopt the other run's prefix. I ran the suite with no prefix, which the hook allows, under the plugin's automatic guard. Nothing in this suite uses the prefix's values (no Rust target dir, no e2e artifact folder). O may want to check why the hook's run mapping pointed at 211.

## Ready for F
RED is valid. F may implement against these tests. Notes for F:
- Every #210 FAIL line above has to turn `ok`, and `#210/secrets (guard)` has to stay `ok`.
- Only `scripts/release.test.sh` is a test file. Do not edit it: if a test looks wrong, route it back to T.
- The A warns the tests pin, and where (#1, #2, #3, #4, #5, #6 and #7), are in the table.
