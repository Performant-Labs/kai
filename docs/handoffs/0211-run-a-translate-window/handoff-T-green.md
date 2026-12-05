# Handoff-T-green: Phase 7 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head b44011d plus this phase's test-only changes)
**Issue:** #211
**Handoff-F reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-F.md
**Handoff-T-red:** docs/handoffs/0211-run-a-translate-window/handoff-T-red.md

## Round 2: test-only rework after S (#678), this round's changes
S found no production defect and named five test repairs. All done; no `src/` file touched (`git diff --name-only` is three test files).
1. `mountedStop.test.ts`: the old "keeps what an engine reported ... request-wide state stays the new one" test had vacuous `requested`/`requestedTo` assertions. I split it: "keeps what an engine reported before the Stop" (per-engine only) and a new "the request-wide state stays the new one when an engine reported" in a fresh window with no `seed()` (fill, land google only, Stop; asserts `requested` true, `requestedTo` 'en', Google Done, System Cancelled).
2. `mountedStop.test.ts`: new "history Use while a request runs abandons it" (`CancelTranslate(id, '')` called, Stop button gone, restored entry shown, a late `apple` payload does not overwrite it).
3. `mountedTextAreas.test.ts`: new "shows the count of the restored source text as soon as the window opens" (session in localStorage before `start()`, asserts `11 characters · 2 words`).
4. `mountedStop.test.ts`: new "a cancelled payload for an engine the window did not stop is recorded" (lands `cancelled: true` for apple; result stays `A0`, dot Cancelled, no failure text).
5. `sourceUndo.test.ts`: the dead `/cancelRequest/` forbidden pattern in the `applyUndo`/`applyRedo` pin is now `/stopRequest|abandonRequest/`.
6. Cosmetic: `prettier --write` on `mountedStop.test.ts` and `mountedTextAreas.test.ts` (both failed `--check` before this round's edits too). No assertion changed.

Verification, under the process guard:
- `bash scripts/test-unit.sh`: exit 0, `PASS`. Frontend: Test Files 88 passed, **Tests 966 passed** (962 + 4 net new). `tsc --noEmit`: exit 0. Prettier clean on the three files.
- **Mutation checks on a copy of `frontend/` in a `mktemp -d` (worktree untouched), each run of `mountedStop` + `mountedTextAreas` failed exactly one test:**

| Mutant | Edit in the copy of `TranslateWindow.svelte` | Result |
|---|---|---|
| M1 | `wide: reported ? currentWide() : snapOf(snap)` to `wide: snapOf(snap)` | 1 failed: "the request-wide state stays the new one when an engine reported" |
| M23 | drop `|| payload.cancelled` in `offResult` | 1 failed: "a cancelled payload for an engine the window did not stop is recorded" |
| M27 | `sourceCounts` starts from `countText("")` | 1 failed: "shows the count of the restored source text" |
| M29 | history Use without `abandonRequest()` | 1 failed: "history Use while a request runs abandons it" |

  Unmutated copy: the three touched files 64/64 pass. (My first M27 edit matched nothing, a wrong search string; it was reported as not applied and redone correctly.)
- Finding 5 pin: not mutation-run (a regex over source); it can now match a later `abandonRequest()` call in `applyUndo`.

The sections below are from round 1 and still hold; the full-suite count there (962) is superseded by 966.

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
