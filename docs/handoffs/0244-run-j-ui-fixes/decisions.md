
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
