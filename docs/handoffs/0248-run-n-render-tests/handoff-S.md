# Handoff-S: Run N - render tests (#139)

**Date:** 2026-12-07
**Branch:** issue-0248-render-tests
**Issue:** #248 (story #139, epic #243)
**Handoff-T reviewed:** docs/handoffs/0248-run-n-render-tests/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0248-run-n-render-tests/handoff-A.md (Phase 3) and handoff-A-dup.md (Phase 7)
**Handoff-F reviewed:** docs/handoffs/0248-run-n-render-tests/handoff-F.md
**Operator-facing report:** N/A. uiSurface is false: this run changes tests and one changelog line, with no rendered output, so there is no visual audit and no HTML report.

## A precondition
Confirmed: A returned PASS at Phase 3 (0 blocks, 7 warns) and PASS at Phase 7 (A-dup; 0 blocks, 1 warn).

## T precondition
Confirmed: T-green reports zero blocking issues (suite green, tsc clean, prettier clean, scope clean).

## Browser-tool and visual-diff-tool preconditions
Not applicable (no visual surface). No Playwright, no ImageMagick, no screenshots were needed or taken.

## Preview / spec sanity check
The spec is the brief. One point is worth the operator's eye, and it is not a defect that needs a pause: Done-when 7 asks for "an Internal line", but `docs/releasing.md:368-370` and `410-411` put test-harness plumbing in a `<!-- changelog-skip: ... -->` comment, and the release notes are the section minus that comment. A visible line would ship test internals to users, and `CHANGELOG.md` has no Internal heading. A raised this at Phase 3 (finding 7) and F followed it. I verified the convention and the precedents (`CHANGELOG.md:10`, `:31` for #217's harness). I judge criterion 7 met in substance (see below). Not an ADVISORY-HOLD: F's work matches the intent and the documented convention, and nothing upstream blocks the run.

## What I verified myself (not taken from the prior handoffs)

- **Scope.** `git diff master --name-only` outside `docs/handoffs/0248-run-n-render-tests/` and `*.test.ts` is exactly `CHANGELOG.md` and `frontend/src/components/testing/wailsHarness.ts`. Master is still 0ee0528 (merge-base equals master). No `.svelte`, `.go`, `package.json`, lockfile, `vitest.config.ts` or `vitest.setup.ts` change. No code changed after the T-red commit except the `CHANGELOG.md` line.
- **Re-listed the readers** with the brief's grep: 18 files still read source (the brief's 27, less the 9 now fully rendered, with the 3 new settings files reading nothing). Every remaining source assertion in all 18 has a reason comment directly above its `it` (a `// Source:` line; `translateProgress` uses a `// Runtime half ...; source half is a purity guard` line; `toastCss` also carries the reason at the top of the file). I read each comment against what a render would miss: CSS values and `::before`/`::after` geometry, retirement sweeps, import-direction and purity guards, entry-point wiring, the Go event name, the prepaint `<head>` order, an ADR citation comment, and one local-variable naming rule. None is "hard to mount".
- **Full frontend suite**, run by me under the run's build env and process guard: `Test Files 94 passed (94)`, `Tests 1003 passed (1003)`, Duration 13.21 s (13.8 s wall). This matches F's and T-green's numbers. Master was 16.31 s and 13.17 s per T-red, so the 2x limit (criterion 6) holds with room. I did not re-run the Go, Swift or release-script halves of `scripts/test-unit.sh`: the diff has no Go or script change, and F, T-red and T-green each ran the whole script to exit 0 on the same code.
- **tsc and prettier:** `pnpm exec tsc --noEmit` exit 0; `prettier --check` on every changed `.ts` under `frontend/src`: clean.
- **No skip, only, fails, todo, `as any` or `@ts-ignore`** in the added lines. No found bug, so no `it.fails` and no new issue is expected, and none exists. I checked the two places T said it first misread the design (realTextPanes edit on engine switch, sourceUndo Cmd+Y): master's tests never claimed either, so these were errors in T's own draft, not component bugs.
- **Changelog check:** `scripts/changelog-check.sh` prints `ok: every merged PR in range is covered`.
- **Test-quality scan over all 277 `it` blocks in the changed test files:** none without an `expect`, and none whose only assertion is `toBeTruthy`, `toBeDefined` or `not.toBeNull`.

### Independent mutation checks (criterion 3)
Method: a scratch copy of `frontend/` in the session scratchpad with `node_modules` linked; one exact, unique string replace per break; run; restore. The worktree was never touched, nothing was committed, and the scratch copy is deleted. These nine are different from T-red's 25 and T-green's 2. All nine were caught.

