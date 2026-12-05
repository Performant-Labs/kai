# Handoff-S: Phase 9 - Run A: translate window (#129, #132, #133, #170, #168, ADR #163)

**Date:** 2026-12-04
**Branch:** issue-0211-run-a-translate-window (head 46709bc)
**Issue:** #211 (stories #129, #132, #133, #170, #168, #163)
**Handoff-T reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-T-green.md (with handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-A.md (plan review, round 3) and handoff-A-dup.md (anti-duplication gate, PASS)
**Handoff-F reviewed:** docs/handoffs/0211-run-a-translate-window/handoff-F.md
**Operator-facing report:** none. No pixel diff was possible (see the visual-diff section), so no HTML report is written.

**Verdict: REWORK, test-only.** The production code matches the brief and the stories. I found no production defect. The suite, though, does not trip on four real regressions in behaviour this run changed. I proved each one by mutating a copy of the frontend and by writing a probe test that passes on the real code and fails on the mutant. No `src/` change is required: T adds or sharpens four tests and one stale pin.

## A precondition
Confirmed, with one thing to read. `handoff-A.md` (the up-front plan review) says BLOCK, three times (rounds 1 to 3). The operator, André Angelantoni, overrode the three-block stop, and the override is journaled in `decisions.md`. Each BLOCK was resolved by amending the brief with A's own Notes for O. I did not take that on trust. I checked every BLOCK finding against the code:
- Round 1 (scope): `git diff 8e1027f..HEAD --name-only` lists only `frontend/**` and `docs/handoffs/0211-*`. No Go, Swift, `main.go`, `main_about.go`, `ScreenshotWindow.svelte`, `scripts/*` or `.github/*` file changed, and there is no `docs/adr`.
- Round 2 (cancel record): `CancelRecord` in `utils/resultPane.ts` is read by `statusDot`/`statusDots`, `paneState`, `allReported`/`requestSettled` and `offResult`. The window's `'cancelled'` pane branch, the cancelled-partial note and the `activeResult?.cancelled` read are gone.
- Round 3 (per-engine restore): `restoreEngine` is the one restore. `stopOutcome` restores only the engines that have not reported, restores the request-wide inputs only when none had reported, and `doTranslate` reuses it for the replace rule. History Use and Clear reset the record, `abandonRequest` does not, and `markStopped` re-runs the settle check.
`handoff-A-dup.md` (the later A gate, on the diff) returned PASS. So the A precondition holds for the implementation.

## T precondition
Confirmed. `handoff-T-green.md` reports "Blocking issues: None". I re-ran the frontend suite at HEAD under the process guard: **88 files, 962 tests, all passed**, and `tsc --noEmit` exit 0. T reported `bash scripts/test-unit.sh` at exit 0 (Go, frontend and release scripts); this run changes no Go or script file, so I did not repeat the Swift and Go legs.

## Visual-diff-tool precondition
Not applicable, and I ran no pixel diff. I did not downgrade to a cascade-only reading: there is nothing to diff against, and no rendering path exists.
- Kai is a Wails desktop app. The webview exposes no served page to Playwright, and #138 records that every automation lane (accessibility, synthetic input, an HTTP bridge, a browser preview) is blocked on this stack. The operator rule is also to work headless.
- There is no reference. The brief says "Wireframe: N/A", and there is no `handoff-D.md`, preview HTML or earlier baseline.
- `compare` is on the PATH, but the repo ships no Playwright (`frontend/package.json` has none).

The behaviour is covered by the real `TranslateWindow.svelte` mounted in jsdom (the #200 harness). What only a rendered app can show stays a hand check (see "Hand checks that stay open"). Because no render exists, no HTML report is written.

## Visual diff results
N/A (see above).

## Preview / spec sanity check
No source-of-truth defect, so no ADVISORY-HOLD. Two spots in the stories are looser than the brief and F followed the brief:
- #170 section 2 says the count line sits "under each text area". The brief puts the source count in the source footer (under the field) and the result count in the result header (above the field). F did that. If the operator wants the result count under the result text, that is a placement change for U's walkthrough.
- #170 section 7 says "clicking Cancel shows a toast". The brief gives the toast to the request-level Stop only. F did that. A per-engine Stop restores the pane and the hollow dot, with no toast.

## Spec compliance

| Requirement | Checked how | Compliant |
|---|---|---|
| #129: a visible Stop while a request runs | The existing #109 Cancel (`{#if awaiting}` in the source footer) now calls `stopRequest`; the per-engine Cancel calls `cancelEngine`. No second button. `mountedStop.test.ts` finds both controls. | YES |
| #129: Esc stops it | `isStopShortcut` is asked in `onWindowKeydown`, after the IME guard, and only while `awaiting`. Tested: no effect during composition, none when idle, none on a second Esc. | YES |
| #129: the wait ends at once, no spinner left | `stopRequest` restores, then `abandonRequest` sets `awaiting`/`loading` false. Tested with no backend payload (button gone, loading bar gone, Translate enabled). | YES |
| #129: the engine call is cancelled, not ignored | `abandonRequest` calls `CancelTranslate(requestId, '')`; the per-engine Stop calls `CancelTranslate(id, engine)`. Tested for both. The late events are dropped by the request-id filter. | YES |
| #129: no History row | A stopped automatic request is never committed (`commitAuto` cancelled, `requestId` cleared; tested with `CommitAutoHistory` never called). The backend side is Go's. | YES (frontend) |
| #129: screenshot capture and OCR can be cancelled | Out of scope by the brief. The PR says `Refs #129`. | OUT OF SCOPE, follow-up |
| #132: Cmd+A selects all in both fields and leaves the value, Undo and pending auto-translate alone | `isSelectAllShortcut` plus `selectAllIn` (source by `bind:this`, result by `data-field`). Mounted tests assert the selection, value, one Undo, and that the pending auto-translate runs once at its own pause. | YES |
| #132: checked in the installed app, highlight visible | Not automatable (#138). | HAND CHECK, open |
| #133: button beside Copy-back; From field gets exactly the back-translation; clipboard and both selects unchanged | `back-translation-use` is in the same row as Copy-back; `useBackAsSource` calls `setSource(text, 'program')`. Tested, including no clipboard write, no toast, nothing saved or taught. | YES |
| #133: Undo restores the From text, Redo brings it back | Own undo step; tested. | YES |
| #133: auto-translate on translates as a paste; off starts nothing | `autoTranslateAfter(text, 'paste')`, the one helper for input, compositionend and this button. Tested both ways. | YES |
| #133: no button when the block is absent (off, working, failed, empty, stale) | The button is inside `{#if backShown}` and also needs `backMove !== null`. Tested for working, failed or empty, and toggle off. | YES |
| #170 section 1: select all on focus, only the focusing click, not during IME | `onFieldFocus` selects; `keepSelectAllOnMouseUp` decides on the mouseup. Tested: focus, focusing click keeps it, later click is normal, drag-select is left alone. Both fields. | YES |
| #170 section 2: counts after the 1 s pause, at once on a program change, linear, not persisted | `countText` on tokenize's rule; one `createAutoScheduler` at `DEFAULT_LIMITS.coalesceMs`; every other write goes through `setSource`/undo/redo and recounts at once. 100,000-character test. Nothing is added to the session. | YES |
| #170 section 7: Stop keeps the previous result, shows a toast, no red text | One per-engine restore for both Stops; the engine that reported before the Stop keeps its result; the toast is `translate.cancelled`. Tested at both levels, the replace rule included. | YES (toast on the request-level Stop only, as the brief says) |
| #170 section 11: undo after a swap restores text and languages | `sourceHistory` steps carry a pair; `applyUndo`/`applyRedo` apply it through `persistLangs`; no pair stack in the component; the variant store is never taught. Tested at both tiers. | YES |
| #168 (a): count logic for CJK, emoji, combining marks | `tokenize.test.ts` "countText": CJK, kana, astral, flag, ZWJ, combining, CR LF. | YES |
| #168 (b): toolbar wiring verified in a walkthrough | Not automatable (#138). The count lines are in the existing footer and header, with no second toolbar. | HAND CHECK, open |
| #168: result pane Copy "given prominence" | Not changed: the existing header Copy stays as it is. The brief says "extend", there is no wireframe, and prominence is a visual call. | OPEN, for the hand check |
| #163 / ADR-0001: cite it, no new time limit, a cancel never shows as a failure | `ADR-0001 (#163)` is cited in the window and pinned. No timer ends, fails or cancels a request; the count debounce is a display delay. A stopped engine reads as `'cancelled'`/`'result'`/`'idle'`, never failed, and a `cancelled` payload for an engine the window did not stop is recorded, not landed. | YES |

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | Frontend only. Every changed signature takes an optional trailing argument that defaults to the old behaviour; `ScreenshotWindow.svelte` and `translateProgress.test.ts:50-74` still compile and pass. |
| Error handling | PASS | A late payload after a Stop, a Stop before `TranslateMulti` returns, a stop with nothing to restore, and `CancelTranslate` rejections (`reportCancelFailure`) are all handled. |
| UI/UX match to spec | PASS (hand check open) | No wireframe, so no pixel judgement. The placement notes above stand. |
| Accessibility | PASS | The new button has `aria-label` and `title`; the count lines are plain text; no `onkeydown` on a textarea. A pre-existing svelte a11y warning on the divider is unchanged. |
| Architecture gate | PASS | A-dup PASS; see the A precondition. |
| Code organization | PASS | Pure rules in `utils/`, wiring in the component; one `abandonRequest`, one `autoTranslateAfter`. A-dup's two warns (a repeated lazy-init line in `tokenize.ts`, the small `snapOf` copy) are not worth a round. |
| Security | N/A | No input surface, secret or schema touched. |
| Performance | PASS | `countText` is two linear walks; one `Intl.Segmenter` is reused; a 100,000-character text is counted in tens of milliseconds. |
| Visual regression | N/A | No Playwright suite and no reference (see above). |
| Naming consistency | PASS | New helpers follow `utils/<name>.ts` and the `settingsShortcut.ts` pattern. i18n keys `translate.useBack` and `translate.counts` match the namespace. |
| Test quality (`testing/test-quality.md` §7) | FAIL | Four gaps proven by mutation, plus a dead pin. See below. |

## Test-quality audit (`testing/test-quality.md` §7)

I did not take T's mutation checks on trust. T mutated two things. I ran 17 mutations on a copy of `frontend/` in `$TMPDIR` (a `mktemp -d` with a `trap`; the worktree is never written, and `git status` is clean after every run). For each survivor I wrote a probe test and ran it against the real code and against the mutant.

| Mutation (on the component copy) | Result |
|---|---|
| M1 a request-level Stop always restores the request-wide inputs (`wide: snapOf(snap)`) | **SURVIVES** (finding 1) |
| M2 a late payload of a stopped engine lands | caught (`mountedStop` per-engine) |
| M3 `markStopped` does not re-run the settle check | caught |
| M4 history Use keeps the cancel record | caught |
| M5 `abandonRequest` does not clear `commitAuto`/`autoCommit` | survives, and it is an equivalent mutant: `requestId = ''` already makes `commitStillValid` false, so no commit can happen. No finding. |
| M6 the replace rule snapshots the raw, half-filled results | caught |
| M7 the mouseup ignores the focusing-click flag | caught |
| M8 the count updates per keystroke | caught |
| M9 use-as-source recorded as typing | caught |
| M10 Esc ignores the IME-composition guard | caught |
| M23 a `cancelled` payload for an engine the window did not stop is not recorded (F's addition) | **SURVIVES** (finding 4) |
| M27 the initial source count ignores a restored session's text | **SURVIVES** (finding 3) |
| M28 Clear no longer calls `abandonRequest` | caught only by the source-contract regex in `resultPaneSettle.test.ts` |
| M29 history Use no longer calls `abandonRequest` | **SURVIVES** (finding 2) |
| M30 use-as-source keeps the old correction | survives; T said so on purpose (a correction round cannot be faked cheaply). I read the code: `correction = null` is there. No finding. |
| M31 the window-return focus guard is removed | survives; no jsdom test can show it (F and T said so). Hand check. |

### Findings (all test-only; none needs a production change)

1. **`mountedStop.test.ts`, "keeps what an engine reported before the Stop, and the request-wide state stays the new one" (about :257-275).** Its request-wide half cannot fail. The seed request leaves `requested: true` and `requestedTo: 'en'`, and so does the new request, so restoring the snapshot gives the same two values (M1 survives). The rule it names is A's round-3 BLOCK item: the request-wide inputs come back only when no engine had reported. Make the assertion distinguishing: run the case in a fresh window (no `seed()`), land `google` only, press Stop, and assert `session().requested` is `true`, `requestedTo` is `'en'`, Google's dot is Done and System's is Cancelled. A restore here would persist `requested: false` and `requestedTo: ''` beside a visible result. Probe, which passes on the real code and fails on M1 with `expected false to be true`:

        it('the request-wide state stays the new one when an engine reported (nothing to restore it from)', async () => {
          await start();
          await fill('Primer texto');
          await land('google', 'G1');
          await click(stopBtn());
          const s = session();
          expect(s.results.google?.result).toBe('G1');
          expect(s.requested).toBe(true);
          expect(s.requestedTo).toBe('en');
          expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineDone}`);
          expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
        });

   Either add it or fold its assertions into the existing test in place of the two vacuous ones (`s.requested`, `s.requestedTo`), so the suite does not carry both.

2. **`mountedStop.test.ts`: nothing pins that history Use abandons a running request.** The brief requires one abandon helper called from Stop, Clear and history Use. M29 (history Use without `abandonRequest`) leaves all 962 tests green, so a history Use during a running request could leave the wait open and let the old request's late payload overwrite the restored entry. The "history Use forgets it" test runs after the request has settled. Probe, which passes on the real code and fails on M29 at `expect(h.cancel).toHaveBeenCalledWith(id, '')`:

        it('history Use while a request runs abandons it: the backend is told, the wait ends, and a late payload cannot overwrite the restored entry', async () => {
          await start();
          await seed();
          await fill('Segundo texto');
          const id = lastReq().request_id;
          h.fire('kai:history:use', { text: 'Texto guardado', result: 'Saved text', from_lang: 'es', to_lang: 'en', engine: 'apple' });
          await flush();
          expect(h.cancel).toHaveBeenCalledWith(id, '');
          expect(stopBtn()).toBeNull();
          expect(resultText()).toBe('Saved text');
          h.fire('kai:translate:result', { engine: 'apple', request_id: id, result: 'late', from: 'es', to: 'en' });
          await flush();
          expect(resultText()).toBe('Saved text');
        });

   Clear is guarded today only by a regex over the source (M28). A mounted Clear-while-running case next to this one would replace that dependence on the helper's name; add it if it is cheap, and it is not required.

3. **`mountedTextAreas.test.ts`: the source count line is never checked on a restored session.** `sourceCounts` starts from `countText(restored.input)`. M27 (start from `countText('')`) survives, which would show `0 characters · 0 words` over restored text until the first edit. Add a test that sets `kai:translate:session` with an input before `start()` and asserts `countLine('source')`. Probe, which passes on the real code and fails on M27:

        it('shows the count of the restored source text as soon as the window opens', async () => {
          localStorage.setItem('kai:translate:session', JSON.stringify({
            input: 'Hello world',
            results: { google: { engine: 'google', result: 'Hola mundo' } },
            requestedTo: 'es',
            requested: true,
          }));
          await start();
          expect(source().value).toBe('Hello world');
          expect(countLine('source')).toBe('11 characters · 2 words');
        });

4. **`mountedStop.test.ts`: F's own addition is untested.** `offResult` records a `cancelled` payload for an engine the window did not stop (F's Design decisions; the brief does not spell it out). It follows ADR-0001 ("a cancel never shows as a failure") and keeps removed pane code from leaving such a payload to read as failed, so I keep it. M23 (drop `|| payload.cancelled`) leaves the suite green. Pin it. Probe, which passes on the real code and fails on M23 at `expected 'parte uno' to be 'A0'`:

        it('a cancelled payload for an engine the window did not stop is recorded: it never lands and never reads as failed', async () => {
          await start();
          await seed();
          await fill('Segundo texto');
          await land('apple', 'parte uno', { cancelled: true });
          expect(resultText()).toBe('A0');
          expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
          expect(target.textContent).not.toContain(en.translate.failed);
        });

5. **`sourceUndo.test.ts`, "`applyUndo`/`applyRedo` restore the text (and a swap step's pair) and nothing else": a dead pattern.** The forbidden list still has `/cancelRequest/`, but `cancelRequest()` no longer exists (the run replaced it with `stopRequest` and `abandonRequest`). That entry can never match, so a later `abandonRequest()` or `stopRequest()` call inside `applyUndo` would pass this pin. Replace `/cancelRequest/` with `/stopRequest|abandonRequest/`.

### Advisory (non-blocking, T may fold into the same pass)
- Leftover RED scaffolding makes the new tests noisier than they need to be: namespace imports (`import * as pane`, `import * as tok`) and `typeof f === 'function'` guards whose only job was to make a missing export a named assertion. Direct imports now do the same work. `fnBody`/`withCallees` are copied between `resultPaneSettle.test.ts` and `restoredNotFailed.test.ts`.
- The two `translate.counts` / `translate.useBack` catalog checks overlap `tsc` for the keys (the catalogs are typed `Dict`); only the placeholder and wording checks add signal.
- The 100,000-character count test is a wall-clock bound (1 s against about 40 ms measured). The margin is large, so I do not call it flaky. It is the only such test in the diff.
- Proportionality: 77 new or rewritten tests for six stories, tiered (pure rules at unit, wiring mounted, source contracts only for the ADR citation, key placement and the brief's listed pins). I found no duplicate-signal sibling to delete. The additions above raise the count by four; finding 1 can be folded in place and finding 5 is an edit.

## Scope check
- Delivered: all of the brief's In scope list. No file outside the declared area changed (`git diff --name-only` is `frontend/**` plus handoffs).
- Beyond the brief, justified and disclosed by F: `offResult` records an unsolicited `cancelled` payload (finding 4 asks for its test), and `onWindowFocusOut` keeps a selection when the focus returns with the window.
- Not delivered, by the brief: screenshot and OCR cancel, a Stop for the grammar correction, and the 30 s backend timeouts. The PR says `Refs #129`.
- Not covered by the brief's out-of-scope list, found by me: **Esc does not stop a context retranslation or a back-translation.** The context chat has its own visible Cancel (`oncancel={cancelContext}`); the back-translation has no Stop control at all while it works. Add both to the follow-up issue.

## Hand checks that stay open (for U, the operator and the PR body)
Automated walkthroughs are infeasible on this stack (#138), so these go on the PR as owner checks:
1. **#132, Cmd+A highlight in the installed app.** The PR says `Refs #132`, not `Closes`, until this is done.
2. **The window-return guard (`onWindowFocusOut`).** It assumes WebKit reports `document.hasFocus()` as false during the focusout that a window deactivation causes. WebKit's focus controller sets its focused flag before it dispatches the blur events, so I expect it to hold, but no test can show it. Check: put the caret mid-text, switch apps and back, and the caret must stay. One edge: if the user comes back by clicking a different element, `returningFocus` is not cleared, and the next click into the source field will not select all once.
3. **#168 (b) and #170 layout:** the source count in the footer, the result count beside the "Result" label (it truncates in a narrow pane), whether the header Copy needs more prominence, and the Stop button, Esc and the toast on a live translation.

## Verdict

REWORK, test-only. Required before commit:
1. `frontend/src/components/mountedStop.test.ts`: make the request-wide assertions distinguishing (finding 1).
2. `frontend/src/components/mountedStop.test.ts`: add the history-Use-abandons test (finding 2).
3. `frontend/src/components/mountedTextAreas.test.ts`: add the restored-session count test (finding 3).
4. `frontend/src/components/mountedStop.test.ts`: add the unsolicited-cancelled-payload test (finding 4).
5. `frontend/src/components/sourceUndo.test.ts`: replace the dead `/cancelRequest/` pin (finding 5).

TEST-ONLY: no `src/` change is required, and F should not act. After T's pass, re-run `bash scripts/test-unit.sh` and each of M1, M23, M27 and M29 on a copy; each must fail the suite.

## Advisory notes (for O, at the pull request)
- **PR body:** `Closes #133`, `Closes #170`, `Closes #168`, `Closes #163`, `Refs #129`, `Refs #132` (until the hand check), `Refs #198`. #168 (b) and the visual parts of #170 are hand checks too; if the operator wants them confirmed before merge, use `Refs` for those as well.
- **The follow-up issue does not exist yet.** The brief says the run opens one. The open issues stop at #221 and none covers it. Open it before the PR so `Refs #129` can name it. Its list: screenshot capture and OCR cancel; a Stop for the grammar correction (`CorrectSource` has no request id); removing the fixed 30 s backend timeouts; and the two gaps above (Esc and a visible Stop for the back-translation, Esc for the context retranslation).
- **CHANGELOG.** `CHANGELOG.md` says to add a line under `[Unreleased]` when a change merges. This run adds none, and `scripts/changelog-check.sh` is a release-checklist step, not a CI check, so it does not block. A line for the Stop and Esc, Cmd+A, the counts, undo after a swap and the use-as-source button would cover it.
- **Type checking of the component.** `svelte-check` cannot run here (it needs TypeScript 6 beside TypeScript 7; I tried `--tsgo`). `tsc --noEmit` does not read `.svelte` files and the vite build strips types, so no tool in this environment type-checks `TranslateWindow.svelte`'s script. This predates the run (the same holds on master). It deserves its own chore.
- A retained session from before this run can hold a `cancelled: true` entry (`translateSession.ts` still validates it). It now restores as the idle or result pane with a plain dot, not the hollow ring. Harmless, and A already hedged it.
