# Handoff-S: Phase 9 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head 531ec15; round 2, after the test-only rework)
**Issue:** #211 (stories #129, #132, #133, #170, #168, #163)
**Handoff-T reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-T-green.md (round 1 and the round 2 test-only section), with handoff-T-red.md
**Handoff-A reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-A.md (plan review, rounds 1 to 3) and handoff-A-dup.md (anti-duplication gate, PASS in both rounds)
**Handoff-F reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-F.md
**Operator-facing report:** none. No pixel diff was possible (see the visual-diff section), so no HTML report is written.

**Verdict: PASS.** My first round (f085e2f) returned a test-only REWORK with five findings. T made all five repairs and touched no production file. I re-checked each one against the code, re-ran the suite, and re-ran the four mutants that had survived on a copy: each now fails exactly the test written for it. I found no production defect in either round, and no production file has changed since F's commit (b44011d).

## A precondition
Confirmed. `handoff-A.md` (the up-front plan review) says BLOCK three times (rounds 1 to 3). The operator, André Angelantoni, overrode the three-block stop, and the override is journaled in `decisions.md`. Each BLOCK was resolved by amending the brief with A's own Notes for O, and I checked the code against each one in round 1:
- Round 1 (scope): `git diff 8e1027f..HEAD --name-only` lists only `frontend/**` and `docs/handoffs/0211-*` (re-checked this round: nothing else). No Go, Swift, `main.go`, `main_about.go`, `ScreenshotWindow.svelte`, `scripts/*` or `.github/*` file changed, and there is no `docs/adr`.
- Round 2 (cancel record): `CancelRecord` in `utils/resultPane.ts` is read by `statusDot`/`statusDots`, `paneState`, `allReported`/`requestSettled` and `offResult`. The window's `'cancelled'` pane branch, the cancelled-partial note and the `activeResult?.cancelled` read are gone.
- Round 3 (per-engine restore): `restoreEngine` is the one restore. `stopOutcome` restores only the engines that have not reported, restores the request-wide inputs only when none had reported, and `doTranslate` reuses it for the replace rule. History Use and Clear reset the record, `abandonRequest` does not, and `markStopped` re-runs the settle check.

`handoff-A-dup.md` (the later A gate, on the diff) returned PASS, and its round 2 confirms that the rework changed three test files only. So the A precondition holds for the implementation.

## T precondition
Confirmed. `handoff-T-green.md` reports "Blocking issues: None" and a round 2 pass: `bash scripts/test-unit.sh` exit 0, frontend 966 tests, `tsc` clean. I re-ran the frontend leg myself at HEAD under the process guard: **Test Files 88 passed, Tests 966 passed (966)**, and `tsc --noEmit` exit 0. This run changes no Go, Swift or script file (`git diff 8e1027f..HEAD --name-only`), so I did not repeat the Swift and Go legs of `scripts/test-unit.sh`.

## Visual-diff-tool precondition
Not applicable, and I ran no pixel diff. I did not downgrade to a cascade-only reading: there is nothing to diff against and no rendering path.
- Kai is a Wails desktop app. The webview exposes no served page to Playwright, and #138 records that every automation lane (accessibility, synthetic input, an HTTP bridge, a browser preview) is blocked on this stack. The operator's rule is also to work headless.
- There is no reference. The brief says "Wireframe: N/A", and there is no `handoff-D.md`, preview HTML or earlier baseline.
- `compare` is on the PATH, but the repo ships no Playwright (`frontend/package.json` has none).

