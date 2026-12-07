# Handoff-F: Phase 5 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Issue:** #244 (stories #240, #241; epic #243)

## What was done
- `frontend/src/components/HistoryList.svelte` (#240):
  - New plain `let pressBeganOnButton`: one component-level flag, not one per row, because Delete removes the row the double-click began on.
  - `onRowMousedown` sets the flag on each first press (`detail < 2`), recording whether the press began inside a row button. On a second press it still prevents text selection, as before.
  - `onRowDblclick` reads the flag and clears it. It returns without `use()` if the double-click began on a button, or if the dblclick target is a button (the old check, kept).
  - New in-component helper `rowButton(action)`: calls `stopPropagation()` first, then ignores a click with `detail >= 2`, then runs the action. The Use, Copy, Delete and Show more buttons all use it in place of their four inline closures. A single click (`detail` 1) and keyboard or programmatic activation (`detail` 0) run as before.
  - Small helper `onButton(e)` replaces the two repeated `closest('button')` checks. The comment above `onRowDblclick` is rewritten to state the new rule.
- `frontend/src/utils/resultPane.ts` (#241): `statusDot` returns `pending` only when `loading && !results[engine]` (the engine has not reported). An engine with an entry and no non-empty result falls through to `requested ? 'failed' : 'idle'`. The module header state table and the `statusDot` doc are rewritten to match.
- `CHANGELOG.md` `[Unreleased]`: a new `### Bug Fixes` section with three lines: #240, #241, and the correction to the 0.7.0 activity-log entry. The released `[0.7.0]` section is unchanged.

## Design decisions
- **Where the `statusDot` rule goes (T's G3 note, versus A's warning 2 wording).** A suggested returning `failed` when `results[engine]` is present, placed before `if (loading)`. Placed ahead of the `requested` check, that would turn a stale entry in an idle window into `failed` and break the #81 rule. I used `paneState`'s own form, `if (loading && !results[engine]) return 'pending'`. It uses the same "reported" test (entry presence), and the idle and failed outcomes stay under `requested`. The order stays cancelled, done, pending, failed, idle.
- **Entry presence, not `.error`.** An empty success payload (`result: ''`, no error) also reads `failed`, the same as the pane (A's warning 2, T's test 8). An entry that carries `error` is covered as well.
- **Flag reset.** The flag is cleared on every row `dblclick` and set again on every first press, so it cannot carry over to the next double-click (guard G1). I considered also clearing it on a document-level mousedown. I rejected that: it adds a global listener for one edge case. In that case a double-click's first press lands outside every row (for example, below the list after its last row was deleted), and its second press lands in a row. Any real double-click on a row starts with a first press in a row, and that press resets the flag.
- **Ignored second press still stops propagation.** Otherwise the second press on B's Delete would bubble to the `li` `onclick` and select row B (A's warning 5; the test asserts no row is selected).
- **No confirmation dialog for Delete.** The brief asks for exactly one delete, not a confirmation (D's decision, wireframe A1).
- **Changelog line for #241.** A left this to O (warning 7). I added the line because users can see the change and `[Unreleased]` is meant to list every such change. It uses the existing `### Bug Fixes` heading only, with no new heading, so the other wave-1 runs can rebase mechanically.

## Reuse / extend-vs-new
Both fixes change existing objects in place, as in A's reconstructed Reuse map:
- #240 extends the existing `onRowMousedown` and `onRowDblclick` seam in `HistoryList.svelte`, with a plain `let` like `loadToken`. It adds no util module, Svelte action or component.
- #241 changes `statusDot` in `utils/resultPane.ts` and reuses the module's single "reported" test (entry presence, as in `paneState` and `allReported`).

No new files.

## Architecture notes for A
None structural:
- No new module, dependency, public signature or dependency direction. `statusDot`'s signature is unchanged; only its decision for a reported entry with no result while loading changes.
- `rowButton` and `onButton` are private to the component.

**#241 sweep (fix the whole class).** Each place that derives "Translating" or a per-engine state from the request-level flag:
- `statusDots` → `statusDot`. One caller, `TranslateWindow.svelte:844`. Fixed through `statusDot`.
- Dot tooltip `dotLabel` / `dotFailure` (`TranslateWindow.svelte:893-906`, `2376-2379`). Already keyed on `st === 'failed'` plus `.error`, so it now shows the failure headline as soon as the dot is failed. No edit needed.
- `paneState` (`resultPane.ts:352`). Already per engine (entry presence). Correct.
- Translate button's "Translating" or loading label (`TranslateWindow.svelte:2296`) and the request Stop (`2278`). Request-level by design: they describe the request, not an engine. Correct.
- `ScreenshotWindow.svelte:636`, the "Translating" spinner. It shows only after OCR and before any engine has reported, and its pending cards are already per engine (`pendingEngines`). Not the same defect.

No edits were made to `TranslateWindow.svelte` or `ScreenshotWindow.svelte`; both are run K's (#245) area.

## Deviations from spec / wireframe
None. The wireframe's rule table (A3) and dot states (B1, B2) match. One wording point: the wireframe says "an entry with `error` and no `result` is failed". The implementation also treats an entry with an empty result and no error as failed, as A asked, which is a superset.

## Tier 1 self-check (incl. tests now GREEN)
Authoritative suite (`bash scripts/test-unit.sh`, under build-env and the process guard). It covers the Swift bridge build, Go `./internal/... ./pkg/...`, the frontend vitest suite and the release-script tests:

    exit=0
     Test Files  89 passed (89)
          Tests  988 passed (988)
    PASS
    PASS
    PASS
    PASSED

(RED was 8 failed, 980 passed; all 8 RED tests are now green, and guards G1-G3 stay green.)

Focused run, `pnpm exec vitest run src/components/historyListScreen.test.ts src/utils/resultPane.test.ts`:

     Test Files  2 passed (2)
          Tests  91 passed (91)

Other checks:
- `prettier --check src/components/HistoryList.svelte src/utils/resultPane.ts`: "All matched files use Prettier code style!"
- vite-plugin-svelte prints one a11y warning: "`<li>` with a click event must be accompanied by a keyboard event handler". It comes from the row `li`'s `onclick={() => selectRow(...)}`, which this change did not touch (it is at line 439 of the file at `HEAD`).
- The project has no eslint (`eslint` not found).
- `svelte-check` crashes in this toolchain (TypeScript 7 needs `--tsgo`), as T recorded; fixing it would need a `package.json` change, which is out of scope.
- No server was started: the change is two frontend files and the changelog. The live walkthrough is U's.

## Evidence appendix
`docs/handoffs/0244-run-j-ui-fixes/evidence.md` has five facts from unchanged code:
- `paneState`'s entry-presence test;
- the `dotFailure` tooltip keying;
- `results = {}` at the start of a request;
- `deleteRow`'s immediate removal of the row;
- the activity-log levels behind the changelog correction.

## Tests that look wrong (for T)
None.

## Known issues
None against the acceptance criteria. One edge case remains, not covered by a test. The double-click's first press lands outside every row, and its second press lands on a row. The flag is cleared on every row `dblclick` and reset on every in-row first press, so it can only be stale in that case. The worst outcome is one skipped Use, never a wrong delete.

## Files changed
- `frontend/src/components/HistoryList.svelte`
- `frontend/src/utils/resultPane.ts`
- `CHANGELOG.md`
