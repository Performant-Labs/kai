# Handoff-F: Phase 6 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head 048f990 plus this phase's uncommitted changes)
**Issue:** #211

## What was done
- `frontend/src/utils/resultPane.ts`: the cancel record (`CancelRecord`, `emptyCancelRecord`, `markCancelled`, `isCancelled`), the one per-engine restore (`restoreEngine`, generic over the result type), and an optional record argument on `statusDot`, `statusDots`, `paneState` (`cancelled?`) and `allReported`. A stopped engine is the `'cancelled'` dot. Its pane is `'result'` when it has a restored entry and `'idle'` otherwise, never loading or failed. `paneState` no longer reads `results[engine].cancelled`.
- `frontend/src/utils/translateProgress.ts`: `requestSettled(started, results, cancelled?)` passes the record to `allReported`. The default is "no engine stopped".
- `frontend/src/utils/tokenize.ts`: `countText(text) → { characters, words }`. Characters are grapheme clusters. Words are tokenize's `'word'` tokens.
- `frontend/src/utils/sourceHistory.ts`: a step can carry a `LangPair`. `record(..., limits?, pair?)`, and `undo`/`redo(h, current, currentPair?)` return `{ history, text, pair? }`. The pairs sit in `undoPairs`/`redoPairs`, index for index with the text stacks, which stay `string[]`. The caps are unchanged.
- `frontend/src/utils/backTranslation.ts`: `backMoveText(back, displayed, engine)`, next to `backShownFor`.
- `frontend/src/utils/stopShortcut.ts` (new): `isStopShortcut(e)`, a plain Escape.
- `frontend/src/utils/selectAllShortcut.ts` (new): `isSelectAllShortcut(e)`, Cmd+A only.
- `frontend/src/utils/selectOnFocus.ts` (new): `keepSelectAllOnMouseUp(...)`.
- `frontend/src/components/TranslateWindow.svelte`: the wiring.
  - **Stops.** `stopRequest` (the existing footer Cancel and Esc) and `cancelEngine` (the existing per-engine Cancel), which now calls `markStopped`. The snapshot is taken in `doTranslate`, and on a replace it is what a Stop would have left (`stopOutcome`). One abandon helper (`abandonRequest`) is shared by Stop, Clear and history Use. `offResult` drops a stopped engine's payload, and a cancelled payload is recorded rather than landing. The settle checks read the record. The cancelled pane branch, the cancelled-partial note and the `activeResult?.cancelled` read are removed.
  - **Keys.** Esc and Cmd+A are in `onWindowKeydown` through the two matchers.
  - **Select all on focus.** `onfocus`/`onmouseup` on both textareas. A window-level `focusout` keeps the selection when the focus only comes back with the window.
  - **Counts.** `countRun` (a `createAutoScheduler` with `DEFAULT_LIMITS.coalesceMs`) updates the source count line. `resultCounts` feeds the result count line.
  - **Undo after swap.** The swap records its pair (`setSource(activeDisplay, 'program', before)`). `applyUndo`/`applyRedo` apply and persist a step's pair.
  - **#133.** The use-as-source button sits beside Copy-back (`useBackAsSource`). `autoTranslateAfter` is the one helper for the auto-translate delay, used by input, compositionend and use-as-source.
  - **ADR.** `ADR-0001 (#163)` is cited where the window follows it.
- `frontend/src/i18n/keys.ts`, `en-US.ts`, `zh-CN.ts`: `translate.useBack` and `translate.counts`.