The behaviour is covered by the real `TranslateWindow.svelte` mounted in jsdom (the #200 harness). What only a rendered app can show stays a hand check (see "Hand checks that stay open").

## Visual diff results
N/A (see above).

## Preview / spec sanity check
No source-of-truth defect, so no ADVISORY-HOLD. Two spots in the stories are looser than the brief, and F followed the brief:
- #170 section 2 says the count line sits "under each text area". The brief puts the source count in the source footer (under the field) and the result count in the result header (above the field). F did that. If the operator wants the result count under the result text, that is a placement change for U's walkthrough.
- #170 section 7 says "clicking Cancel shows a toast". The brief gives the toast to the request-level Stop only. F did that. A per-engine Stop restores the pane and the hollow dot, with no toast.

## Spec compliance

| Requirement | Checked how | Compliant |
|---|---|---|
| #129: a visible Stop while a request runs | The existing #109 Cancel (`{#if awaiting}` in the source footer, `onclick={stopRequest}`) and the per-engine Cancel (`onclick={() => cancelEngine(activeEngine)}`). No second button. | YES |
| #129: Esc stops it | `isStopShortcut` is asked in `onWindowKeydown`, after the IME guard, and only while `awaiting`. Tested: no effect during composition, none when idle. | YES |
| #129: the wait ends at once, no spinner left | `stopRequest` restores, then `abandonRequest` sets `awaiting` and `loading` to false. Tested with no backend payload. | YES |
| #129: the engine call is cancelled, not ignored | `abandonRequest` calls `CancelTranslate(requestId, '')`; the per-engine Stop calls `CancelTranslate(id, engine)`. Late events are dropped by the request-id filter. Mutants M34 and M35 (either call removed) each fail the suite. | YES |
| #129: no History row | A stopped automatic request is never committed (`commitAuto` cancelled, `requestId` cleared). Tested with `CommitAutoHistory` never called. The backend side is Go's. | YES (frontend) |
| #129: screenshot capture and OCR can be cancelled | Out of scope by the brief. The PR says `Refs #129`. | OUT OF SCOPE, follow-up |
| #132: Cmd+A selects all in both fields and leaves the value, Undo and pending auto-translate alone | `isSelectAllShortcut` plus `selectAllIn`. Mounted tests assert the selection, the value, one Undo step, and that the pending auto-translate still runs once at its own pause. | YES |
| #132: checked in the installed app, highlight visible | Not automatable (#138). | HAND CHECK, open |
| #133: button beside Copy-back; From field gets exactly the back-translation; clipboard and both selects unchanged | `back-translation-use` sits in the same row as Copy-back; `useBackAsSource` calls `setSource(text, 'program')`. Tested, including no clipboard write and nothing taught. | YES |
| #133: Undo restores the From text, Redo brings it back | Own undo step; tested. | YES |
| #133: auto-translate on translates as a paste; off starts nothing | `autoTranslateAfter(text, 'paste')`, the one helper for input, compositionend and this button. Tested both ways. | YES |
| #133: no button when the block is absent | The button is inside `{#if backShown}` and also needs `backMove !== null`. Tested for working, failed, empty and toggle off. | YES |
| #170 section 1: select all on focus, only the focusing click, not during IME | `onFieldFocus` selects; `keepSelectAllOnMouseUp` decides on the mouseup. Both fields. | YES |
| #170 section 2: counts after the 1 s pause, at once on a program change, linear, not persisted | `countText` on tokenize's rule; one `createAutoScheduler` at `DEFAULT_LIMITS.coalesceMs`. The restored session's count is now pinned (round 2, finding 3). | YES |
| #170 section 7: Stop keeps the previous result, shows a toast, no red text | One per-engine restore for both Stops; an engine that reported before the Stop keeps its result; the toast is `translate.cancelled`. The request-wide state rule is now pinned by a test that can fail (round 2, finding 1). | YES (toast on the request-level Stop only, as the brief says) |
| #170 section 11: undo after a swap restores text and languages | `sourceHistory` steps carry a pair; `applyUndo`/`applyRedo` apply it through `persistLangs`; no pair stack in the component; the variant store is never taught. | YES |
| #168 (a): count logic for CJK, emoji, combining marks | `tokenize.test.ts` "countText": CJK, kana, astral, flag, ZWJ, combining, CR LF. | YES |
| #168 (b): toolbar wiring in a walkthrough | Not automatable (#138). The count lines are in the existing footer and header, with no second toolbar. | HAND CHECK, open |
| #168: result pane Copy "given prominence" | Not changed: the existing header Copy stays. The brief says "extend", there is no wireframe, and prominence is a visual call. | OPEN, for the hand check |
| #163 / ADR-0001: cite it, no new time limit, a cancel never shows as a failure | `ADR-0001 (#163)` is cited in the window (`grep` finds it at the six places that follow it). No timer ends, fails or cancels a request; the count debounce is a display delay. A stopped engine reads as `'cancelled'`/`'result'`/`'idle'`, never failed, and a `cancelled` payload for an engine the window did not stop is recorded, not landed (now pinned, round 2, finding 4). | YES |

## Round 2: did T's rework close my five findings?

I read the diff `3297dbb..HEAD` over the three test files and then ran the mutants on a copy of `frontend/` in a `mktemp -d` (with a `trap`; the worktree is never written, and `git status` is clean after the run).

| Finding (round 1) | What T did | Verified |
|---|---|---|
| 1. The request-wide half of the "keeps what an engine reported" test could not fail | Split it: the per-engine test keeps its per-engine assertions only, and a new test in a fresh window (no `seed()`) lands `google` only, presses Stop, and asserts `requested` true, `requestedTo` `'en'`, Google Done, System Cancelled. The two vacuous assertions are gone from the old test, so the suite does not carry both. | M1 (`wide: snapOf(snap)`) now fails exactly that test. |
| 2. Nothing pinned that history Use abandons a running request | New "history Use while a request runs abandons it": backend told `(id, '')`, Stop button gone, restored entry shown, a late `apple` payload does not overwrite it. | M29 (history Use without `abandonRequest`) now fails exactly that test. |
| 3. The source count on a restored session was unpinned | New "shows the count of the restored source text as soon as the window opens" with a stored session before `start()`. | M27 (`countText("")` at start) now fails exactly that test. |
| 4. F's addition (an unsolicited `cancelled` payload) was untested | New "a cancelled payload for an engine the window did not stop is recorded". | M23 (drop `\|\| payload.cancelled`) now fails exactly that test. |
| 5. Dead `/cancelRequest/` pin in `sourceUndo.test.ts` | Now `/stopRequest\|abandonRequest/`. | Read: it can match a later `abandonRequest()` or `stopRequest()` inside `applyUndo`. |

Each of the four mutants failed one test of the suite. The other failure in every mutant run, `fontSize.test.ts` "the event name matches the Go side", is an artifact of my frontend-only copy (it reads `internal/events/events.go` two levels up) and it fails in the unmutated copy too. In the real tree the suite is 966 of 966.

Beyond T's four, I ran seven more mutants on the same copy, to check the rest of the Stop path: M32 (no toast), M34 (no backend cancel on Stop), M35 (no backend cancel on the per-engine Stop), M36 (a stopped engine is not restored), M40 (the Stop does not end the wait), M42 (a stopped engine is not entered in the record). All six fail the suite, with three to eight tests each. M41 (drop the `if (!awaiting) return` guard in `stopRequest`) survives, and I judge it an equivalent mutant: the only two callers already guard it (the Stop button exists only inside `{#if awaiting}`, and Esc checks `awaiting` first), so the guard in `stopRequest` is defensive and no input reaches it.

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | Frontend only. Every changed signature takes an optional trailing argument that defaults to the old behaviour; `ScreenshotWindow.svelte` and `translateProgress.test.ts:50-74` still compile and pass. |
| Error handling | PASS | A late payload after a Stop, a Stop before `TranslateMulti` returns, a stop with nothing to restore, and `CancelTranslate` rejections (`reportCancelFailure`) are all handled and tested. |
| UI/UX match to spec | PASS (hand check open) | No wireframe, so no pixel judgement. The placement notes above stand. |
| Accessibility | PASS | The new button has `aria-label` and `title`; the count lines are plain text; no `onkeydown` on a textarea. The pre-existing svelte a11y warning on the divider (`TranslateWindow.svelte:2272`) is unchanged. |
| Architecture gate | PASS | A-dup PASS in both rounds; see the A precondition. |
| Code organization | PASS | Pure rules in `utils/`, wiring in the component; one `abandonRequest`, one `autoTranslateAfter`. No TODO, FIXME, `console.` debug call or commented-out code in the added production lines (the one `console.error` is the existing error path, with an i18n key). A-dup's two warns (a repeated lazy-init line in `tokenize.ts`, the small `snapOf` copy) are not worth a round. |
| Security | N/A | No input surface, secret or schema touched. |
| Performance | PASS | `countText` is two linear walks over one reused `Intl.Segmenter`; the 100,000-character test measures about 40 ms against a 1 s bound. |
| Visual regression | N/A | No Playwright suite and no reference (see above). |
| Naming consistency | PASS | New helpers follow `utils/<name>.ts` and the `settingsShortcut.ts` pattern. i18n keys `translate.useBack` and `translate.counts` match the namespace. |
| Test quality (`testing/test-quality.md` §7) | PASS | Round 1's gaps are closed and proven by mutation (above). Each new test names one behaviour and fails in isolation for the right reason: each of M1, M23, M27 and M29 fails exactly its own test, and no other. Tier is the cheapest sufficient (pure rules at unit, wiring mounted, source contracts only for the ADR citation, key placement and the brief's listed pins). Proportionality: 81 new or rewritten tests for six stories, tiered. I found no duplicate-signal sibling to delete: the old request-wide assertions that could not fail were removed in the same edit that added the test that can. Prettier is clean on the three reworked files. |

