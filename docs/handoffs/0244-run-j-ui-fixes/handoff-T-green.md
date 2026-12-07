# Handoff-T-green: Phase 7 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Issue:** #244 (stories #240, #241; epic #243)
**Handoff-F reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-F.md
**Handoff-T-red:** docs/handoffs/0244-run-j-ui-fixes/handoff-T-red.md

## GREEN confirmation
- `bash scripts/test-unit.sh` (under build-env and the process guard): exit 0. Swift bridge build, Go `./internal/... ./pkg/...`, frontend and both release-script suites pass.
- `pnpm test` in `frontend/`: `Test Files 89 passed (89)`, `Tests 988 passed (988)`. This matches F's report; no discrepancy. RED was 8 failed / 980 passed, so all 8 RED tests are now green and guards G1-G3 stay green.
- Spot-check that the tests pin behavior: I restored the pre-F `HistoryList.svelte` and `resultPane.ts` (from commit 6860578) and re-ran the two test files. Exactly the 8 RED tests fail again (6 #240 render tests, 2 #241 unit tests), and the guards pass. I then restored F's files; `git status` and `git diff --stat` are clean, so no production file was changed by me.
- No test was wrong; F flagged none, and I changed no test.

## Tier 1 results
- Full suite (above): PASS.
- `prettier --check` on `HistoryList.svelte`, `resultPane.ts`, `historyListScreen.test.ts`, `resultPane.test.ts`: PASS.
- Build/compile: the Swift bridge build and the Vite/vitest compile of the changed files pass. `svelte-check` cannot run in this toolchain (TypeScript 7 needs `--tsgo`; fixing it needs a `package.json` change, out of scope). No eslint in the project. F noted one pre-existing a11y warning on the row `li` click, not from this change.
- Server start / API smoke: N/A. The change is two frontend files and the changelog; no Go or endpoint change. The live check is U's.

## Tier 2 results
- Coverage per criterion: PASS (table below).
- Test quality: PASS. Each of the 8 new tests names one behavior and failed for the feature assertion in RED. The #240 tests use the real two-target sequence (first press, re-render, second press on whatever is under the pointer, dblclick), as the brief requires. The 4-way `it.each` has distinct cases, not duplicates. Suite size is proportionate (about 140 test lines for two small fixes). No redundant test found.
- Type safety: no `any` casts added; `rowButton`, `onButton` and `statusDot` signatures are typed. PASS.
- Error handling / data integrity: the Delete path now runs exactly once per double-click (asserted `DeleteHistory` called `[[3]]`). The flag cannot cause a wrong delete; the worst case is one skipped Use (F's documented edge: first press outside every row, second inside one). Advisory only.
- Fix-the-class sweep (#241): `statusDot` has one caller (`statusDots`, `resultPane.ts:292`). The tooltip is keyed on `st === 'failed'` and so follows the dot. `paneState` already uses entry presence. The request-level "Translating" button label and Stop are correct by design. #240 sweep: `HistoryList` is the single component behind both History window (`HistoryScreen.svelte`) and Settings > History (`HistoryTab.svelte`), so both are fixed. All four row buttons share `rowButton`. PASS.
- API contract / security / migration: no API, auth or schema change. N/A.
- Playwright: the project has no Playwright suite in the unit command; none run. The live surface is U's.
- Changelog: `[Unreleased]` has `### Bug Fixes` with #240, #241 and the 0.7.0 activity-log correction; `[0.7.0]` is untouched. Matches the brief.
- Evidence appendix: the five F entries match the source at the cited lines (indentation aside). The tests rely on nothing else outside the diff. No additions needed.

## Acceptance criteria status
- A double-click that begins on any row button never uses the row: PASS (tests 3-6, plus 2 for Show more; G1 keeps a row-text double-click working afterward).
- A double-click on Delete deletes exactly one row; no row is selected by the ignored press: PASS (test 1).
- A single click, Enter and keyboard activation (`detail` 0) still work: PASS (existing `.click()` tests for show-more, delete, copy; first presses with `detail: 1` in tests 1-6).
- Existing tests kept (text double-click uses the row, single click selects, Copy's double-click never uses): PASS.
- #241 each engine's dot shows its own state at once; order cancelled, done, pending, failed, idle stays; two-engine test: PASS (tests 7, 8, G2, G3).
- Sweep of `statusDot` / `statusDots` callers and other request-level "Translating": PASS (see Tier 2).
- Changelog lines: PASS.

## Blocking issues
None.

## Advisory notes
- The F-documented stale-flag edge (first press outside every row, second press on a row) is untested and can only skip one Use. Acceptable.
- Tooltip text for a failed dot is not covered by a mounted test (harness is run K's area); U should hover a failed engine's dot while another engine still runs.
- Coverage hole for U: the real `detail >= 2` second click after a layout shift in a browser (F assumed it from the walkthrough, not re-observed). U should confirm in both the History window and Settings > History, at human double-click speed.