| Break (scratch copy only) | Test that went red |
|---|---|
| Undo button `disabled={!canUndo(...)}` to `disabled={false}` | sourceUndo: "a restored session opens with nothing to undo or redo", "each is enabled exactly while there is a step to walk" (2 failed) |
| ScreenshotWindow `emitEvent(EventScreenshotRecapture)` to `void 0` | screenshotRecaptureTooltip: "... and recaptures" (1 failed) |
| `persistLangs` saves `default_from: toLang` | sessionRetention "a picked language saves both languages ..." and swapWindow "persists the new pair ..." (2 failed) |
| `persistLangs` returns at once (never saves) | the same two tests (2 failed) |
| TranslateWindow identity note `{#if activeResult.identity}` to `{#if false}` | identityResult: "TranslateWindow ... renders the muted line" (1 failed) |
| auto-clipboard `data-tooltip` set to empty | paneHeaderTooltips: "the auto-clipboard button carries u-tooltip and a data-tooltip matching it" (1 failed) |
| Cmd+Enter handler stops calling `preventDefault()` | translateShortcut: "always prevents the default ..." and "translates only when the button would ..." (2 failed) |
| Select-all guard `if (selectAllIn(...))` dropped | translateWindowContract "Cmd+A with another modifier selects nothing" plus 2 in mountedTextAreas (3 failed) |
| `abandonRequest()` no longer calls `CancelTranslate` | mountedStop: 3 failed (request-level Stop, Esc, history Use) |