## Scope check
- Delivered: all of the brief's In scope list. No file outside the declared area changed (`git diff 8e1027f..HEAD --name-only` is `frontend/**` plus handoffs).
- Beyond the brief, justified and disclosed by F: `offResult` records an unsolicited `cancelled` payload (now pinned), and `onWindowFocusOut` keeps a selection when the focus returns with the window (a hand check).
- Not delivered, by the brief: screenshot and OCR cancel, a Stop for the grammar correction, and the 30 s backend timeouts. The PR says `Refs #129`.
- Not covered by the brief's out-of-scope list, found by me in round 1: **Esc does not stop a context retranslation or a back-translation.** The context chat has its own visible Cancel (`oncancel={cancelContext}`); the back-translation has no Stop control at all while it works. Both go in the follow-up issue.

## Hand checks that stay open (for U, the operator and the PR body)
Automated walkthroughs are infeasible on this stack (#138), so these go on the PR as owner checks:
1. **#132, Cmd+A highlight in the installed app.** The PR says `Refs #132`, not `Closes`, until this is done.
2. **The window-return guard (`onWindowFocusOut`).** It assumes WebKit reports `document.hasFocus()` as false during the focusout that a window deactivation causes. No test can show it (M31 survives for that reason, and F and T said so). Check: put the caret mid-text, switch apps and back, and the caret must stay. One edge: if the user comes back by clicking a different element, `returningFocus` is not cleared, and the next click into the source field will not select all once.
3. **#168 (b) and #170 layout:** the source count in the footer, the result count beside the "Result" label (it truncates in a narrow pane), whether the header Copy needs more prominence, and the Stop button, Esc and the toast on a live translation.

## Verdict

PASS — all acceptance criteria that can be checked without a rendered app are met and pinned by a test that can fail, the implementation matches the brief and the stories, and the quality is acceptable. Ready for O to commit. #132, #168 (b) and the visual part of #170 are owner hand checks and stay open on the PR.

## Advisory notes (for O, at the pull request)
- **PR body:** `Closes #133`, `Closes #170`, `Closes #168`, `Closes #163`, `Refs #129` (with the follow-up issue's number), `Refs #132` (until the hand check), `Refs #198`. The brief also lists `Closes #132`; it says to use `Refs #132` instead if the installed-app check is not done before merge, and it is not done. #168 (b) and the visual parts of #170 are hand checks too; if the operator wants them confirmed before merge, use `Refs` for those as well.
- **The follow-up issue still does not exist.** The brief says the run opens one. I listed the open issues (they stop at #221) and none covers it. Open it before the PR so `Refs #129` can name it. Its list: screenshot capture and OCR cancel; a Stop for the grammar correction (`CorrectSource` has no request id); removing the fixed 30 s backend timeouts; and the two gaps above (Esc and a visible Stop for the back-translation, Esc for the context retranslation).
- **CHANGELOG.** `CHANGELOG.md` says to add a line under `[Unreleased]` when a change merges. This run adds none, and `scripts/changelog-check.sh` is a release-checklist step, not a CI check, so it does not block. A line for the Stop and Esc, Cmd+A, the counts, undo after a swap and the use-as-source button would cover it.
- **Clear is still guarded only by a regex over the source** (`resultPaneSettle.test.ts`; M28 in round 1). A mounted "Clear while a request runs" case beside the new history Use test would replace the dependence on the helper's name. It was optional in round 1 and T chose not to add it, which is acceptable: the regex does fail if Clear stops calling `abandonRequest`.
- **Type checking of the component.** `svelte-check` cannot run here (it needs TypeScript 6 beside TypeScript 7). `tsc --noEmit` does not read `.svelte` files and the vite build strips types, so no tool in this environment type-checks `TranslateWindow.svelte`'s script. This predates the run (the same holds on master) and deserves its own chore.
- A retained session from before this run can hold a `cancelled: true` entry (`translateSession.ts` still validates it). It now restores as the idle or result pane with a plain dot, not the hollow ring. Harmless, and A already hedged it.
- The 100,000-character count test is a wall-clock bound (1 s against about 40 ms measured). The margin is large, so I do not call it flaky. It is the only such test in the diff.
