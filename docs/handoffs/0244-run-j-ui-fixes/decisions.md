
## Phase 2 (Design) - D

- **Decided:** Wireframe is HTML at `wireframe.html`, mode (a). It shows target behaviour for the History row double-click (#240) and the per-engine status dot (#241), with no new screens, controls or strings.
- **Decided:** Delete gets no confirmation dialog. The brief asks for exactly one delete, not a confirm.
- **Assumed:** The #241 fix is only in `statusDot`: an entry with `error` and no `result` is failed before the request-level pending test. `paneState` already reads entry presence, and the screenshot window's spinner is request-wide by design.
- **Hedged:** The wireframe was not rendered or screenshotted, because the operator's standing instruction is to work headlessly. It is plain HTML with Unicode glyphs and no SVG geometry.
- **Evidence:** `frontend/src/components/HistoryList.svelte` (`onRowDblclick`, `deleteRow`, row buttons), `frontend/src/utils/resultPane.ts` (`statusDot`, `paneState`), `frontend/src/components/TranslateWindow.svelte` (`dotLabel`, dot strip), and `frontend/src/i18n/en-US.ts` (`translate.enginePending` and the other dot strings).

## Phase 3 (Architecture, up-front plan review) - A - 2026-12-06T17:07:05-0700
- **Decided:** PASS, with no block findings and 7 warnings (see handoff-A.md). Both fixes change existing objects in place: the row event handlers in `HistoryList.svelte` (#240) and `statusDot` in `utils/resultPane.ts` (#241). No new file, module or layer.
- **Decided:** The #241 dot rule should use the module's existing "reported" test, entry presence (`results[engine]`, as in `paneState` and `allReported`), not a new `.error`-only test, so the pane and the dot cannot disagree.
- **Decided:** The #241 fix touches only `resultPane.ts`. `TranslateWindow.svelte` (its `dotFailure` tooltip is already keyed on failed plus error) and `ScreenshotWindow.svelte` (its pending cards are per engine) need no edit, and both are run K's (#245) area.
- **Decided:** #240 extends the existing `onRowMousedown`/`onRowDblclick` seam with a plain-`let` component-level flag, plus one in-component button guard that stops propagation and then ignores `detail >= 2`. The tests go into the #131 block in `historyListScreen.test.ts`.
- **Assumed:** An engine can send a success payload with an empty `Result` and no `Error`. Read from `internal/translate/service.go:600` (`payload = *out.res`), not seen at runtime.
- **Hedged:** This run has no survey.md, so A reconstructed the Reuse map in handoff-A.md for Phase 7. Whether #241 gets its own changelog line is left to O (warning 7).
- **Evidence:** Read `HistoryList.svelte` in full, `resultPane.ts` in full, `TranslateWindow.svelte` 820-910, 960-1000, 1435-1510 and 2270-2393, `ScreenshotWindow.svelte` 155-195 and 580-645, `historyListScreen.test.ts` 1-60 and 420-547, the `resultPane.test.ts` statusDot blocks, `vitest.config.ts`, `CHANGELOG.md` and `docs/releasing.md` "Changelog coverage", `internal/translate/service.go` 565-603, and epic #243 (the wave-1 file areas). Searched for `statusDot`, `enginePending`, `dblclick` and `.detail`.

## Phase 4 (Test, RED) - T - 2026-12-06T17:17:02-0700
- **Decided:** RED is valid. 8 new tests fail on their feature assertions (6 render tests for #240 in the #131 block of `historyListScreen.test.ts`, 2 unit tests for #241 in `resultPane.test.ts`). 3 guards pass now (G1 a sticky button flag, G2 cancelled first, G3 the #81 idle rule). Full `bash scripts/test-unit.sh`: 8 failed, 980 passed; Go and the Swift bridge pass.
- **Decided:** The #240 tests use a two-target `shiftedDoubleClick` (first press, flush, re-query the element under the pointer, second press with `detail: 2`, then `dblclick`), as the brief requires. The Delete test also asserts that no row is selected, which pins A's warning 5 (stopPropagation before the detail guard).
- **Decided:** The #241 dot rule is pinned as "the dot agrees with paneState while loading" (entry presence, A's warning 2), and covers an empty success payload as well as error payloads.
- **Decided:** No mounted TranslateWindow tooltip test. The only harness is `mountedStop.test.ts`, which is outside this run's file area (run K #245). The tooltip is already keyed on `st === 'failed'`, and U checks it live.
- **Assumed:** `HTMLElement.click()` in jsdom dispatches `detail: 0`, so the existing `.click()` tests guard keyboard and programmatic activation (not checked separately).
- **Hedged:** svelte-check crashes in this environment (TypeScript 7 needs `--tsgo`), so the test files were not type-checked beyond vitest's compile. G3 warns F that A's literal fix placement would turn the #81 idle dot into failed.
- **Evidence:** handoff-T-red.md "RED confirmation"; `frontend/src/utils/resultPane.ts:260-271,337-350`; `frontend/src/components/HistoryList.svelte:145-162,205-219,463-526`.

## Phase 5 (Implement) - F - 2026-12-06T17:29:07-0700
- **Decided:** #241: `statusDot` returns `pending` only when `loading && !results[engine]`, which is `paneState`'s own entry-presence test. The rule is not placed before the `requested` check, so the #81 idle rule (guard G3) holds. Only `resultPane.ts` changes. The sweep found no other site that needs an edit (listed in handoff-F.md).
- **Decided:** #240: a component-level plain `let pressBeganOnButton` is set on every first press and cleared on every row dblclick. One `rowButton(action)` helper (stopPropagation, then ignore `detail >= 2`, then act) replaces the four inline button closures.
- **Decided:** `[Unreleased]` gets `### Bug Fixes` lines for #240 and #241, plus the 0.7.0 activity-log correction. A had left the #241 line to O; it is included because users see the change.
- **Assumed:** A browser dispatches the second click of a double-click with `detail >= 2` even when the layout shifted between presses. Taken from the walkthrough's description, not re-observed here; U checks it live.
- **Hedged:** One edge case is left open. A double-click's first press lands outside every row and its second press lands in a row. A stale flag could then skip one Use, but it never causes a wrong delete. svelte-check cannot run in this toolchain.
- **Evidence:** `bash scripts/test-unit.sh` exit 0, 988/988 frontend tests (RED was 8 failed); `docs/handoffs/0244-run-j-ui-fixes/evidence.md`.

## Phase 7 (Test, GREEN) - T - 2026-12-06
- **Decided:** GREEN is valid and there is no blocking Tier 2 issue. `bash scripts/test-unit.sh` exits 0; frontend 89 files / 988 tests, matching F. Verdict PASS.
- **Decided:** Reverting the two production files to pre-F makes exactly the 8 RED tests fail again, so the tests pin behavior. I restored F's files; the worktree diff is clean.
- **Assumed:** The browser sends the second click with `detail >= 2` after a layout shift (F's assumption too); the headless jsdom tests send it by construction. U confirms it live.
- **Hedged:** `svelte-check` still cannot run (TypeScript 7 needs `--tsgo`), so type safety rests on vitest's compile and reading the diff.
- **Evidence:** handoff-T-green.md; the five evidence.md excerpts re-read against source lines.

## a-dup (Phase 7, anti-duplication gate), 2026-12-06
- Verdict PASS. #240 extends `onRowMousedown`/`onRowDblclick` in `HistoryList.svelte` with a plain `let` flag and one in-component `rowButton` helper; #241 changes `statusDot` in place using entry presence (same test as `paneState`/`allReported`). No new files, no parallel path, no edits to `TranslateWindow.svelte` or `ScreenshotWindow.svelte`.

## Phase 8 (UI walkthrough) - U - 2026-12-06
- **Decided:** PASS. The real browser sequence (press with `detail` 1, layout shifts, second press with `detail` 2 on whatever is under the pointer, `dblclick`) was driven through Wails server mode in headless Chromium, in the History window and Settings > History (SPA tab click and hard load), at 180 ms, 60 ms and 0 ms gaps. Delete removed exactly one row, Show more and every other button never used the row, and the per-engine dot shows its own state.
- **Decided:** Not a finding: after a Show more double-click the row ends up selected, because the second press lands on the row text and a click on the row text selects it (a plain click on the row, as before). Not a finding either: pressing Enter on a focused button while a row is selected uses the selected row, because the list's own window `keydown` handler for Enter claims the key. That handler is untouched by this diff (the diff has no change to `onKeydown`). With no row selected, Enter and Space activate each button once (`detail` 0).
- **Assumed:** The Playwright mouse `clickCount` maps to the browser's `MouseEvent.detail` and gives the same second-press `detail` a human double-click gives. The fixed build deleted one row in every gap, which is consistent with the second press arriving with `detail >= 2` over B's Delete and being ignored; I did not run the pre-fix build, so I did not re-observe the 2-row delete.
- **Hedged:** Not walked: the System (Apple) engine's real result (no answer in a server build), the native clipboard behind Copy (the copy control's double-click was verified only for "never uses the row"), hand-test items in `docs/ui-walkthrough.md`. The Google engine really failed (rate-limit headline) in the walkthrough host, so the #241 failed-while-pending check ran on a real failure as well as on a stubbed result.
- **Evidence:** `docs/handoffs/0244-run-j-ui-fixes/handoff-U.md`; 70 passing checks across three scripts; 6 checks of the first script failed on a script artifact (a selected row claims Enter) and were replaced by the keyboard checks of the second script (see handoff).
