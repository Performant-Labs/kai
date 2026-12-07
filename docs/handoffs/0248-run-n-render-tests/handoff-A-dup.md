# Handoff-A-dup: Phase 7 - Run N: render tests (#139)  (anti-duplication gate)

**Date:** 2026-12-07
**Branch:** issue-0248-render-tests
**Diff base:** f63864f (brief commit; master 0ee0528)   **Diff head:** b40a2b4
**Reuse map:** none (no survey.md). The "Reuse path (the Phase 7 map)" section of handoff-A.md and the brief's "Done when" 4 and "Files" sections serve as the map.
**Verdict:** PASS

## Summary
PASS. The run extends the existing render harness and the per-file mounted-test pattern and adds exactly one new shared object, `frontend/src/components/testing/wailsHarness.ts`, which the brief justifies in writing (Done when 4) and A reviewed up front. No parallel path was built.

## Checks against the Phase 3 "parallel paths A-dup will block" list
- **Second shared module:** none. The only added non-test file is `components/testing/wailsHarness.ts`. It imports only `vitest`, `svelte` and a type-only bindings models import (a leaf, per finding 2). It is named for the Wails boundary and takes the component as an argument (`mountComponent(C, props)`), per finding 1. It is not a `*.test.ts`, per finding 4.
- **Second vitest config/workspace, new dependency:** `frontend/package.json`, lockfiles, `vitest.config.ts` and `vitest.setup.ts` are unchanged since f63864f.
- **Global mocks via setupFiles:** none. Each converted file keeps its own `vi.mock(..., factory)` lines, and the factories reach the harness lazily (`async () => (await import('./testing/wailsHarness')).xFake()`), as finding 2 prescribed.
- **Window mount faked at `src/runtime`:** none. Fakes are at `@wailsio/runtime` and the `@bindings` wrappers.
- **A new file carrying its own full copy of the TranslateWindow fake set:** none. The 22 files that mount a window or card via the harness use it. The three new settings-tab tests (`settings/generalTabSourceSwitch`, `settingsWindowShortcut`, `shortcutsTabClearContext`) use the settings folder's own small fake set (runtime, configwrapper, appservice, analytics) as finding 5 directed. That is the existing pattern of `components/settings/*.test.ts`, not a copy of the TranslateWindow set. `toastCss.test.ts` only gained a reason comment and needs no harness.
- **Production edits:** none. The diff outside `docs/` and `*.test.ts` is `CHANGELOG.md` (the skip-comment line, per A finding 7) and the new harness. No `.svelte` or production `.ts` file changed.
- **Existing `mounted*` / PinDefault-style files:** untouched (none migrated). handoff-T-red.md records each with the reason "not a pure simplification" (their bodies read `h.*` state directly), which is consistent with the brief's "do not rewrite passing mounted*.test.ts files beyond a pure simplification". The five out-of-glob files (`translateWindowPinDefault`, `translateWindowGear`, `translateTrigger`, `systemSpeedMounted`, `historyUseRestore`) are named as follow-up candidates.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `frontend/src/components/mounted*.test.ts` (8 files) and the five out-of-glob TranslateWindow mount files | After this run the repo carries two fake-set patterns side by side: the harness (22 converted files) and the older inline set (13 files). The brief chose this and T-red records the follow-up candidates, so it is not drift. | O may open a follow-up issue to migrate the 13 files as a deliberate body rewrite. |

No duplication; extension is clean. No architectural drift found.

## Notes for F
Not required (PASS).
