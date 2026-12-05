# [Run J: UI fixes (#240, #241)](https://github.com/Performant-Labs/kai/issues/244)

Run J of epic #243 (wave 1). One pipeline run, one PR. It goes first among the UI runs because #240 loses data.

**Area:** `frontend/src/components/HistoryList.svelte`, `frontend/src/utils/resultPane.ts`, their tests, and `CHANGELOG.md` `[Unreleased]`.

**Needs from the owner:** none.

**uiSurface:** true. The UI walkthrough serves the real pages through Wails server mode, following `docs/ui-walkthrough.md` (added by run M, #249). Use throwaway History rows in the temp `HOME`. No engine can succeed there, so mark any injected result "stubbed result".

## #240: History row double-click

Found by the v0.7.0 UI walkthrough. It happens in both the History window and Settings > History, at human double-click speed (180 ms between presses) as well as instantly.

1. **Double-clicking Delete deletes two rows, with no confirmation.**
   - The first press deletes row C and the list shifts up.
   - The second press lands on row B's Delete.
   - Rows went from `long, E, D, C, B, A` to `long, E, D, A`.
2. **Double-clicking Show more uses the row.**
   - The first press expands the text and pushes the button down.
   - The second press lands on the row text, so the row's `dblclick` fires `use()`.

Cause, in `HistoryList.svelte`:
- `onRowDblclick` (about line 208) checks only whether the **second** press's target is a button (`e.target.closest('button')`). Nothing records where the double-click began.
- `deleteRow` (about line 145) and the Show more toggle (about line 520, `toggleExpand`) change the layout at once, between the two presses.
- The comment above `onRowDblclick` says a double-click on a button is "two clicks of that button". For Delete, that becomes two deletes of two different rows.
- The row buttons are Use, Copy, Delete (about 463-494) and Show more (about 517-525).

Done when:
- **A double-click that begins on any row button never uses the row,** wherever the second press lands. That covers Use, Copy, Delete and Show more.
- **A double-click on Delete deletes exactly one row.** The second press of a double-click (`MouseEvent.detail >= 2`) must not act as a fresh click on another row's Delete.
  - One way: the row buttons ignore a click whose `detail >= 2`, and the row remembers that the double-click began on a button.
  - Choose the smallest change that makes both rules hold. Keep a single click on every button working exactly as now, including Enter and keyboard activation, where `detail` is 0.
- **Tests:**
  - Render tests on the harness from #217 (`frontend/vitest.config.ts`) cover both rules.
  - They simulate the real sequence: mousedown and click on the button with `detail: 1`, let the layout change, then the second press with `detail: 2` on whatever element is now under the pointer, then `dblclick`.
  - A test that only fires `dblclick` on the button does not prove it.
  - Keep the existing tests: a double-click on the row text or time uses the row, a single click only selects, and Copy's double-click never uses the row.
- **Changelog.** `CHANGELOG.md` `[Unreleased]` gets a Bug Fixes line for #240. It also gets a line that corrects the 0.7.0 activity-log entry:
  - The 0.7.0 entry says the log "records each translation request". In fact an automatic translation (translate as you type) logs its request, result and in-flight history lines at Debug, and at the default Info level only its settled commit or drop (`internal/translate/activity_log.go` around 28-30 and 80-86).
  - Leave the released `[0.7.0]` section as it is, and add the correction under `[Unreleased]`.

## #241: a failed engine's dot says Translating…

Seen during the v0.7.0 walkthrough. It is not a 0.7.0 regression.

While a request is still open, an engine that has already failed keeps the dot tooltip "Google · Translating…", even though its pane shows the failure. The cause is `statusDot` in `frontend/src/utils/resultPane.ts` (about 261-271):
- it checks `cancelled`, then `done` (`results[engine]?.result`), then `if (loading) return 'pending'`;
- `loading` is the request's state, so an engine whose result carries `error` (and no `result`) reads as pending until every engine has finished.

Done when:
- Each engine's dot, and its tooltip, shows that engine's own state as soon as that engine reports, even while other engines still run.
  - An entry with `error` set is `failed`.
  - The existing order otherwise stays: `cancelled` first, then `done`, `pending`, `failed`, `idle`.
- `resultPane.test.ts` covers it with two engines: one failed and one still pending.
- Check every caller of `statusDot` and `statusDots`, and any other place that derives "Translating…" from the request-level `loading`, for the same mistake. Fix the whole class, not just the dot.

## Files

**In:**
- `frontend/src/components/HistoryList.svelte` and the History tests under `frontend/src/components/` (`historyList*.test.ts`, `historyUseRestore.test.ts`, or a new render test);
- `frontend/src/utils/resultPane.ts` and `resultPane.test.ts`, plus any caller fixed under the #241 sweep;
- `CHANGELOG.md` `[Unreleased]`;
- this run's handoff directory.

**Out:**
- `frontend/package.json` and any lockfile. A change there stops the runner with `deps-install-failed`: the Aftersight runner installs with npm only, and Kai uses pnpm.
- Go code.
- `TranslateWindow.svelte` beyond what the #241 sweep strictly needs (run K changes its grammar Stop next).

## PR keywords

`Closes #240`, `Closes #241`, `Closes #244`, `Refs #243`.

## Stories
- [ ] #240 History: double-clicking Delete deletes two rows; double-clicking Show more uses the row
- [ ] #241 Translate window: a failed engine's dot tooltip says Translating… while other engines are still running

Each story's own issue is the authority; its criteria are copied above.

## Source material read
- The v0.7.0 UI walkthrough report: the History double-click failures and the dot tooltip, seen with the real Go backend in server mode.
