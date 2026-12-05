# Handoff-T-red: Phase 4 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head 9812d5a; the tests are staged, not committed)
**Issue:** #211
**Brief / wireframe reviewed:** docs/handoffs/0211-run-a-translate-window/brief.md (amended in 9812d5a after the third A BLOCK); no wireframe (the brief settles the cancelled dot and the count lines). Also read: handoff-A.md (round 3), decisions.md, issues #129, #132, #133, #168 and #170 (`gh issue view`), and the source the brief cites (`TranslateWindow.svelte` in full; `utils/resultPane.ts`, `translateProgress.ts`, `tokenize.ts`, `sourceHistory.ts`, `backTranslation.ts`, `autoTranslate.ts`, `settingsShortcut.ts`).

## A precondition
A returned BLOCK three times on the plan (round 3 is the per-engine restore finding). The operator, André Angelantoni, overrode the three-block stop. The override is journaled in decisions.md, and the brief carries A's round-3 Notes for O word for word (commit 9812d5a). I followed the amended brief, and I read A's five round-3 warns as settled by it: the test list, history Use resetting the record, `cancelEngine` re-running the settle check, the count debounce through `createAutoScheduler`, and removing the cancelled pane branch.

## How the suite is built
The window now has a real mount harness (issue #200: `mount()` in jsdom, only the Wails runtime and the bindings faked). So the window's behaviour is pinned by **mounted tests**, not by source regexes. Each pure rule sits at the unit tier in `utils/*.test.ts`. The source-contract tier is kept only for facts that only the source can show (the ADR citation, the matchers in `onWindowKeydown`, the copy in both catalogs) and for the pins the brief told me to rewrite.

A missing export or module fails as a **named assertion**, not as an import or type error. New exports are read off a namespace import (`import * as pane`), and new modules are loaded through a guarded dynamic import. The failure then reads, for example, `utils/resultPane.ts must export emptyCancelRecord(): expected 'undefined' to be 'function'`.

## The contract F implements (names fixed by these tests)
The brief left these names open, and the tests need them, so I fixed them here. Everything else is F's choice.

| Where | Contract |
|---|---|
| `utils/resultPane.ts` | `emptyCancelRecord()`, `markCancelled(record, engine)` (returns a new record and never changes the old one), `isCancelled(record, engine)`. The record is opaque, and its representation is F's choice. |
| `utils/resultPane.ts` | `statusDot(engine, results, loading, requested, cancelled?)` and `statusDots(engines, results, loading, requested, cancelled?)`: an optional fifth argument (the existing 4-argument tests stay). `paneState({ ..., cancelled? })`. `allReported(started, results, cancelled?)`, which defaults to no engine stopped. |
| `utils/resultPane.ts` | `restoreEngine(current, snapshot, engine)`, where `current` and `snapshot` are both `{ results, edited: Map }`. It returns a new `{ results, edited }` with that one engine's entries taken from the snapshot, or removed when the snapshot has none, and every other engine untouched. |
| `utils/translateProgress.ts` | `requestSettled(started, results, cancelled?)`, which defaults to no engine stopped. `started === null` is never settled. |
| `utils/tokenize.ts` | `countText(text) → { characters, words }`. Characters are grapheme clusters, and words are tokens of kind `'word'` (so each CJK character is one word). One pass. |
| `utils/sourceHistory.ts` | `record(h, prev, next, kind, now, limits?, pair?)`, where `pair` is the pair before the change. `undo(h, current, currentPair?)` and `redo(h, current, currentPair?)` return `{ history, text, pair? }`. `pair` is present only when the step walked carries one, and redo gives back the pair that was on screen at the undo. `h.undo` and `h.redo` stay lists of strings, because the existing `heldChars` test reads them. |
| `utils/backTranslation.ts` | `backMoveText(back, displayed, engine) → string \| null`: the text of the back-translation on screen, or null when there is no button. |
| `utils/stopShortcut.ts` | `isStopShortcut(e)`: a plain `Escape`, with no modifier. |
| `utils/selectAllShortcut.ts` | `isSelectAllShortcut(e)`: `metaKey` + `'a'`, and never with Ctrl, Alt or Shift. |
| `utils/selectOnFocus.ts` | `keepSelectAllOnMouseUp({ focusClick, selectionStart, selectionEnd, length, composing })`: true only for the focusing click, only with no drag (a collapsed caret or the full select-all), and never while composing. |
| `TranslateWindow.svelte` | `onWindowKeydown` calls `isStopShortcut(` and `isSelectAllShortcut(`, imported from those two paths. A comment cites `ADR-0001 (#163)`. |
| `TranslateWindow.svelte` | `data-testid="source-count"` (always shown; it reads `0 characters · 0 words` when the pane is empty) and `data-testid="result-count"` (with the result textarea). The text is `t('translate.counts')` with the numbers grouped the en-US way (`1,234`). |
| `TranslateWindow.svelte` | `data-testid="back-translation-use"`: in the same parent element as `back-translation-copy`, class `u-icon-btn`, `aria-label` and `title` set to `t('translate.useBack')`, with an SVG icon. |
| i18n (en-US, zh-CN, keys.ts) | `translate.counts` (en: exactly `'{characters} characters · {words} words'`; zh with both placeholders). `translate.useBack` (non-empty, different from `copyBack`). |
| Stop controls | The request-level Stop keeps the label `t('translate.cancel')`, and the per-engine Stop keeps `t('translate.cancelEngine', { engine })`. The Stop's toast is `t('translate.cancelled')`. |
| Select all on focus | `onfocus` selects all. On the focusing click's `mouseup`, when `keepSelectAllOnMouseUp` says so, the window selects all again (`select()`). jsdom has no default actions, so the test places the caret where the browser would have, then sends the mouseup. |

## Tests authored
Tier key: **U** = unit (a pure helper), **M** = mounted component (the real `TranslateWindow.svelte` in jsdom, only the Wails boundary faked), **C** = source contract.

### #129 and #170 section 7: the Stop, the cancel record, the snapshot and restore
| Test | Criterion pinned | Tier | Why this tier |
|---|---|---|---|
| `utils/resultPane.test.ts`, "the cancel record" (8 tests) | The record helpers are pure and immutable. `statusDot`/`statusDots` give a stopped engine the hollow cancelled dot, never pending or failed, even with a restored entry. `paneState`: a stopped engine is `result` with a restored entry and `idle` without one, never loading, failed or cancelled, and a restored failure payload is not a failure. The record changes only the stopped engine. A failure of an engine that was not stopped is still failed. | U | These are the rules the dot and the pane read. **This replaces the #109 block at :351-389 on purpose** (the brief lists it): the entry-borne `cancelled` contract is gone. |
| `utils/resultPane.test.ts`, "restoreEngine" (4) | One per-engine restore: the engine gets its previous result and manual edit back, every other engine is kept (a result that arrived before the Stop), an engine with nothing in the snapshot goes back to nothing, and nothing is mutated. | U | This is #170's "previous-result snapshot/restore" pure helper. |
| `utils/resultPaneSettle.test.ts`, "the settle rule reads the cancel record" (5) | `allReported` and `requestSettled` count a stopped engine as reported. An unreported engine still holds the request open. Stopping the last running engine settles the request. `started === null` never settles. The default record keeps the two-argument callers. | U | This is the settle rule. **It rewrites :45-51 on purpose**: that test now covers only the failure payload. |
| `components/mountedStop.test.ts`, "the request-level Stop" (7) | The Stop ends the wait at once, with no backend payload, calls `CancelTranslate(id, '')` and shows the Cancelled toast. Every unreported engine gets its previous translation back, the dots are Cancelled, and nothing reads as failed. An engine that reported before the Stop keeps its new result, and the request-wide state stays the new one. With nothing reported, the request-wide state is restored too (a fresh window is idle again, and the persisted session has `requested: false` and `requestedTo: ''`). A late payload, partial chunk included, never lands. A Stop before `TranslateMulti` returns restores every enabled engine, and the late return changes nothing. A stopped automatic translation is never committed to the history. | M | The behaviour is the wiring (`doTranslate`'s snapshot, the abandon helper, `offResult`, the toast). Only the mounted window shows it. |
| `components/mountedStop.test.ts`, "Esc" (1) | Esc is the request-level Stop. It does nothing during an IME composition, and nothing when idle (no second backend call). | M | The key chain's wiring. |
| `components/mountedStop.test.ts`, "the per-engine Stop" (4) | The engine is marked at once: its previous result is back, its dot is Cancelled, the others keep running, and `CancelTranslate(id, 'apple')` is called. Its late payload, partial chunks included, never lands, and the last report ends the wait. Stopping the last running engine ends the wait with no payload (`cancelEngine` re-runs the settle check). With nothing to restore it shows the idle pane, never failed or loading. | M | The wiring of `cancelEngine` and `offResult`. |
| `components/mountedStop.test.ts`, "the cancel record lasts until..." (3) | The record is reset by the next request, by Clear and by history Use. | M | A's warn 3 (history Use) is only visible on the mounted window. |
| `components/mountedStop.test.ts`, "a request that replaces a running one" (1) | ADR-0001 decision 4: the new snapshot is what a Stop of the running request would have left. Google's result from the replaced request comes back, and System's result from before both requests. | M | A's round-3 BLOCK, pinned so it cannot regress. |
| `components/noTimeLimit.test.ts` :104-110, rewritten (1) | The window has no `pane === 'cancelled'` branch and no `activeResult?.cancelled` read, and it still uses `t('translate.cancelled')` (the toast). | C | Removing unreachable code shows only in the source. The brief lists this test. |
| `components/noTimeLimit.test.ts` :80-83, loosened | `CancelTranslate(<id>, '')`. The id's local name is now F's, because the Stop may capture it before it ends the wait. | C | The brief lists it. It is green before F by design (it only loosens). |
| `components/resultPaneSettle.test.ts` :15, :20, :25 and `restoredNotFailed.test.ts` :19-23, loosened | The settle and dots calls may take the record as one more argument. Clear's resets are looked for in `clearInput` plus the window functions it calls (the shared abandon helper). | C | The brief lists them. They are green before F by design. |

### #132: Cmd+A
| Test | Criterion pinned | Tier | Why |
|---|---|---|---|
| `utils/selectAllShortcut.test.ts` (3) | `isSelectAllShortcut`: Cmd+A only, Mac-only, exact. | U | The pure matcher the brief asks for. |
| `components/mountedTextAreas.test.ts`, "Cmd+A" (2) | In the source field: the whole text is selected, and the value, the Undo history (one Undo still empties it) and the pending auto-translate (it runs once, at its own pause) are untouched. In the result field: the translation is selected, its value and Copy are unchanged, the source field's selection is untouched, and Cmd+A outside the fields is not prevented. | M | This is #132's own acceptance ("tests for both fields"). |
| `components/translateWindowContract.test.ts`, "key chain" (1) | `onWindowKeydown` asks `isStopShortcut` and `isSelectAllShortcut`, imported from `utils`. | C | The brief places them, and behaviour alone cannot show the placement. |
| `components/sourceUndo.test.ts`, "no per-element keydown handler" (extended) | The result textarea has no `onkeydown` either. | C | The brief says "No `onkeydown` on the textareas". |

### #170 section 1: select all on focus
| Test | Criterion pinned | Tier | Why |
|---|---|---|---|
| `utils/selectOnFocus.test.ts` (4) | `keepSelectAllOnMouseUp`: the select-all is kept for the focusing click (a caret, or the select-all standing), a drag-select is left alone, a later click is normal, and nothing happens while composing. | U | #170's "focus-selection decision" pure helper. |
| `components/mountedTextAreas.test.ts`, "focusing a text area" (3) | Source: focus selects all, the focusing click's mouseup keeps it, and a later click places the caret. A drag-select made during the focusing click is left as made. Result field: focus selects all. | M | The onfocus/onmouseup wiring. |

### #168 and #170 section 2: the counts
| Test | Criterion pinned | Tier | Why |
|---|---|---|---|
| `utils/tokenize.test.ts`, "countText" (8) | Empty text. Latin with punctuation. Hyphen and apostrophe words. CJK and kana, one word per character. Emoji, astral, flag and ZWJ, one character each. Combining marks. Line breaks, with CR LF as one. 100,000 characters (Latin and CJK) in under 1 s; the existing segmenter measures about 40 ms. | U | #168 (a), "character-count logic (CJK, emoji/astral, combining marks)", in vitest. |
| `components/mountedTextAreas.test.ts`, "the count line" (4) | A programmatic change updates it at once, with grouped thousands (`1,234 characters · 412 words`). Typing updates it after the 1 s pause, each keystroke restarts the pause, and it never updates per keystroke. Clear and Undo update it at once. The result pane counts the translation as soon as it lands. | M | The debounce and the immediate updates are wiring. |
| `components/translateWindowContract.test.ts`, "copy" (1 of 2) | `translate.counts` in en-US and zh-CN, with `{characters}` and `{words}`. | C | Catalog content. |

### #170 section 11: undo after a swap
| Test | Criterion pinned | Tier | Why |
|---|---|---|---|
| `utils/sourceHistory.test.ts` :288-304 rewritten, and a new describe (2 more) | Undo of a swap step returns the text and the pair from before. Redo returns the swapped pair, and undo again the earlier one. In a mixed history, only the swap step brings a pair, in both directions. | U | #170's "swap step carrying the language pair" pure helper. The brief lists :288-304. |
| `components/mountedTextAreas.test.ts`, "Undo after a swap" (1) | Undo puts back the text and both selects and persists the pair (`SaveConfig` with `default_from`/`default_to`). Redo re-applies both. Neither translates, cancels or teaches. Undoing an ordinary edit leaves the languages alone. | M | Wiring (`persistLangs`, the selects). |
| `components/sourceUndo.test.ts` :375-391, rewritten | `applyUndo` and `applyRedo` may now assign the languages and call `persistLangs`. They must still never translate, cancel, assign `results`, or teach (`learnLangVariant`, `LearnLangVariant`, `learnFromSelection`, `onLangPicked`). | C | The brief lists it. It is green before F by design. |
| `components/swapWindow.test.ts`, two `setSource(activeDisplay, 'program')` regexes, loosened | The swap's `setSource` may carry the pair as a third argument. | C | **Not in the brief's list.** A missed it. The swap must now record its pair, and these two regexes demanded exactly two arguments. Green before F by design. |

### #133: use the back-translation as the source text
| Test | Criterion pinned | Tier | Why |
|---|---|---|---|
| `utils/backTranslation.test.ts`, "backMoveText" (3) | It moves exactly the back-translation on screen (trimmed, as accepted). Nothing moves while there is none (not asked yet, working, failed, empty). Nothing moves when it is stale (another displayed text, another engine). | U | #133's "the pure part (what text moves, when the button shows)". |
| `components/mountedBackTranslationCopy.test.ts`, "the use-as-source control" (5 new) | The button is in the same row as Copy-back, an `u-icon-btn` with its own tooltip and an SVG. It puts exactly BACK in the From field, with no clipboard write, no toast, both selects unchanged, and nothing saved or taught. It is its own undo step (Undo gives SOURCE, Redo gives BACK). With auto-translate off no request starts. With it on, `TranslateMulti({ text: BACK, auto: true })` is sent at once, as for a paste. | M | #133's "wiring" and "component" tests, extended in the file the brief names. |
| The same file's three "is absent ..." tests, extended | No use-as-source button while the back-translation is working, for a failed or empty answer, or with the toggle off. | M | #133 says the button is absent whenever the block is. Green before F by design: the button does not exist yet. |
| `components/translateWindowContract.test.ts`, "copy" (2 of 2) | `translate.useBack` in both catalogs, non-empty, and not the Copy-back wording. | C | Catalog content. |

### ADR #163
| `components/translateWindowContract.test.ts`, "ADR-0001 (#163) is cited" (1) | The window cites `ADR-0001 (#163)`. | C | The brief requires the citation. "No new time limit" is already pinned by `noTimeLimit.test.ts` and is unchanged. |
|---|---|---|---|

**Not pinned by an automated test, on purpose:**
- **#132's hand check in the installed app** and **#168 (b), the toolbar wiring in the UI walkthrough.** These are U's walkthrough and the owner's hand check, as the stories say. The PR uses `Refs #132` if the hand check has not been done.
- **#133 dropping the correction made for the old text.** A test would need the on-device correction model faked through a full correction round, which is far beyond a one-line `correction = null`. A-dup and S check it by reading the diff.
- **"Factor the paste path's `autoTranslateDelay` call into one helper"** and **"no separate pair stack in the component".** These are structure, not behaviour. They are A-dup's review.
- **Backend cancel and "writes no History row".** These are tested in Go. The frontend side, that a stopped automatic request is never committed, is pinned in `mountedStop.test.ts`.

## RED confirmation
The authoritative command (CLAUDE.md, `.aftersight/project.json`), run under the process guard:

```
bash scripts/test-unit.sh
```

- The Swift bridge built.
- `go test -vet=off ./internal/... ./pkg/... -count=1`: 20 packages `ok`, 4 with no test files, 0 FAIL. This run changes no Go.
- `pnpm --dir frontend test`: **Test Files 13 failed | 75 passed (88); Tests 77 failed | 885 passed (962).** The baseline before my changes was 82 files and 895 tests, all passing.
- The script stops at the frontend failure (`set -euo pipefail`), so the release-script tests did not run. This run changes no script.

**Every one of the 77 failures is an `AssertionError` inside a new or rewritten test.** There is no `TypeError`, no `ReferenceError`, no import or resolve error, and no failure in any test I did not author or rewrite. By reason:

| Count | Failure (exact message) | Tests |
|---|---|---|
| 13 | `AssertionError: utils/resultPane.ts must export emptyCancelRecord(): expected 'undefined' to be 'function'` | the cancel record (8), the settle rule with the record (5) |
| 4 | `AssertionError: utils/resultPane.ts must export restoreEngine(): expected 'undefined' to be 'function'` | restoreEngine |
| 8 | `AssertionError: utils/tokenize.ts must export countText(): expected 'undefined' to be 'function'` | countText |
| 3 | `AssertionError: utils/backTranslation.ts must export backMoveText(): expected 'undefined' to be 'function'` | backMoveText |
| 3 | `AssertionError: utils/stopShortcut.ts must export isStopShortcut(e): expected 'undefined' to be 'function'` | isStopShortcut |
| 3 | `AssertionError: utils/selectAllShortcut.ts must export isSelectAllShortcut(e): expected 'undefined' to be 'function'` | isSelectAllShortcut |
| 4 | `AssertionError: utils/selectOnFocus.ts must export keepSelectAllOnMouseUp(): expected 'undefined' to be 'function'` | keepSelectAllOnMouseUp |
| 3 | `sourceHistory.test.ts:307` `expected undefined to deeply equal { from: 'en', to: 'es' }` (and :509, :531 the same `pair`) | the swap-step pair |
| 16 | mountedStop, each at its first feature assertion, after its setup passed. For example: `:236 expected <button …>✕ Cancel</button> to be null` (the wait did not end); `:248 expected null to be 'A0'` (nothing restored); `:283 expected true to be false` (`session().requested`); `:307 expected 'parte uno' to be 'A0'` (a late payload landed); `:369 expected "vi.fn()" to be called with arguments: [ 'req-…', '' ]` (Esc does nothing); `:425 expected <div class="kai-loading-bar"> to be null`; `:442/:449/:456 expected 'System · Translating…' to be 'System · Cancelled'`; `:480 expected null to be 'A0'` (replace rule) | request-level Stop (7), Esc (1), per-engine Stop (4), record reset (3), replace (1) |
| 10 | mountedTextAreas: `:201 expected [ 3, 3 ] to deeply equal [ +0, 21 ]` (Cmd+A, source); `:229 expected [ 2, 2 ] to deeply equal [ +0, 14 ]` (Cmd+A, result); `:249/:269 expected [ 21, 21 ] to deeply equal [ +0, 21 ]` and `:284 expected [ 14, 14 ] …` (focus); `:293/:302/:321 no source count line ([data-testid="source-count"]): expected null not to be null`, `:331 no result count line …`; `:355 expected [ 'en', 'fr' ] to deeply equal [ 'fr', 'en' ]` (undo after swap) | Cmd+A (2), focus (3), counts (4), swap undo (1) |
| 5 | `AssertionError: the back-translation block must contain a use-as-source button: expected null not to be null` | #133 (5) |
| 4 | `translateWindowContract.test.ts:26` `expected '<script …' to contain 'ADR-0001 (#163)'`; `:32` onWindowKeydown matchers import; `:49` `translate.counts: expected 'undefined' to be 'string'`; `:59` `translate.useBack: expected 'undefined' to be 'string'` | contract (4) |
| 1 | `noTimeLimit.test.ts:110` `expected '<script …' not to match /pane === 'cancelled'/` | the cancelled branch is removed |

The same run, per file: resultPane 12/61, resultPaneSettle 5/14, tokenize 8/17, sourceHistory 3/58, backTranslation 3/14, stopShortcut 3/3, selectAllShortcut 3/3, selectOnFocus 4/4, mountedStop 16/16, mountedTextAreas 10/10, mountedBackTranslationCopy 5/11, translateWindowContract 4/4, noTimeLimit 1/27.

**Valid RED checks I made:**
- **Tests that would pass before F were removed or merged.** Two `sourceHistory` pair tests (a step without a pair, redo cleared by a new change) passed only because a missing `pair` reads as none. I merged their checks into the mixed-history test, which is RED on the swap step's pair. The mounted drag-select test first asserts that focus selected all, so it is RED for the feature. The guard checks the brief needs, that Esc does nothing during IME composition or when idle, sit inside the Esc test, after its RED assertion. Likewise the commit check sits after the "wait ended" assertion in the auto-translate Stop test.
- **Every mounted test's setup passed before its failing assertion.** The seed request settles, both engines report, and the Cancel button and the per-engine Cancel are found, so the RED is the feature, not the harness. The `#133` clicks go through a helper that asserts the button exists, so none fails as a `TypeError`.
- **The rewritten pins that only loosen** (noTimeLimit :80-83, components/resultPaneSettle :15/:20/:25, restoredNotFailed :19-23, sourceUndo :375-391, swapWindow) **are green before F by design.** They are not new tests: they stop forbidding what this run must do.
- `translateProgress.test.ts:50-74` (two-argument `requestSettled`) is untouched and stays green. The record parameter defaults to none.

**Type check, for F:** `vitest` does not type-check. `pnpm check` and `tsc` will report the tests' calls to the new signatures (five-argument `statusDot`, `paneState`'s `cancelled`, `record`'s seventh argument, `undo(...).pair`) until F lands the contract above. After that they type-check without casts.

## Ready for F
**The RED is valid.** F may implement against these tests. Implementing the contract above and the brief turns all 77 green. The tests name no other private variable of the window.
