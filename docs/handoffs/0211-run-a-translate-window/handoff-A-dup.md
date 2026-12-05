# Handoff-A-dup: Phase 8 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window
**Diff base:** 8e1027fedd1f8736af03f6ad843ae983cefcff66 (merge-base with master)   **Diff head:** 2d73c83 (round 2; first gate reviewed 3297dbb)
**Reuse map:** none (no survey.md). The baseline is the brief's extend-vs-new instructions, which three A rounds settled, and the source.
**Verdict:** PASS

## Summary
F extended the analogous object everywhere the brief named one, and built no parallel path. The cancel record, the per-engine restore and the optional record argument sit in `utils/resultPane.ts` beside the dot, pane and settle helpers. The language pair rides on `utils/sourceHistory.ts` steps, with no pair stack in the component. The count helper is in `utils/tokenize.ts` on its existing segmenter. `backMoveText` is beside `backShownFor`. The three new util modules (`stopShortcut.ts`, `selectAllShortcut.ts`, `selectOnFocus.ts`) are the ones the brief calls for (the `settingsShortcut.ts` pattern and #170's focus-selection helper). No Go, Swift, `main.go`, `ScreenshotWindow.svelte`, script or CI file changed.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `frontend/src/utils/tokenize.ts:129-130` | `countText` repeats the lazy `graphemeSegmenter = graphemeSegmenter ?? new Intl.Segmenter(...)` line that `tokenize` already has at :67-68. It reuses the module's one `graphemeSegmenter` variable, so there is no second segmenter, only a repeated init line. | Optional follow-up: a small `getGraphemeSegmenter()` helper. Not worth a rework round. |
| 2 | warn | `frontend/src/components/TranslateWindow.svelte` (`snapOf`) | `snapOf` copies the five request-wide fields off the snapshot into a `RequestWide`. The snapshot is already `PaneEntries & RequestWide`, so the copy only strips the pane entries. Small, local, and not a parallel path. | None needed. |

Duplication checks, each resolved as an extension:
- **Abandon steps.** `clearInput` and `applyHistoryUse` now call the one `abandonRequest`, as does the Stop. `cancelRequest()` is gone (no remaining caller in `frontend/src`).
- **Stop control.** The existing #109 Cancel and per-engine Cancel were repointed to `stopRequest` and `cancelEngine`. No second button. Esc calls `stopRequest` from the existing `onWindowKeydown` chain, with no `onkeydown` on a textarea.
- **Cancel semantics.** One per-engine restore (`restoreEngine`) serves both Stops. `stopOutcome` is used by the request-level Stop and by the replace rule in `doTranslate`, so there is no second restore shape. The unreachable cancelled-pane branch, the cancelled-partial note and the `activeResult?.cancelled` read were removed, as the brief says. `PaneResult.cancelled`, the `'cancelled'` dot state and both i18n keys are kept.
- **Settle rule.** `requestSettled` and `allReported` took an optional record argument that defaults to none, so `ScreenshotWindow.svelte` and the existing callers stay valid.
- **Auto-translate delay.** `autoTranslateAfter` replaces the paste path's `autoTranslateDelay` call and is used by input, compositionend and use-as-source. There is no third copy.
- **Counts.** One `countText`, one `createAutoScheduler` (`countRun`, `DEFAULT_LIMITS.coalesceMs`), and counts in the existing source footer and result header. There is no second toolbar and no duplicate Clear or Copy.
- **#133.** The button is in the existing Copy-back row, writes through `setSource(text, 'program')`, and does not touch the clipboard.
- **i18n.** Only `translate.useBack` and `translate.counts` were added. The existing cancelled keys are reused.

Layering and dependency direction: the utils stay pure and component-free (`translateProgress.ts` imports the `CancelRecord` type from `resultPane.ts`, the direction it already had). The component imports from utils, never the reverse. The new files use the `utils/<name>.ts` cadence and the header-comment style of their neighbours. No cross-feature reach-in.

## Round 2 (after S's test-only REWORK)
Re-run for this round. Between the first gate (3297dbb) and HEAD (2d73c83) the only non-handoff files that changed are `frontend/src/components/mountedStop.test.ts`, `mountedTextAreas.test.ts` and `sourceUndo.test.ts`. `TranslateWindow.svelte`, every `utils/*` file and the i18n files are byte-identical to what the first gate reviewed (`git diff --name-only 3297dbb..HEAD`). T added tests and sharpened one pin, with no new object, helper or module, so no parallel path and no drift entered during the rework. The scope check also holds against the merge-base: no `.go`, `.swift`, `main*.go`, `ScreenshotWindow.svelte`, `scripts/*` or `.github/*` file changed, and there is no `docs/adr`. The two warns above stand and are unchanged.

## Notes for F
None. PASS.
