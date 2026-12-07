# Handoff-A: Phase 3 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)  (up-front plan review)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Brief reviewed:** docs/handoffs/0244-run-j-ui-fixes/brief.md   **Reuse map:** none (no survey.md for this run; A reconstructs it below)   **Wireframe:** docs/handoffs/0244-run-j-ui-fixes/wireframe.html
**Verdict:** PASS

## Summary
PASS. Both fixes change existing objects in place: #240 changes the row event handlers in `HistoryList.svelte`, the one list component that both the History window and Settings > History mount. #241 changes `statusDot` in `utils/resultPane.ts`, the one pure dot-state function, which has one caller. The plan adds no new object, layer or module, so nothing can duplicate. The warnings below say which existing predicate, seam and test harness to reuse, so the code does not drift from its neighbours or reach into run K's files.

## Reuse map (reconstructed, the baseline for the Phase 7 anti-duplication gate)
| Need | Existing object to extend | Where |
|---|---|---|
| Record where a double-click began; skip the row's Use | `onRowMousedown` (already runs on every press in a row and already reads `detail`) and `onRowDblclick` | `frontend/src/components/HistoryList.svelte:205-219` |
| Ignore the second press on a row button | The four inline button `onclick` closures (Use, Copy, Delete, Show more) | `HistoryList.svelte:463-494`, `517-526` |
| Non-rendering bookkeeping state | Plain `let`, like `loadToken` and `searchTimer` (not `$state`) | `HistoryList.svelte:67`, `131` |
| "This engine has reported" | Entry presence `results[engine]`, used by `paneState`'s loading exit and by `allReported` | `frontend/src/utils/resultPane.ts:347`, `368` |
| Dot state | `statusDot` / `statusDots` (one caller) | `resultPane.ts:260-290`; caller `TranslateWindow.svelte:844` |
| Failure headline in the dot tooltip | Already wired: `dotFailure` is built when `st === 'failed' && results[e.value]?.error` | `TranslateWindow.svelte:2376-2379` |
| #240 render tests | The #131 block "HistoryList, double-click to use (issue #131)", with its Wails mocks, `mountScreen`, `resetStore` and `doubleClick` | `frontend/src/components/historyListScreen.test.ts:434-547` |
| #241 tests | `describe('statusDot / statusDots ...')` and the #81 and #211 dot blocks | `frontend/src/utils/resultPane.test.ts:107-151`, `357-468` |

New files expected: none. Every change goes into an existing file.

## Findings

