# [Run T: test infrastructure (#135, #139, #186, #157)](https://github.com/Performant-Labs/kai/issues/213)

Run T of epic #198 (wave 1). One pipeline run, one PR.

**Area:** CI workflows, vitest config, the Go test, VM scripts

**Needs from the owner:** Parallels for #157: a macOS guest VM, upgraded from macOS 26.6 to 27. #138 (why UI automation is blocked on macOS 27) is background, not a story of this run.

## Stories

- [ ] #135 Test harness groundwork: run all tests everywhere + required GitHub PR check
- [ ] #139 Add a Svelte component-render test harness (tests currently regex the .svelte source)
- [ ] #186 TestSavedCnbUpdaterSourceMigratesOnLoad fails under the full suite: TempDir cleanup 'fdopendir: bad file descriptor'
- [ ] #157 Automate the release smoke test in a macOS VM (Parallels), so a release needs no one at the keyboard

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #135: Test harness groundwork: run all tests everywhere + required GitHub PR check

_From the story's **Tests (t-red first)** section:_

- (a) the widened Go command runs and passes **including** `pkg/wails-updater-providers`
- (b) `pnpm test` runs the example test green
- (c) deliberately break one assertion → the PR check (fleet `ci.yaml` / PushRequest) goes red on a trial PR; restore → green
- (d) google engine with `Endpoint` pointed at a loopback `httptest.Server`: request hits the test server (no real network), `TranslateResult.From` populated from a gtx-shaped fixture

Size: ≤ half day.

## #139: Add a Svelte component-render test harness (tests currently regex the .svelte source)

_From the story's **body** section:_

> Copied from Performant-Labs/kai-private#78 (opened 2026-09-26). References like `Performant-Labs/kai-private#N` point to the private repository's numbering.

Several tests (e.g. `frontend/src/components/translateWindowGear.test.ts`, `langLearn.test.ts` wiring contract, `defaultLang.test.ts`) assert component behavior by reading the `.svelte` / `.svelte.ts` source from disk and regex-matching it, because vitest here has no Svelte compilation (`vitest.config.ts` is deliberately Wails- and rune-free). PR-Agent flags this pattern: such a test passes whenever the strings exist, even if the behavior never runs at runtime. Add a jsdom component-render setup (Svelte plugin for vitest) so component behavior (gear click calls ShowSettings, pin re-applied on the Settings closing event, flipped-target notice renders) can be tested for real, then convert the source-contract tests. Related: Performant-Labs/kai-private#28 (no live UI walkthrough on this stack).

## #186: TestSavedCnbUpdaterSourceMigratesOnLoad fails under the full suite: TempDir cleanup 'fdopendir: bad file descriptor'

_From the story's **Done when** section:_

The test closes what it opens before returning, and the full suite passes repeatedly.

## #157: Automate the release smoke test in a macOS VM (Parallels), so a release needs no one at the keyboard

_From the story's **Acceptance criteria** section:_

- [ ] A written spike result first: Parallels Tools installs, `prlctl exec` (or SSH) works, and whether Accessibility can be granted without a person. If it cannot, say so and stop.
- [ ] `scripts/release-smoke-vm.sh <zip> <version>` reverts the snapshot, runs the covered steps, prints PASS/FAIL per step, and leaves the VM reverted.
- [ ] It never touches the host desktop, and never touches the original `macOS` VM.
- [ ] `docs/release-checklist.md` and `docs/releasing.md` say which of steps 17-22 the script covers and which stay manual or become Known Issues lines.
- [ ] Tested by running it against the published v0.1.0 zip, and once against a deliberately broken build to show it fails.

Refs #198

## Source material read

- frontend/src/components/translateWindowGear.test.ts
- frontend/src/utils/langLearn.test.ts
- frontend/src/i18n/defaultLang.test.ts
- frontend/vitest.config.ts
- ci.yaml
- pkg/wails-updater-providers/README.md
- docs/release-checklist.md
- docs/releasing.md
- scripts/release-smoke-vm.sh (not found)
