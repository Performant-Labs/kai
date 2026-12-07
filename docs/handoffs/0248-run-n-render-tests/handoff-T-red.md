# Handoff-T-red: Run N - render tests (#139)

**Date:** 2026-12-07
**Branch:** issue-0248-render-tests
**Issue:** #248 (story #139, epic #243)
**Brief / wireframe reviewed:** `docs/handoffs/0248-run-n-render-tests/brief.md` (no wireframe; uiSurface false), `docs/handoffs/0248-run-n-render-tests/handoff-A.md`

## A precondition

Confirmed: A returned PASS on the plan (Phase 3), with 0 blocks and 7 warns (commit 5c55412). How each warn is applied is under "A findings applied" below.

## What this run is, and what RED means here

This run is test-only. As in #213 and #247, and as A's "Notes for O" say, T authors the whole conversion and the shared harness at T-red, as test code. Because the conversions pin behaviour that already exists, the suite is **green**, not red. RED validity is criterion 3's **mutation evidence**: for each converted file, at least one converted assertion fails against a deliberately broken copy of the behaviour. That is shown for all 25 converted files below.

**F's share** is the one `CHANGELOG.md` line (criterion 7). Per A finding 7, write it as the skip comment, for example:
`<!-- changelog-skip: #139 #248 (Internal: the frontend component tests run the rendered components instead of matching source text; no change to the app) -->`.
F writes no tests and no production code in this run.

No bug was found: every render assertion holds against the current components, so there is no `it.fails` and no new issue.

## The shared harness (criterion 4; A findings 1, 2, 4)