| # | Severity | Plan element | Drift dimension | Finding | Suggested fix |
|---|---|---|---|---|---|
| 1 | warn | Plan inputs | pattern consistency (process) | There is no `survey.md` or Reuse map for this run. The brief names the objects to change directly. Both fixes are in-place changes with no new object, so the extend-vs-new decision is "modify in place". | Phase 7 checks the diff against the reconstructed map above. |
| 2 | warn | #241 "an entry with `error` set is `failed`" | pattern consistency | `resultPane.ts` already defines "an engine has reported" once, as entry presence (`results[engine]`). `paneState` (347) and `allReported` (368) both use it, and the module header (line 20) says paneState "applies the same rules". A dot test on `.error` alone would add a third, narrower definition. A payload that succeeds with an empty `Result` and no `Error` is possible: `internal/translate/service.go:600` sends `payload = *out.res` unchanged. For that payload the pane would say failed and the dot would still say Translating…, which is the mismatch #241 is about. Both versions are safe against stale entries. `results = {}` at request start (`TranslateWindow.svelte:1458`), and a stopped engine's restored entry hits the cancel check first. | In `statusDot`, after the `done` test and before `if (loading)`: when `results[engine]` is present (with no non-empty result, which `done` already ruled out), return `'failed'`. This meets the brief's rule (an error entry is failed) and uses the module's one "reported" test. Rewrite the state-table prose to match: module header lines 9-20 and the `statusDot` doc at 250-254 (`pending` becomes "loading and this engine has not reported"). |
| 3 | warn | #241 sweep ("fix the whole class") | dependency direction / coexistence | The sweep turns up one caller of `statusDot`/`statusDots`: `TranslateWindow.svelte:844`. The tooltip headline needs no template change, because `dotFailure` is already keyed on `st === 'failed'` plus `.error`. The other reads of request-level `awaiting` are request state on purpose: the Translate button's "Translating" label (2296) and the request Stop (2278). `ScreenshotWindow.svelte`'s spinner (641) shows only before any engine has started, and its pending cards are already per engine (`pendingEngines` filters by `result.translations`, lines 159-161). Both window files are in run K's (#245) area. | Make the #241 fix in `resultPane.ts` only. Do not edit `TranslateWindow.svelte` or `ScreenshotWindow.svelte`; an edit there would be a drive-by into run K's files. In handoff-F, write down the sweep's conclusion for each site above. |
| 4 | warn | #240 "the row remembers that the double-click began on a button" | layering / abstraction level | `utils/historyList.ts` holds only pure, DOM-free logic (component header, lines 27-32). The code has no Svelte actions (`use:`) anywhere under `frontend/src`. The current double-click rules (`onRowMousedown`, `onRowDblclick`) are in-component event handlers. Use a single component-level flag, not one per row, because in the Delete case the row where the double-click began is removed between the presses. | Extend the existing seam. `onRowMousedown` records, on a first press (`detail < 2`), whether it began inside a row button, and `onRowDblclick` reads that. Keep the flag a plain `let`, like `loadToken`. Do not add a util module, an action or a new component for this. |
| 5 | warn | #240 "row buttons ignore a click whose `detail >= 2`" | pattern consistency | The rule that row-button clicks never reach the row is pinned by "the row buttons' clicks do not bubble into the row" (`historyListScreen.test.ts:493`). If an ignored second click returns before `stopPropagation()`, it bubbles to the `li` `onclick`: P2 on B's Delete would then select row B. The guard is needed on four buttons, and `closest('button')` is already repeated twice (lines 209, 217). The comment above `onRowDblclick` (205-207), "two clicks of that button", describes the bug being fixed. | Write one in-component helper that calls `stopPropagation()` first, then returns when `e.detail >= 2`, then runs the action. All four buttons use it; do not paste four inline copies. Keyboard activation (`detail` 0) passes the guard. Rewrite the `onRowDblclick` comment to state the new rule. |
| 6 | warn | #240 render tests | pattern consistency / duplication | The #131 tests already have the mocked Wails boundary and the helpers in `historyListScreen.test.ts`. Its `doubleClick(el)` sends both presses to the same element, and the brief says that does not prove the fix. | Add the #240 tests to that file and describe block. Add a two-target variant of `doubleClick`: press, flush, re-query the element now under the pointer, second press with `detail: 2`, then `dblclick`. Do not start a new file that rebuilds the mocks. Write render tests, not source-regex tests (`frontend/vitest.config.ts` header; run N #248 is converting the source-regex tests). |
| 7 | warn | `CHANGELOG.md` `[Unreleased]` | naming / coexistence | `[Unreleased]` currently holds only a changelog-skip comment. The released sections use `### Added`, `### Changed`, `### Bug Fixes` and `### Known Issues`. All four wave-1 runs (#243) append to this section. The brief asks for a Bug Fixes line for #240 and the 0.7.0 correction, but none for #241, which users will see. | Use the existing headings (`### Bug Fixes`; the activity-log correction fits under Bug Fixes or Changed) and add no new heading, so the other runs' rebases stay mechanical. O decides whether #241 gets its own Bug Fixes line. The `docs/releasing.md` "Changelog coverage" rule is met by #240 alone, but the section is meant to list every change users see. |

No block findings. The plan is consistent with existing patterns. The warnings above refine how the plan is carried out; none of them is a departure the brief must fix.

## Notes for O
None required (PASS). For T and F, read findings 2, 4, 5 and 6 before writing RED tests and code. Finding 7 has one optional decision for O: whether #241 gets its own changelog line.

## Patterns referenced
- `frontend/src/components/HistoryList.svelte` (the row event handlers, `deleteRow`, `toggleExpand`, plain-`let` bookkeeping)
- `frontend/src/utils/resultPane.ts` (`statusDot`, `paneState`, `allReported`, the module's state-table header)
- `frontend/src/components/TranslateWindow.svelte` (lines 840-910, the dot strip at 2365-2393, request start at 1445-1465)
- `frontend/src/components/historyListScreen.test.ts` (the #131 double-click harness)
- `internal/translate/service.go:571-603` (what a result payload can carry); `CHANGELOG.md` and `docs/releasing.md` "Changelog coverage"
