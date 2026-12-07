# Handoff-T-green: Run N - render tests (#139)

**Date:** 2026-12-07
**Branch:** issue-0248-render-tests
**Issue:** #248 (story #139, epic #243)
**Handoff-F reviewed:** docs/handoffs/0248-run-n-render-tests/handoff-F.md
**Handoff-T-red:** docs/handoffs/0248-run-n-render-tests/handoff-T-red.md

## GREEN confirmation
`bash scripts/test-unit.sh`, under the run's build env and process guard: **exit 0**, 4m43s real. Swift bridge built; every Go package ok; frontend `Test Files 94 passed (94)`, `Tests 1003 passed (1003)`, Duration 14.39 s (T-red: master 16.31/13.17 s, branch 16.13/16.72 s; inside the 2x limit of criterion 6); release-script tests passed; no `FAIL` / `not ok` line. This matches F's reported numbers (94 / 1003). No discrepancy. F flagged no test as wrong; none repaired.

Independent mutation spot-checks (scratch copy under the session scratchpad, production worktree untouched; breaks never committed), different from T-red's:
- TranslateWindow `swap()`: drop `persistLangs()` -> swapWindow "persists the new pair and never teaches the variant store" FAILS (1 failed, 6 passed).
- `onSourceBeforeInput`: drop the 500 ms dedupe `return` -> sourceUndo "within 500 ms of a keyboard undo, the beforeinput ... is cancelled and not applied twice" FAILS.
- Removing the backend cancel in `abandonRequest()` is caught by no test, but master had no test for it either (only a negative regex in sourceUndo), so no coverage was lost. Removing `ShowHistory()` from the history shortcut is likewise outside this run's files. Both are noted as advisory.
Together with T-red's 25/25 mutation table, converted assertions fail when behavior breaks.

## Tier 1 results
- Build / full unit suite: `bash scripts/test-unit.sh` -> exit 0. PASS.
- Type check: `pnpm exec tsc --noEmit` in `frontend/` -> exit 0. PASS.
- Lint/format: `prettier --check` on every added/modified `.ts` under `frontend/` -> all clean. PASS.
- Scope: `git diff master --name-only` outside tests and handoffs is only `CHANGELOG.md` and `frontend/src/components/testing/wailsHarness.ts` (the one allowed shared helper). No `.svelte`, `.go`, `package.json`, lockfile, `vitest.config.ts` or `vitest.setup.ts` change. PASS.
- Server start / API smoke: N/A (no production, no Go, no API change; uiSurface false).

## Tier 2 results
- Coverage per criterion: PASS. Criterion 1/2/5 via T-red's per-file table (27 files plus 3 new; none removed). 18 files still read source; each remaining source assertion carries a `// Source:` reason comment (verified by grep and by reading the keys, fontSize, prepaintTheme and translateProgress diffs). Criterion 3: mutation evidence (T-red 25 of 25, plus the two above). Criterion 4: `wailsHarness.ts` is a leaf (vitest, svelte, one type import), has no `any`/ts-ignore; the `mounted*` files deliberately not migrated (not a pure simplification), reason tabled. Criterion 6: suite green, time ratio ~1.0-1.3x. Criterion 7: see below.
- Test quality: PASS. Tests name behaviors, query by catalog strings and aria labels, assert rendered DOM / Wails-boundary calls / events; kept source assertions are CSS values, import-direction guards, retirement sweeps and cross-file contracts, each with a reason. No `it.skip`, `it.fails` or `.only` introduced. Merges (e.g. engineSelectProportion, restoredNotFailed) are proportionate. No redundant tests found worth merging or deleting.
- Type safety: PASS (tsc clean, no `any` in the harness).
- Error handling: PASS. Failure paths are pinned (rejected TranslateMulti, failure kinds, cancel failure paths, bad shortcut combos).
- Data integrity / migration / security / API contract: N/A (no schema, auth or endpoint change).
- Playwright: the project has no Playwright suite for this surface; N/A.
- Changelog (criterion 7): `CHANGELOG.md` gets a `<!-- changelog-skip: #139 #248 (Internal: ...) -->` line under `[Unreleased]` instead of a visible "Internal" line. Accepted: docs/releasing.md puts test plumbing in skip comments, and A finding 7 asked for it. PASS (deviation noted for O/S).
- Evidence appendix: F reported none; the tests rely on no unchanged-source fact beyond those already cited in the test comments and A's finding 7. None needed.

## Acceptance criteria status
1. Every in-scope test decided, assertion by assertion: PASS (T-red table; grep re-list of readers: 18 files remain, all with reasons).
2. No behavior coverage lost: PASS (table names replacement per removed assertion).
3. Converted assertions fail when behavior breaks: PASS (25/25 T-red plus 2 independent).
4. Shared setup, not copies: PASS (`wailsHarness.ts`).
5. No test merely deleted: PASS (no file removed).
6. Suite passes, frontend not over 2x: PASS (14.39 s vs master 13-16 s).
7. Changelog: PASS (as a skip comment).
A bug found: none; no new issue, no `it.fails`.

## Blocking issues
None.

## Advisory notes
- `TranslateWindow.svelte` has a stale `<!-- prettier-ignore -->` citing the removed #161 source test (production, out of scope; follow-up).
- Follow-up candidates already named by T-red: migrate the inline-fake files (`translateWindowPinDefault`, `translateWindowGear`, `translateTrigger`, `systemSpeedMounted`, `historyUseRestore`) and the 8 `mounted*` files to `wailsHarness.ts`.
- Gaps present on master and not widened: no test pins the backend cancel inside `abandonRequest()` or the History shortcut's `ShowHistory()` call.
- No UI surface: U is N/A, ready for S.
