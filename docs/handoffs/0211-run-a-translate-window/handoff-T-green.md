# Handoff-T-green: Phase 7 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head b44011d plus this phase's test-only changes)
**Issue:** #211
**Handoff-F reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-F.md
**Handoff-T-red:** docs/handoffs/0211-run-a-translate-window/handoff-T-red.md

## Test repairs made in this phase (tests only, no production code)
F flagged three older source-contract pins that forbid what the brief requires. All three were mine to repair (the brief listed siblings; these were missed):
1. `frontend/src/components/sourceUndo.test.ts`, "swap goes through setSource before translating": the regex now allows the pair as a third argument, `setSource(activeDisplay, 'program'(, ...)?)` (#170 section 11). It still demands `setSource` with `'program'` before `doTranslate()`.
2. `frontend/src/components/realTextPanes.test.ts`, source textarea pin: was "no onfocus". Now pins the one sanctioned `onfocus={onFieldFocus}` and that `onFieldFocus` only selects (`.select()`) and never swaps the view or writes `input`/`results`, which is what #144's rule guards. The other attribute pins are unchanged.
3. `frontend/src/components/realTextPanes.test.ts`, result branch pin: the back-translation block now carries exactly two onclicks, `copy(backShown.text)` and `useBackAsSource` (#133). Outside the block there is still no onclick, and the result textarea still has none.
4. Cosmetic: `prettier --write` on six test files I authored in Phase 4 (`utils/backTranslation`, `resultPane`, `selectAllShortcut`, `selectOnFocus`, `sourceHistory`, `stopShortcut` test files), which failed `--check`. No assertion changed.

## GREEN confirmation
- Before the repair: `pnpm --dir frontend test` gave 3 failed | 959 passed (the same three F reported). Reproduced.
- After the repair, `bash scripts/test-unit.sh` under the process guard: exit 0. Swift bridge built; Go: 27 `ok` lines for `./internal/... ./pkg/...` and 4 with no test files, no FAIL; frontend **Test Files 88 passed (88), Tests 962 passed (962)**; both release-script suites passed (all `ok`).
- After the prettier pass: `vitest run` again 88/88 files, 962/962 tests.
- **Mutation spot-checks** (production edited, test run, then `git checkout` restored the file; production tree is clean against b44011d):
  - `isStopShortcut` made to never match Escape: `mountedStop.test.ts` + `stopShortcut.test.ts` gave 2 failed.
  - Swap's `setSource` stripped of the pair argument: `mountedTextAreas` "Undo after a swap" failed, and the repaired `sourceUndo` pin still passes only because `setSource(..., 'program')` is present, so the mounted test is what pins the pair. Both layers behave as designed.

## Tier 1 results
| Check | Result |
|---|---|
| `bash scripts/test-unit.sh` (guarded) | exit 0, PASS |
| `pnpm --dir frontend tsc` (`tsc --noEmit`, tests included) | exit 0, PASS |
| `pnpm --dir frontend build` (vite production) | exit 0, PASS |
| `prettier --check` on changed production files | PASS (only `i18n/en-US.ts` warns, on a line master already has) |
| `pnpm check` (svelte-check) | cannot run: svelte-check 4.7.6 refuses TypeScript 7 without `--tsgo`. Pre-existing toolchain issue, same as F reported. `tsc` and the build stand in. |
| Server start / API smoke | N/A: frontend-only change, no Go, Swift, main.go or script/CI file touched (verified from `git diff 048f990 b44011d --name-only`) |
| F's reported commands re-run | Results match F, except F's 3 failures, now repaired. |

## Tier 2 results
- **Coverage per criterion:** every acceptance criterion has a test I authored (see below). PASS.
- **Test quality:** each test names one behavior and fails for the feature assertion (RED was valid, mutation checks fail as expected). Tier is the cheapest sufficient: pure rules at unit, wiring at the mounted tier, source contracts only for the ADR citation, key-chain placement, catalogs and the listed pins. No redundant test found that warrants deletion. PASS.
- **Type safety:** `tsc --noEmit` clean. No `any` casts, `@ts-ignore` or `@ts-expect-error` in the added lines of `frontend/src`. PASS.
- **Error paths:** a late payload after Stop, a Stop before `TranslateMulti` returns, Esc during IME composition and when idle, a stopped engine with nothing to restore, and a cancelled payload never read as failed are all tested. PASS.
- **Data integrity:** the record and `restoreEngine` are immutable and tested for non-mutation; an engine that reported before the Stop keeps its result. PASS.
- **API contract:** `CancelTranslate(id, '')` and `CancelTranslate(id, 'apple')` asserted; the optional record parameters keep every existing caller (`ScreenshotWindow.svelte`, `translateProgress.test.ts:50-74`) valid. PASS.
- **Security / migrations:** no input surface or schema touched. N/A.
- **Playwright:** the project has no Playwright suite in `scripts/test-unit.sh`; not run. U covers live behavior.
- **Evidence appendix:** `evidence.md` has F's 6 entries. My tests rely on no further unchanged-source fact (the repaired pins read the diffed component itself). Nothing appended.

## Acceptance criteria status
- #129 Stop control, Esc, wait ends at once, request-id cancel, no History row for a stopped automatic request: PASS (`mountedStop.test.ts`, 16 tests; unit `resultPane`/`resultPaneSettle`). Screenshot and OCR cancel is out of scope per the brief.
- #132 Cmd+A in both fields, value/Undo/auto-translate untouched: PASS (`mountedTextAreas` Cmd+A, `selectAllShortcut.test.ts`). Hand check in the installed app is pending (see below).
- #133 use-as-source button: PASS (`mountedBackTranslationCopy.test.ts`, `backMoveText` unit tests, absent-cases).
- #170 select all on focus, counts, cancel keeps previous result with a toast, undo after swap restores languages: PASS (`selectOnFocus`, `mountedTextAreas`, `tokenize countText`, `restoreEngine`, `sourceHistory` pair tests).
- #168 (a) count logic for CJK, emoji, combining marks: PASS (`tokenize.test.ts`). (b) toolbar wiring: U's walkthrough.
- #163 ADR-0001 cited, no new time limit: PASS (`translateWindowContract`, `noTimeLimit`).

## Blocking issues
None.

## Advisory notes
- **Flag for U (UI surface, walk live):** (1) Cmd+A highlight visible in both fields (#132, the PR keeps `Refs #132` until the hand check is done); (2) the window-return guard `onWindowFocusOut` depends on WebKit's `document.hasFocus()` during focusout and has no automated test (jsdom cannot show it): caret mid-text, switch apps and back, caret must remain; (3) toolbar wiring (#168 b): the count line in the source footer and the result header, the narrow-pane `truncate` of the result count; (4) the Stop button and Esc on a live translation.
- The `swapLangs.test.ts` prettier warning and the `en-US.ts` line 487 warning are not from this run and were left alone.