## Design decisions
- **The cancel record is a `ReadonlySet<string>`.** It is never mutated, so the window can assign it to `$state`. `markCancelled` returns the same record when the engine is already in it. The alternative was a plain object, which adds nothing.
- **The snapshot is a plain variable (`requestSnapshot`), not `$state`.** Only the two Stops and `doTranslate` read it, so nothing renders from it. It holds references to the old `results` object and `edited` Map. That is safe because the window only ever reassigns them and never mutates them in place.
- **The request-level Stop restores per engine.** It applies the same per-engine restore to every engine that has not reported: `started` with no entry, or the enabled translate engines while `started` is null. An engine already in the record is skipped, because it was already restored. The request-wide inputs come back only when no engine had reported (brief "The snapshot", #170 section 7). The replace rule reuses `stopOutcome`, so the next snapshot is exactly what a Stop would have left.
- **`abandonRequest` sends the backend cancel.** It calls `CancelTranslate(requestId, '')` when a request is open, so Stop, Clear and history Use cancel the same way. The Stop has no second cancel call.
- **A cancelled payload is recorded even for an engine the window did not stop itself.** `offResult` routes `payload.cancelled` through `markStopped`. Without this, removing the cancelled pane branch would have left such a payload reading as failed. ADR-0001 says a cancel is never a failure.
- **Counts.**
  - `typing`/`compose` changes recount after the 1 s pause. Every other change recounts at once, including a paste: it is one finished action, not keystrokes.
  - The numbers are grouped with `toLocaleString('en-US')`, as T's contract asks. zh-CN groups the same way.
  - The source count is in the source footer's left group, after Redo.
  - The result count is in the result header, next to its "Result" label, while `pane === 'result'`. This follows the brief's "extend the existing source footer and the result header" and adds no second toolbar.
- **Cmd+A finds the result textarea by a `data-field="result"` mark, not by `bind:this`.** `realTextPanes.test.ts` (#144) forbids `bind:this` and `onblur` on the result textarea and forbids a `resultEl` name. Both are honoured.
- **Select all on focus.**
  - The focus-click flag is set on `focus` and cleared on the next mouseup or any keydown. A field focused from the keyboard is therefore not taken for a click once a key is pressed.
  - `onWindowFocusOut` notes a field that lost the focus because the window lost it (`relatedTarget === null && !document.hasFocus()`). When that field gets the focus back, it keeps its selection. Without this guard, switching apps and coming back would select the whole source text, and the next keystroke would replace it.
- **#133 drops the old correction (`correction = null`), as the swap does.** With "Translate as I type" off, the use-as-source button starts nothing: unlike a paste, it does not call `translateIfSwitched`, because #133 says "with it off, no request starts".

## Reuse / extend-vs-new
- Extended, per the brief: `utils/resultPane.ts` (record and restore beside the dot, pane and settle helpers), `utils/translateProgress.ts` (`requestSettled`), `utils/tokenize.ts` (the one count helper on its segmentation), `utils/sourceHistory.ts` (pair-carrying steps, no pair stack in the component), `utils/backTranslation.ts` (`backMoveText` beside `backShownFor`), `utils/autoTranslate.ts`'s `createAutoScheduler` (the count debounce), and the existing #109 Cancel controls, source footer and result header.
- New, by the brief's own instruction: `utils/stopShortcut.ts` and `utils/selectAllShortcut.ts` ("each with a pure matcher in utils (the `settingsShortcut.ts` pattern)"), and `utils/selectOnFocus.ts` (#170's "focus-selection decision" pure helper, named by T's contract).
- Extracted once: `abandonRequest`, the abandon steps `clearInput` and `applyHistoryUse` already repeated (brief "Ending the wait"). `autoTranslateAfter` is the paste path's `autoTranslateDelay` call, factored into one helper rather than written a third time.

## Architecture notes for A
- **Layers.** Frontend only. No Go, Swift, `main.go`, `main_about.go`, `ScreenshotWindow.svelte`, scripts or CI files were touched.
- **Public signatures changed, all backward compatible.**
  - The record parameter is optional and defaults to none on `statusDot`, `statusDots`, `paneState`, `allReported` and `requestSettled`. `ScreenshotWindow.svelte` still calls `requestSettled` with two arguments.
  - `record`, `undo` and `redo` take an optional pair. `SourceHistory` gains two optional fields.
  - `PaneState` still lists `'cancelled'`, which the translate window no longer reaches. `PaneResult.cancelled` and `DotState` `'cancelled'` are kept, as the brief says.
- **New modules.** Three pure matcher or decision modules in `utils/`. There are no new dependencies.
- **The translate window's own state.** It gains `cancelRecord` (`$state`) and `requestSnapshot` (plain). `cancelRequest()` is replaced by `stopRequest()`, and `cancelEngine()` keeps its name.

## Deviations from spec / wireframe
- None from the brief. There is no wireframe.
- One addition the brief does not spell out: `offResult` records a cancelled payload for an engine the window did not stop, instead of letting it land as a failure. It follows ADR-0001 and #170 section 7 (see Design decisions).

## Tier 1 self-check (incl. tests now GREEN)
The authoritative command is `bash scripts/test-unit.sh`, run under the process guard:
- The Swift bridge built (`>> done: pkg/swiftbridge/libkai_bridge.dylib`, `.a`).
- Go: 20 packages `ok` and 4 with no test files. Nothing failed.
- Frontend: **Test Files 2 failed | 86 passed (88); Tests 3 failed | 959 passed (962).**
  - **All 77 RED tests of handoff-T-red.md now pass:** mountedStop 16/16, mountedTextAreas 10/10, mountedBackTranslationCopy, translateWindowContract, the unit files, and noTimeLimit :104-110.
  - The 3 failures are older source-contract pins, which this run's brief changes on purpose. T did not rewrite them. They are listed under "Tests that look wrong (for T)".
- The script stops at the frontend failure, so I ran the release-script tests by hand. `bash scripts/release.test.sh` exited 0, and `bash scripts/release-ask-ai.test.sh` exited 0.
- `pnpm --dir frontend tsc` (`tsc --noEmit`, test files included) exited 0. T's calls to the new signatures now type-check without casts.
- `pnpm --dir frontend build` (vite production) exited 0.
- `prettier --check` passes on every file I changed except `src/i18n/en-US.ts`. Its single warning is on line 487 (`generalSaveTranslateWindowOnTopFailed`), which master already has. I left that line alone.
- `pnpm check` (svelte-check) cannot run in this toolchain: svelte-check 4.7.6 refuses TypeScript 7 without the `--tsgo` flag. This is a pre-existing environment issue, not caused by this change.

## Evidence appendix
`docs/handoffs/0211-run-a-translate-window/evidence.md` (6 entries: the scheduler's restart, `coalesceMs`, the dropped late `TranslateMulti` return, the request-id filter in `offResult`, `acceptBack`, and tokenize's CJK split).

## Tests that look wrong (for T)
Each of these three source-contract pins forbids something the brief requires. T rewrote the sibling pins but missed these. I did not edit them.
1. **`frontend/src/components/sourceUndo.test.ts:186-192`**, "swap goes through setSource before translating".
   - It searches for `setSource\(\s*activeDisplay\s*,\s*'program'\s*\)`, which allows exactly two arguments.
   - The brief (#170 section 11) needs the swap's step to carry its pair, which is the third argument. T loosened the same regex in `swapWindow.test.ts` to `(,[^)]*)?` but not this one.
   - Suggested fix: the same `(,[^)]*)?`.
2. **`frontend/src/components/realTextPanes.test.ts`**, "the source textarea has no onfocus, and keeps value, oninput and onbeforeinput unchanged".
   - It forbids `onfocus` on the source textarea, a #144 pin against click-to-edit.
   - The brief says "Select-all-on-focus uses onfocus/onmouseup", and T's contract table pins `onfocus` selecting all (mountedTextAreas, green).
   - Suggested fix: allow `onfocus={onFieldFocus}`, or pin that the handler only selects and never swaps the view.
3. **`frontend/src/components/realTextPanes.test.ts`**, "the result branch holds exactly one textarea, and its only onclick is the back-translation copy".
   - It requires exactly one `onclick` inside the back-translation block.
   - #133 puts a second button in the same row as Copy-back, which the brief and T's mounted test require (`back-translation-use`, same parent as `back-translation-copy`).
   - Suggested fix: allow the two sanctioned onclicks, `copy(backShown.text)` and `useBackAsSource`.

The rest of that file still passes. The result textarea has no `onclick`, no `onblur` and no `bind:this`, and there is no `resultEl`.

## Known issues
- **Untested window-return guard.** Restoring the selection when the window regains the focus (`onWindowFocusOut`) depends on WebKit reporting `document.hasFocus()` as false during the focusout that a window deactivation causes. jsdom cannot show this, and no test covers the guard. It needs U's hand check in the installed app: put a caret mid-text, switch apps, switch back, and the caret should still be there.
- **#132 hand check.** The highlight in the installed app is U's and the owner's hand check. The PR uses `Refs #132` until that check is done.
- **#168 (b).** The toolbar wiring in the UI walkthrough is U's.
- **Layout of the result count.** The result count sits beside the "Result" label with `truncate`. In a very narrow pane it shortens rather than wraps. This is for U's visual review.

## Files changed
- `frontend/src/components/TranslateWindow.svelte`
- `frontend/src/utils/resultPane.ts`
- `frontend/src/utils/translateProgress.ts`
- `frontend/src/utils/tokenize.ts`
- `frontend/src/utils/sourceHistory.ts`
- `frontend/src/utils/backTranslation.ts`
- `frontend/src/utils/stopShortcut.ts` (new)
- `frontend/src/utils/selectAllShortcut.ts` (new)
- `frontend/src/utils/selectOnFocus.ts` (new)
- `frontend/src/i18n/keys.ts`
- `frontend/src/i18n/en-US.ts`
- `frontend/src/i18n/zh-CN.ts`
