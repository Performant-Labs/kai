# [Run D: release path (#36, #31)](https://github.com/Performant-Labs/kai/issues/210)

Run D of epic #198 (wave 1). One pipeline run, one PR.

**Area:** release scripts and workflow, `docs/releasing.md`

**Needs from the owner:** #36 closes only after an update on a second Mac keeps the signature (Refs, not Closes, for #36).

## What this run builds (amended 2026-12-04 after the architecture review BLOCK)

The criteria copied below are mostly shipped already (#36 in 60b965e; #31 Phase 1 in ad9a03b, 7a1fdf7, c18ab27). The work left is to make `release-kai.yml` actually run, and to give it one role that cannot clash with the release Mac.

**Owner decision (André, 2026-12-04): the GitHub workflow is verification only.** It never creates a GitHub Release, draft or otherwise. The release Mac (`scripts/release.sh` -> `scripts/release-local.sh`) stays the only signer (Kai Release; the key stays on that Mac, docs/releasing.md "Signing") and the only producer of the draft release. No signing secret goes to GitHub. This overrides #31's step 5 ("creates a draft GitHub Release"); the PR body records that.

Build exactly this, extending the existing files in place (no new workflow file, no new script unless a test needs one):

1. **`.github/workflows/release-kai.yml`**
   - `runs-on: macos-26` -> `runs-on: xcode-27` (GitHub-hosted Apple Silicon image, macOS 27, Xcode 27.1 default, macosx27 SDKs).
   - Pin Xcode with `DEVELOPER_DIR` the way `scripts/release-local.sh:57-64` does, instead of relying on the image default.
   - Remove the "Create the draft release" step and the `contents: write` permission (read is enough). Remove the `dry_run` input and the `DRY_RUN` plumbing: every run, tag push or manual, uploads the assets as a workflow artifact and nothing else.
   - The build stays ad-hoc signed (bare `make darwin-package`), and that is correct for an artifact that is never published. Name the artifact so it cannot be mistaken for a release, e.g. `kai-<version>-verification-unsigned`, and say in the workflow's header comment that it is a verification build, never distributed.
   - Rename the workflow from "Release (draft)" to "Release verification", and the job from `Build, verify, package, draft` to `Build, verify, package`. The same string is also the `EXCLUDE_CHECK` value at release-kai.yml:80 and `scripts/release-local.sh:96`: rename all three together.
   - Retire the "cannot build today" note at release-kai.yml:1-4 and rewrite the header comment for the new role.
2. **`scripts/release-local.sh`**: retire the "cannot build today" note (lines 19-21); update the `EXCLUDE_CHECK` string (above). No change to its signing rules: it remains the only path that signs with Kai Release and creates the draft.
3. **`scripts/release.sh`**: no change to who creates the draft. Only touch it if a comment claims the workflow makes the draft.
4. **`docs/releasing.md`**: retire the "cannot build today" note (264-269). Rewrite "The operator" and "Automated release (draft)" (rename the latter "Automated verification build") so they describe ONE path: the tag push starts a verification build on GitHub; the release Mac signs, packages and creates the draft; the verification build's artifact is never published. Say what a failed verification build means for a release (a person reads it before publishing).
5. **`docs/dev-signing.md:47`**: replace the flat claim that a self-signed certificate "does not help on other people's Macs" with a link to docs/releasing.md, which tracks that as the open #36 question (AGENTS.md: one place per decision).
6. **Test**: add assertions to an existing release test that `scripts/test-unit.sh` already runs (`scripts/release.test.sh`): release-kai.yml uses `runs-on: xcode-27`, sets `DEVELOPER_DIR`, contains no `gh release create` and no `contents: write`, and its job name equals the `EXCLUDE_CHECK` string in release-local.sh. Do NOT edit `scripts/test-unit.sh` or `.github/workflows/ci.yml` (Run T, #213, owns them).

Out of scope: signing in CI, Developer ID and notarization, upstream's `release.yml`, and the second-Mac check for #36 (a hand check).

**PR body:** `Closes #31`, `Refs #36` (#36 waits on the second-Mac update check), `Refs #198`.

## Stories

- [ ] #36 Sign releases with a stable self-signed certificate (Kai Release)
- [ ] #31 Automate the release: build, verify, package and publish a draft from a tag

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #36: Sign releases with a stable self-signed certificate (Kai Release)

_From the story's **Summary** section:_

Releases were ad-hoc signed when this issue was filed: the code requirement was the binary's hash and every build was a new identity to macOS (permissions lost on each install). That is fixed: since 0.4.0 releases are signed with the stable self-signed **"Kai Release"** certificate, so the requirement is `identifier + certificate` and survives rebuilds, as the `Kai Dev` certificate already did for the dev app (docs/dev-signing.md). Everything below shipped in commit 60b965e ("ci(#36): sign releases with a stable self-signed certificate (Kai Release)" — it added both scripts and updated both docs and `sign-check.sh`). v0.4.1 and v0.5.0 were published signed with it: the 0.4.x private key was later lost, so 0.5.0 was signed with a re-made certificate of the same name — a one-time identity change every user had to re-grant, documented in CHANGELOG 0.5.0 "Breaking Changes" ("The signing certificate changed"); later releases keep the new key (a `release-cert.sh` certificate lasts 10 years, scripts/release-cert.sh:59).

- [x] `scripts/release-cert.sh`: creates the `Kai Release` code-signing certificate in the login keychain (not `Kai Dev`) — the name defaults to "Kai Release" (scripts/release-cert.sh:4,26), it makes a 10-year 2048-bit code-signing-only certificate with the system LibreSSL and imports it into the login keychain for codesign (scripts/release-cert.sh:59-63), and refuses to duplicate an existing identity (scripts/release-cert.sh:34-38).
- [x] `scripts/release-local.sh` signs with it, refuses ad-hoc, and checks the result — `ident="${KAI_RELEASE_SIGN_IDENTITY:-Kai Release}"` (scripts/release-local.sh:74); a missing identity is fatal with "run scripts/release-cert.sh once, or pass --ad-hoc" and there is no silent fallback (scripts/release-local.sh:76-78); `--ad-hoc` is the explicit opt-out that says what it costs (scripts/release-local.sh:9,75,80-82); and the packaged app must have a stable, non-binary-hash requirement (`sign-check.sh bin/Kai.app --require-stable`, scripts/release-local.sh:132-135).
- [x] Docs: `docs/releasing.md` carries the whole story in "Signing, and what it costs users" (docs/releasing.md:84-122 — what the certificate fixes, the key being the identity, Gatekeeper and `install-release.sh`, Developer ID as the real fix); `docs/dev-signing.md:74-78` points releases at `Kai Release`, not `Kai Dev`; and the standing Known Issues line is rewritten for the new facts (docs/releasing.md:310-316: permissions are granted to the identity, "later updates should keep them, but that is not verified on other Macs yet (#36)").
- [ ] **Unverified:** whether a self-signed requirement keeps the permissions across an update on another user's Mac (docs/dev-signing.md:143-147 — TCC cannot be exercised headlessly; docs/releasing.md:99-102 tracks it here). Check on a second Mac with two releases signed by the same certificate.
- [ ] Docs contradiction found while re-verifying this body (2026-10-19): `docs/dev-signing.md:47` still says flatly that a self-signed certificate "does not help on other people's Macs", while `docs/releasing.md:99-102` treats exactly that claim as the open question this issue tracks. Left unchanged in this documentation-truth pass; pick one wording when the second-Mac check closes this issue.

Not in scope: Developer ID and notarization (needs an Apple Developer Program membership). Gatekeeper still blocks a downloaded copy; install with `scripts/install-release.sh`.

Related: #27 (identifiers), #31 (release tooling).

## #31: Automate the release: build, verify, package and publish a draft from a tag

_From the story's **Phase 1 (this issue): draft release from a tag** section:_

A new workflow, `.github/workflows/release-kai.yml`, leaves upstream's `release.yml` untouched. On a pushed `vX.Y.Z` tag (or by hand for an existing tag) it, on a GitHub-hosted Apple Silicon macOS runner:
1. checks the tag, the version files and the CHANGELOG section agree;
2. builds with `make darwin-package VERSION=X.Y.Z`, then `scripts/release-tree-check.sh`;
3. runs `scripts/release-verify.sh` and `scripts/release-package.sh`;
4. builds the notes with a new `scripts/release-notes.sh` (the CHANGELOG section plus the Installing paragraph);
5. creates a **draft** GitHub Release with the four assets. A person runs the manual smoke matrix on the built app and publishes it.

A `dry_run` input uploads the assets as a workflow artifact and creates no release.

Refs #198

## Source material read
- scripts/release-cert.sh
- scripts/release-local.sh
- scripts/sign-check.sh
- docs/releasing.md
- docs/dev-signing.md
- .github/workflows/release-kai.yml
- .github/workflows/release.yml
- scripts/release-tree-check.sh
- scripts/release-verify.sh
- scripts/release-package.sh
- scripts/release-notes.sh
- scripts/install-release.sh
- CHANGELOG.md
