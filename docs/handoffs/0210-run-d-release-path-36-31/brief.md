# [Run D: release path (#36, #31)](https://github.com/Performant-Labs/kai/issues/210)

Run D of epic #198 (wave 1). One pipeline run, one PR.

**Area:** release scripts and workflow, `docs/releasing.md`

**Needs from the owner:** #36 closes only after an update on a second Mac keeps the signature (Refs, not Closes, for #36).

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
