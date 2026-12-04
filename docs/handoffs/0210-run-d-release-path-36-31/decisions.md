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