**Correction to T-green's advisory.** T-green says that removing the backend cancel in `abandonRequest()` "is caught by no test". I found that it is caught: `mountedStop.test.ts` (an existing, untouched file) fails 3 tests when the call is removed. The gap T-green named does not exist for `TranslateWindow.abandonRequest()`. This is non-blocking and only corrects an advisory. T-green's second named gap (the History shortcut's `ShowHistory()` call) I did not re-test: it is outside this run's files either way.

## Spec compliance (criteria from the brief)

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | Every in-scope test decided, one assertion at a time | YES | T-red's per-file table covers all 27 files plus 3 new ones. 18 files still read source and each remaining source assertion has a reason comment (verified file by file above). The other 9 now render. |
| 2 | No behaviour coverage lost | YES | Each removed source assertion names its render replacement. I traced `noTimeLimit` and `sessionRetention` against master's `it` titles. The Cancel, Cancelled toast and dot, and Cancel-all assertions that left `noTimeLimit` are in `mountedStop.test.ts` and `mountedScreenshotStop.test.ts` (I read their titles and one was mutated above). "Translate button reads awaiting" is in `resultPaneSettle`. The Settings-tab blocks moved to the three new files in `components/settings/`. Fewer `it` blocks (277 now) reflect merges of duplicate marker checks, not lost behaviour. |
| 3 | Each converted assertion fails when behaviour breaks | YES | T-red: 25 of 25 converted files (22 existing plus 3 new) fail against a one-line break. T-green: 2 more. Mine: 9 more, all caught. |
| 4 | Shared setup, not 20 copies | YES | One module, `components/testing/wailsHarness.ts`. It is a leaf (imports `vitest`, `svelte` and one type from `models.ts`), is named for the Wails boundary, takes the component as an argument, and is not a `*.test.ts`. Each test file keeps its own six `vi.mock` lines with lazy factories. The 8 `mounted*` files were left alone because their bodies read their own `h.*` state 16 to 70 times (not a pure simplification); the table is in T-red, and the 5 out-of-glob files are named as follow-ups. |
| 5 | No test merely deleted | YES | No file removed. A merge or removal names its replacement. |
| 6 | Suite passes; frontend not over 2x | YES | 94 files / 1003 tests; 13.21 s (mine), 13.78 s (F), 14.39 s (T-green), versus master 13.17 to 16.31 s. |
| 7 | Changelog `[Unreleased]` Internal line | YES, in the documented form | Line 11 of `CHANGELOG.md`: `<!-- changelog-skip: #139 #248 (Internal: the frontend component tests run the rendered components instead of matching source text; no change to the app) -->`. It carries the brief's wording and #139, is in `[Unreleased]`, and `changelog-check.sh` counts it. It is a skip comment, not a visible line, by A finding 7 and `docs/releasing.md`. See "For O". |
| - | "A bug found" rule | N/A | No render test contradicted a component. No `it.fails`, no `it.skip`, no new issue. |
| - | PR keywords | For O | The PR body must carry `Closes #139`, `Closes #248` and `Refs #243` each on its own line. Not checkable at this phase. |

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | No endpoint or schema change. |
| Error handling | PASS | Failure paths are pinned in the render tests (rejected `TranslateMulti`, failure kinds, cancel failures, bad shortcut combos). |
| UI/UX match to spec | N/A | uiSurface false. |
| Accessibility | N/A | No UI change. Queries use aria-labels and catalog strings, not Tailwind classes, except where the class is the contract. |
| Architecture gate | PASS | A PASS at Phase 3 and Phase 7. No finding of mine conflicts with A's verdicts. |
| Code organization | PASS | The harness is small, commented, and a leaf. `wails` state resets per test, and `unmountAll` runs in `afterEach`. |
| Security | N/A | No auth, input or secret handling changed. |
| Performance | PASS | Frontend suite 13.2 s, in line with master. |
| Visual regression | N/A | No visual surface; the project has no Playwright suite for it. |
| Naming consistency | PASS | The harness name matches the boundary it fakes. The three new settings files follow the `components/settings/<tab><Topic>.test.ts` pattern. |
| Test quality (`testing/test-quality.md` §7) | PASS | See below. |

### Test-quality audit (§7)
- **Per test (1-4):** I read `contextChatWiring`, `detectedSourceNote`, `generalTabSourceSwitch` and the harness in full, and the title lists of every other converted file against master's. Each converted test names one behaviour, queries by catalog string or aria-label, and asserts rendered DOM, a call at the faked Wails boundary, or an emitted event. Each fails in isolation for the right reason (the 36 mutations across T-red, T-green and this audit). The tier is right: mount the smallest component that owns the behaviour (TranslateCard, ContextChatPanel and the settings tabs directly, not the 2700-line window), and call pure modules directly.
- **Boundary-call assertions are not the "mock-shaped" smell here.** The brief names "calls made to the faked Wails boundary" as a valid render assertion. The ones I read assert what the window sends to the backend (`retranslate` payload, `cancel` ids, `SaveConfig` contents), which is the window's observable output, not internal call structure.
- **Per suite (5-6):** proportionate. A conversion is one-for-one with merges where two source tests described one behaviour (`engineSelectProportion` 3 to 2, `restoredNotFailed` 3 to 2, `swapWindow` 8 to 7). New tests exist only where a Settings-tab assertion needed a home (3 files, 10 tests). No assertion-free, tautological or weak-only test (scan of 277 `it` blocks). No snapshots. No real-clock waits in the window tests (fake timers); the two `setTimeout(r, 0)` flushes are in the new settings tests and copy the existing `components/settings/*.test.ts` pattern.
- **No "delete or merge this test" finding.** The kept source assertions are not duplicates of render tests: each guards something a render cannot see.

## Scope check
Delivered exactly the brief's scope: test files, one shared helper module, `CHANGELOG.md`, and the run's handoff directory. No over-delivery. Under-delivery: none against criteria 1 to 7. The follow-up migration of the inline-fake files is deliberately out of scope.

## Verdict

PASS - all seven acceptance criteria are met, the implementation matches the brief, and quality is acceptable. Ready for O to commit and open the PR.

## For O (decisions, not blockers)
1. **Criterion 7's form.** The line is a `changelog-skip` comment rather than a visible "Internal" line. This follows `docs/releasing.md` and A finding 7. If you want a visible line, criterion 7 needs to name a heading; otherwise nothing to do.
2. **PR body.** It must carry `Closes #139`, `Closes #248` and `Refs #243`, each on its own line. The PR should also point to T-red's per-file table (criterion 2's "handoff has a table") and its mutation table.
3. **The harness counts as production by path** (`pathSets` puts `frontend/src/**` in `production`), as A finding 4 and #247's `internal/testsupport` precedent warned. If a downstream gate keys on "production file changed", expect the harness to trip it. It is the one allowed shared helper (brief, Files/In), authored by T as test code.

## Advisory notes (non-blocking)
- **Two fake-set patterns now coexist** (A-dup warn): the harness (22 converted files) and the older inline set (the 8 `mounted*` files plus `translateWindowPinDefault`, `translateWindowGear`, `translateTrigger`, `systemSpeedMounted`, `historyUseRestore`). A follow-up issue could migrate the 13 as a deliberate body rewrite.
- **Stale comment in production** (out of scope here): `TranslateWindow.svelte` keeps a `<!-- prettier-ignore -->` whose comment says "the #161 source-contract test reads it". No test reads it any more. Remove it in a later change.
- **T-green's `abandonRequest` gap note is wrong** (see the correction above). The History shortcut's `ShowHistory()` call remains unpinned, as on master.