`frontend/src/components/testing/wailsHarness.ts` is **test support, not production**, even though `pathSets` counts `frontend/src/**` as production (A finding 4b; #247's `internal/testsupport` is the precedent). It is the run's one new module.

- **Named for the Wails boundary (finding 1).** It holds the event registry (`fire`, `listeners`), the `@wailsio/runtime` fake and the five binding-wrapper fakes (translate, config, engine, langpref and window), as one `wails` state object of `vi.fn` spies. Defaults are per window: `useWailsHarness('translate' | 'screenshot')` sets `Window.Name`. `mountComponent(C, props?)` takes the component, so TranslateWindow, ScreenshotWindow, TranslateCard and ContextChatPanel all go through the same module.
- **A leaf (finding 2).** It imports only `vitest`, `svelte` and a type from `@bindings/.../service/models.ts`. Each test file keeps its own six `vi.mock` lines, and each factory reaches the harness lazily: `vi.mock('@wailsio/runtime', async () => (await import('./testing/wailsHarness')).runtimeModule())`. I checked that the lazy factory and the file's static import share one module instance (the `listeners(...)` counts in copyKeyFailedToast and contextChatWiring rely on it).
- **The whole surface (finding 2).** Each wrapper fake exports everything TranslateWindow and ScreenshotWindow import from that wrapper. Translate: `TranslateMulti`, `CancelTranslate`, `PlanSourceSwitch`, `ReportSourceSwitchSkipped`, `ReportHistorySkipped`, `CorrectSource`, `CorrectionAvailability`, `CommitAutoHistory`, `RetranslateWithContext`, `BackTranslate`. Config: `GetLanguages`, `GetConfig`, `SaveConfig`, `GetTheme`, `SetTheme`. Engine: `GetEngines`, `GetAllEngines`. Langpref: `Learn`. Window: `ShowSettings`, `ShowHistory`. I checked these against the import lines of both windows.
- **Not a `*.test.ts` file (finding 4a),** so vitest does not collect it. **No retired literal (finding 4c):** the five retirement sweeps scan it and pass.
- **Not faked at `src/runtime`:** the `@wailsio/runtime` boundary is faked instead. `vitest.config.ts` and `vitest.setup.ts` are unchanged.

**The `mounted*.test.ts` files (finding 3): none migrated.** The test is "pure simplification": only the `vi.hoisted` state, the factories and the mount helpers change, while every `describe`, `it`, `expect` and query stays. Every `mounted*` file fails that test, because its test bodies read its own `h.*` state directly. Moving to the harness would rewrite those bodies.

| File | `h.*` references in its test bodies | Migrated |
|---|---|---|
| mountedAutoTranslate.test.ts | 51 | no: not a pure simplification |
| mountedBackTranslationCopy.test.ts | 38 | no: not a pure simplification |
| mountedCorrectionStop.test.ts | 31 | no: not a pure simplification |
| mountedScreenshotStop.test.ts | 16 | no: not a pure simplification |
| mountedSourceCorrection.test.ts | 70 | no: not a pure simplification |
| mountedSourceSwitch.test.ts | 59 | no: not a pure simplification |
| mountedStop.test.ts | 36 | no: not a pure simplification |
| mountedTextAreas.test.ts | 32 | no: not a pure simplification |

**Follow-up candidates (finding 3), left untouched:** `translateWindowPinDefault.test.ts`, `translateWindowGear.test.ts`, `translateTrigger.test.ts`, `systemSpeedMounted.test.ts` and `historyUseRestore.test.ts`. They carry the inline fake set outside the `mounted*` glob. The 8 `mounted*` files above could move to the harness in the same follow-up, as a deliberate body rewrite.

**Smallest component (finding 5):**
- TranslateCard, ContextChatPanel and ScreenshotWindow are mounted directly.
- Settings-tab assertions moved to `components/settings/`, with that folder's own fakes (analytics, appservice, configwrapper and the runtime), not the window harness. Three new files:
  - `generalTabSourceSwitch.test.ts`: the auto_switch_source switch, and lang.auto in `#lang-sel`.
  - `shortcutsTabClearContext.test.ts`: the field, Record, Reset, and validate-then-store-and-broadcast.
  - `settingsWindowShortcut.test.ts`: Cmd+, in `Settings.svelte`.
- Queries use the catalog strings and aria-labels. A class is queried only where the class is the contract (`u-btn--primary`, `pl-3`, `u-tooltip--end`, the shared text class set).

## Tests authored: one row per file (criteria 1, 2, 5)

"Before" is the `it` count at master (an `it.each` counts as one). "Kept" are source assertions, each with a one-line `// Source: …` reason directly above it. Every removed source assertion names its replacement.

| File | Before | Now | Converted to render | Kept as source (reason) | Removed, and what replaces it |
|---|---|---|---|---|---|
| components/autoSourceSwitch | 12 | 9 | drop asks the planner like a paste, cut never; a fill is a new arrival (a declined correction is offered again); the #162 retry asks once per request and translates with `detected_source`; the cue is a muted note naming both languages, before the detected-source note and the text | flow-module purity (cannot reach learn/persist: an import guard). Catalog and tooltip-length checks are runtime, not source | "one place through the binding": the render planner tests. Translate button, Cmd+Enter and swap-after-switch: `mountedSourceSwitch.test.ts` (named in the file header). Settings switch: `settings/generalTabSourceSwitch.test.ts` |
| components/backTranslationWiring | 7 | 6 | switch shows/sets the store, with its tip; request `{text, from:'en', to:'es', engine, request_id}`; a stopped answer is ignored and cancelled; a newer request cancels the old; asked once per text and engine, a failed answer included; shown only while that text and engine are displayed | none | pane Copy vs back-translation copy: `mountedBackTranslationCopy.test.ts`. "Decided by the pure module, untracked": "asks once per text and engine" |
| components/contextChatWiring | 16 | 15 | binding request (text, engine, previous, context); the retranslation shows like an edit, Copy copies it, show-original goes back; context kept across fill, Clear and swap, applied to the next text with `previous: ''`; a new translation drops the old retranslation; clear cancels the in-flight id; Cmd+Shift+K clears from anywhere; a new shortcut is picked up live and the listener is removed on unmount; panel: clear only while active (tooltip with the shortcut), active while closed, Enter sends and Shift/Cmd+Enter do not, cancel while busy; send button `u-btn u-btn--primary` in both states, disabled when empty or busy, title, click sends, absent when closed | `.u-btn--primary` background, `.u-btn:disabled` only dims (CSS values jsdom does not apply) | Settings > Shortcuts block (4 source tests): `settings/shortcutsTabClearContext.test.ts` (4 render tests) plus "picks up a shortcut saved in Settings" |
| components/copyKeyFailedToast | 4 | 4 | the event shows the toast, the text stays and nothing translates, unsubscribed on unmount | none (catalog check is runtime) | none |
| components/detectedSourceNote | 19 | 17 | Auto label constant; not relabelled by a result; swap uses the result's From; note shown/gated (identity, absent); no frontend comparison; sentence and classes; first in the stack; display only; never copied | 3 retirement sweeps (module gone, name absent, retired keys unused); `keys.ts` Dict type (type-only, erased at run time) | General tab lang.auto: `settings/generalTabSourceSwitch.test.ts` |
| components/engineSelectProportion | 3 | 2 | the engine select carries `u-select` and `pl-3`, never `px-3` | `.u-select` padding-right in app.css (CSS value) | two class tests merged into one render test |
| components/failureSurfacing | 9 | 12 | window headline/detail/danger/muted; Settings button only for credential kinds, which calls ShowSettings; none for others; dot title and aria; bare engineFailed without a payload; TranslateCard headline/detail, badge, never a Settings button | camelCase-name sweep (retirement) | none |
| components/flatResultPane | 8 | 9 | no `u-result-card` and no badge; pane body classes; textarea class parity and whitespace; phonetic and identity order and classes; flat loading; an edit is committed (Copy); failed headline in danger; no-engine copy | `.u-result-card` removed from app.css (CSS) | none |
| components/identityResult | 8 | 10 | TranslateCard and window render the muted line; gated by a rendered result; display only in both windows | flip-symbol sweep, flip module gone, TranslateCard has no requestedTo prop (retirement guards) | none |
| components/noTimeLimit | 22 | 17 | request_id sent and matched; foreign result/progress ignored; rejected TranslateMulti; progress line (engine, time, part, still-waiting) and `vi.getTimerCount()==0` after settle; close does not cancel; TranslateCard cancelled badge; screenshot adopts its id and per-engine Cancel; closing the screenshot window cancels | 15 s timer sweep; EnginesTab llm/ocr timeout widgets (retirement) | the per-engine and request Cancel, Cancelled toast and dot, no cancelled branch: `mountedStop.test.ts`. Translate button reads awaiting: `resultPaneSettle.test.ts`. Cancel all: `mountedScreenshotStop.test.ts` (all named in the header). Events mirror is now an import, not a read |
| components/paneHeaderTooltips | 6 | 6 | exactly two `u-pane-header` with `u-border-b`; pin `data-tooltip` follows its label as it toggles; auto-clipboard tooltip matches its label | `.u-pane-header` fixed height, `.u-tooltip` from data-tooltip, opens below (CSS) | none |
| components/realTextPanes | 19 | 16 | the source is the same textarea through empty, fill, result and Clear; focus, typing and blur never swap it; one result textarea; clicking or focusing the result never swaps it; same element across engines; an edit is committed for the shown engine and an engine switch drops it; placeholder; both textareas carry exactly the shared class set; exact engine string, whitespace included; Undo/Redo keep the element with a collapsed caret from `caretAfterRestore`; scroll kept and focus not moved (the test fakes WebKit's scroll reset) | SpanText file and name sweeps; editingSource/enterSourceEdit and editingResult/enterResultEdit/resultEl gone (retirement); `tick` import dropped (import hygiene) | source-attribute checks (onfocus, onblur, bind:this, braces): the render tests on the same rule. "Nothing without sourceEl": unreachable, the textarea is unconditional (pinned above) |
| components/restoredNotFailed | 3 | 2 | a restored request without a result opens idle; this run's unanswered request is failed, and Clear makes it idle | none | the three marker checks are merged into the two render tests |
| components/resultPaneSettle | 5 | 5 | waits until settled, no timer; Clear closes; a disabled engine option shows "(disabled)"; picking switches the pane and survives the next result | none | none |
| components/screenshotRecaptureTooltip | 2 | 2 | ScreenshotWindow recapture: label, `title=recaptureHint`, click emits EventScreenshotRecapture | none | none |
| components/sessionRetention | 15 | 11 | close keeps text, results, edit and languages; Settings/History close re-pins, another window does not; restore and validation; stored keys and values; never loading or edited; fill marks requested; Clear resets, idle; idle dots; default_from/default_to load and save | none | paneState/localStorage/$effect source checks: the render tests on what is stored and shown |
| components/settingsShortcutWiring | 5 | 4 | translate and screenshot windows: Cmd+, calls ShowSettings once and takes the key, no event emitted, IME guard, non-matches fall through | none | Settings.svelte half: `settings/settingsWindowShortcut.test.ts` |
| components/sourceUndo | 32 | 28 | restored session has nothing to undo; stored session has no history; every writer (typing, fill, Clear, swap, History Use) is one step; 1 s coalescing; paste, drop, cut and drag own steps; IME types never split; blur ends the run; native historyUndo/Redo cancelled and applied; 500 ms dedupe; a native historyUndo input is put back unrecorded; the result keeps native undo; Cmd/Ctrl+Z, Shift+Cmd+Z, upper-case Z, Ctrl+Shift+Z, Ctrl+Y; cancelled with nothing to undo; Alt, IME, Cmd+Y (History) and Ctrl+Shift+Y do nothing; scope (button and page yes, select no); no translate, cancel, learn or save during a running request; result untouched; buttons' label, title, classes, svg, enabled state; footer order Clear, Undo, Redo, Copy | the history state is not named `history` (a local name a render cannot see) | import, alias, `setSource`-only and handler-body checks: the behaviour tests above. `translateSession.ts` mentions no history: the stored-session test (four fields, no undo/redo/history). Catalog check kept (runtime) |
| components/swapWindow | 8 | 7 | exchanges the pair, moves the result in and translates back; Auto takes the detected language (no Chinese fallback); persists, never teaches; no text keeps the input; disabled keeps label and title; #52 gates (not in the list; no engine can target it) | none | "imports swapLanguages": the render tests on its outcome |
| components/tooltipCss | 8 | 9 | pin and auto-clipboard carry `u-tooltip--end`; the FROM section is a `u-pane-container` | the CSS rules, each with a reason (CSS values) | none |
| components/translateShortcut | 6 | 5 | Cmd+Enter only (not Ctrl+Enter, no extra modifier); always preventDefault; not on blank input, not while open; from the textarea and from the page; ⌘⏎ hint only while actionable | none | "wired to window / before undo": "from the textarea and from the page" |
| components/translateWindowContract | 4 | 5 | modified Esc is not the Stop; modified Cmd+A selects nothing | ADR citation (cross-file docs contract); catalog checks are runtime | plain Esc and Cmd+A: `mountedStop.test.ts`, `mountedTextAreas.test.ts` (named in the file) |
| components/toastCss | 5 | 5 | none: the whole file is CSS | whole file, reason at the top and above each `it` (CSS values jsdom does not compute) | none |
| stores/prepaintTheme | 9 | 9 | (already runtime: the inline script runs against jsdom) | `<head>` order and the `<head>` style (prepaint page structure) | none |
| stores/fontSize | 26 | 26 | (store tests already runtime) | windows' main.ts wiring (entry points); the Go event name (Go to TS); 10 app.css rules and the fixed-pixel sweep (CSS) | none |
| utils/translateProgress | 23 | 23 | (already runtime) | crypto: runtime half kept, source half kept; module purity (import guard) | none |
| i18n/keys | 8 | 8 | (parity already runtime) | keys.ts exists and is pure; zh does not export Dict; both catalogs and index import Dict from ./keys (type-only, import direction) | none |
| *new* components/settings/generalTabSourceSwitch | – | 4 | GeneralTab: switch on by default, off from config, saves `auto_switch_source:false` keeping the rest; `#lang-sel` Auto reads lang.auto | none | (receives autoSourceSwitch's and detectedSourceNote's General-tab assertions) |
| *new* components/settings/settingsWindowShortcut | – | 2 | Settings.svelte: Cmd+, calls ShowSettings once and takes the key, emits nothing; IME guard and non-matches | none | (receives settingsShortcutWiring's Settings half) |
| *new* components/settings/shortcutsTabClearContext | – | 4 | the field shows the shortcut, Reset gives Cmd+Shift+K; Record writes the combo; a valid combo is saved canonically, stored and broadcast; bad combos get their own message and nothing is stored or emitted | none | (receives contextChatWiring's Settings block) |

No file was removed. Every in-scope file still exists.

## RED confirmation (criterion 3: mutation evidence)

The method:
- I copied `frontend/` into the session scratchpad, with `node_modules` symlinked. The worktree's production files were never touched.
- For each converted file, I applied one deliberate break to the production behaviour it pins and ran that file with `pnpm exec vitest run <file>`.
- I recorded the failures, then restored the file. Each file was first run unmutated (all green).
- The scratch copy has been deleted; no break was committed.

`git status` shows no production file changed in the worktree.

| File | The break (scratch copy only) | Unmutated | Mutated: failing test and first error |
|---|---|---|---|
| copyKeyFailedToast | TranslateWindow: `showToast(t('translate.copyKeyFailed'), 3200);` → `void 0;` | 4 passed | 1 failed: "the event … shows the copyKeyFailed toast, then it goes": `expected null to be 'Couldn't capture the selection — cop…'` |
| translateWindowContract | stopShortcut.ts: `return !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;` → `return true;` | 5 passed | 1 failed: "Esc with a modifier is not the Stop": `expected "vi.fn()" to not be called at all, but actually been called 1 times` |
| backTranslationWiring | TranslateWindow: back request pair → `{ from: pair.to, to: pair.from }` | 6 passed | 1 failed: "asks the backend … with the pair swapped": `expected { text: 'Hello', from: 'es', … } to match object { text: 'Hello', from: 'en', … }` |
| engineSelectProportion | engine select `pl-3` → `px-3` | 2 passed | 1 failed: "carries u-select and its own left padding (pl-3), never px-3": `expected false to be true` |
| screenshotRecaptureTooltip | ScreenshotWindow: `title={t('screenshot.recaptureHint')}` → `title=""` | 2 passed | 1 failed: "… carries the descriptive recaptureHint as its title": `expected '' to be 'Discard this screenshot and select a …'` |
| restoredNotFailed | resultPane.ts paneState: `return requested ? 'failed' : 'idle';` → `return 'failed';` | 2 passed | 2 failed: "a stored request … opens idle, not failed": `expected true to be false` |
| resultPaneSettle | engine option `disabled={isEngineOptionDisabled(…)}` → `disabled={false}` | 5 passed | 1 failed (the disabled-option test) |
| swapWindow | TranslateWindow swapPair `isSelectable`: drop `&& !isTargetDisabled(allEngines, code)` | 7 passed | 1 failed: "a detected language no enabled engine can translate into cannot be swapped in (#52)": `expected false to be true` |
| translateShortcut | Cmd+Enter guard → `if (e.key !== 'Enter' \|\| !e.ctrlKey) return false;` | 5 passed | 4 failed |
| paneHeaderTooltips | pin `data-tooltip={pinned ? unpin : pin}` → `data-tooltip={t('translate.pin')}` | 6 passed | 1 failed (pin data-tooltip follows its label) |
| tooltipCss | pin button: drop `u-tooltip--end` | 11 passed | 1 failed (pin and auto-clipboard use the end variant) |
| settingsShortcutWiring | TranslateWindow Cmd+, handler: `void ShowSettings();` → `void 0;` | 8 passed | 1 failed |
| settings/settingsWindowShortcut | Settings.svelte: `void ShowSettings();` → `void 0;` | 2 passed | 1 failed |
| identityResult | TranslateCard: `{#if tr?.identity && tr?.result}` → `{#if tr?.identity}` | 10 passed | 1 failed (shown only beside a rendered result) |
| flatResultPane | failure headline `color: var(--app-danger)` → `var(--app-muted)` | 9 passed | 1 failed (failed headline in the danger colour) |
| failureSurfacing | resultPane.ts: Settings action for every kind (`const action = 'settings';`) | 12 passed | 1 failed (no Settings button for any other failure) |
| sessionRetention | closing re-pin: `name === WindowSettings \|\| name === WindowHistory` → `name === WindowSettings` | 11 passed | 1 failed (closing Settings or History puts the pin back) |
| autoSourceSwitch | fill handler: drop `switcher.newArrival();` | 9 passed | 1 failed (a fill is a new arrival) |
| settings/generalTabSourceSwitch | GeneralTab: `cfg.auto_switch_source ?? true` → `?? false` | 4 passed | 2 failed |
| detectedSourceNote | `{#if activeResult.detected_from && !activeResult.identity}` → `{#if activeResult.detected_from}` | 17 passed | 1 failed (not for an identity result) |
| noTimeLimit | result handler: drop `if (payload.request_id !== requestId) return;` | 25 passed | 1 failed (a result or progress event of another request is ignored) |
| contextChatWiring | clearContext: drop `if (chatBusy) cancelContext();` | 15 passed | 1 failed (clearing cancels a request in flight) |
| settings/shortcutsTabClearContext | ShortcutsTab: `if (!check.ok) {` → `if (false) {` | 6 passed | 3 failed (each bad combo refused before saving) |
| realTextPanes | showRestored: drop `el.scrollTop = top;` | 16 passed | 1 failed (keeps the scroll position) |
| sourceUndo | changeKindOf: `return 'paste';` → `return 'typing';` | 41 passed | 4 failed (paste, drop, cut and drag own steps) |

Run commands:
- Per file: `pnpm exec vitest run src/components/<file>.test.ts`, run in the scratch copy, under the build-env and process-guard prefix.
- Driver: a scratchpad Python script that applies one exact, unique string replace, runs, and restores. It asserted that each break target occurs exactly once.

## Suite and timings (criterion 6)

- `pnpm --dir frontend test` on this branch: **94 files / 1003 tests passed**.
- Frontend time, measured back to back on the same machine:

  | | First run | Second run |
  |---|---|---|
  | master (0ee0528 frontend, scratch copy) | 16.31 s | 13.17 s |
  | branch | 16.13 s | 16.72 s |

  An earlier lone branch run took 13.66 s. The branch takes about 1.0 to 1.3× master's time, inside the 2× limit.
- `bash scripts/test-unit.sh` (the authoritative suite): **exit 0** in 303.97 s real. The Swift bridge built; every Go package under `./internal/...` and `./pkg/...` printed `ok`; the frontend ran 94 files and 1003 tests, all passed; both release-script suites passed (no `not ok` line).
- `pnpm exec tsc --noEmit` in `frontend/`: exit 0. I fixed one type error in swapWindow, a `target_languages` literal, with `as typeof e`.
- `prettier --check` on every changed or new test file: clean. Eight other files under `src/` fail prettier on master already; this run does not touch them.

## Notes

- `vitest.config.ts` and `vitest.setup.ts` are unchanged; no setting was missing.
- `package.json` and the lockfile are untouched.
- **A follow-up, not a fix (production is Out):** `TranslateWindow.svelte` around line 2586 keeps a `<!-- prettier-ignore -->` whose comment says "the #161 source-contract test reads it". No test reads that line any more. Removing the ignore is a production edit, so it is left for a later change.

## Ready for F

RED is valid in this run's sense: every converted file has a failing assertion against a deliberately broken copy of the behaviour (25 of 25), and the suite is green on the unbroken code. **F may proceed with the CHANGELOG skip line (A finding 7).** F writes no tests and no production code.
