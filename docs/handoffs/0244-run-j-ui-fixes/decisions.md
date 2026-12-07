
## Phase 2 (Design) - D

- **Decided:** Wireframe is HTML at `wireframe.html`, mode (a). It shows target behaviour for the History row double-click (#240) and the per-engine status dot (#241), with no new screens, controls or strings.
- **Decided:** Delete gets no confirmation dialog. The brief asks for exactly one delete, not a confirm.
- **Assumed:** The #241 fix is only in `statusDot`: an entry with `error` and no `result` is failed before the request-level pending test. `paneState` already reads entry presence, and the screenshot window's spinner is request-wide by design.
- **Hedged:** The wireframe was not rendered or screenshotted, because the operator's standing instruction is to work headlessly. It is plain HTML with Unicode glyphs and no SVG geometry.
- **Evidence:** `frontend/src/components/HistoryList.svelte` (`onRowDblclick`, `deleteRow`, row buttons), `frontend/src/utils/resultPane.ts` (`statusDot`, `paneState`), `frontend/src/components/TranslateWindow.svelte` (`dotLabel`, dot strip), and `frontend/src/i18n/en-US.ts` (`translate.enginePending` and the other dot strings).
