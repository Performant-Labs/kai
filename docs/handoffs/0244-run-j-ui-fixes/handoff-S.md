# Handoff-S: Phase 10 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Issue:** #244 (stories #240, #241; epic #243)
**Brief / spec:** docs/handoffs/0244-run-j-ui-fixes/brief.md, and the issue bodies of #240, #241 and #244 (read with `gh`; they match the brief's criteria)
**Handoff-T reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-A.md (plan) and handoff-A-dup.md (diff)
**Handoff-F reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-F.md
**Also read:** handoff-D.md and wireframe.html, handoff-U.md, evidence.md, decisions.md
**Operator-facing report:** none. This is not a visual audit (see the visual-diff section), so no HTML report is written.

## A precondition
Confirmed. handoff-A.md (up-front plan review) returned PASS with no block findings and 7 warnings; handoff-A-dup.md (the diff, `ca701d6..827e838`) returned PASS with six info findings and no parallel path.

## T precondition
Confirmed. handoff-T-green.md reports no blocking issues: `bash scripts/test-unit.sh` exit 0, frontend 89 files / 988 tests. T also reverted the two production files to the pre-F state and saw exactly the 8 RED tests fail again, so the new tests pin the behavior. U (handoff-U.md, Phase 8) also returned PASS with no findings. I re-ran the two audited test files at HEAD, under the build environment and the process guard: `Test Files 2 passed (2), Tests 91 passed (91)`, and `git status` stayed clean.

## Visual-diff-tool precondition
Not applicable, and I ran no pixel diff. I did not fall back to reading the cascade: there is no layout to read and no reference to diff against. The reasons, all checked:
- **No visual delta.** The diff changes no markup, class or style. In `HistoryList.svelte` it changes event-handler attributes and script (`onclick={rowButton(...)}`, two handlers, one flag). In `resultPane.ts` it changes one pure function that picks a dot's state. The dot's red and grey looks already exist and are not edited.
- **No reference to diff.** The only HTML reference is D's `wireframe.html`. It is a behavior and rule diagram (D's handoff: "no new screen, control or string", and D did not render it). Pixel-diffing the live History window against it would measure the wireframe's own drawing, not this change. The project ships no Playwright suite and no baseline (`frontend/` has no `playwright` or `@playwright` package). `compare` is on the PATH.
- **Rendered verification exists and I rely on it.** U drove the real pages (History window, Settings > History by tab click and by hard load, Translate window) in headless Chromium through the Wails server-mode build, with throwaway rows, at 180, 60 and 0 ms gaps, and at 360 px. U reports 70 passing checks, a clean console, and no horizontal overflow at 360 px. I did not re-render. U's screenshot files are no longer on disk (the run's e2e artifact folder holds only its run record), so I read U's written record, not its images.
- **Session tooling.** The `mcp__Claude_in_Chrome__*` tools are not in my tool list. With no markup or style delta and no reference, that gap does not block this audit. The operator's standing rule is also to work headless and not open or capture the desktop.
- This is the same call S made on #131 (run B, `0214-run-b-history`), which added event handlers to this same component with no markup change.

If O wants a before/after pixel baseline of the History window anyway, the expected delta is zero. I did not run one.

## Visual diff results
Not run (see above). No diff PNGs, no composites, no HTML report.

## Spec compliance

### #240: History row double-click
| Requirement (brief) | What I checked | Compliant |
|---|---|---|
| A double-click that begins on any row button (Use, Copy, Delete, Show more) never uses the row, wherever the second press lands | `HistoryList.svelte:208-236`: `onRowMousedown` records on every first press (`detail < 2`) whether it began inside a button (`pressBeganOnButton`, one component-level plain `let`); `onRowDblclick` reads and clears it, then returns without `use()`. One flag for the whole list is correct, because Delete removes the row the double-click began on. Render tests 609-628 (four buttons, second press on the text of the row now at the pointer) and U's live runs. | YES |
| A double-click on Delete deletes exactly one row; the second press (`detail >= 2`) must not act as a fresh click on another row's Delete | `rowButton` (243-249) calls `stopPropagation()` first, then returns when `e.detail >= 2`. All four row buttons use it (lines 496, 504, 511, 541). Test 573 uses the walkthrough's list `long, E, D, C, B, A`: `DeleteHistory` called exactly `[[3]]`, rows `[6,5,4,2,1]`, no row selected, no Use. U: C's Delete at 180/60/0 ms in three surfaces gives `long, E, D, B, A` and DB count 5. | YES |
| A single click on every button works as now, including Enter and keyboard activation (`detail` 0) | `rowButton` runs the action for `detail` 0 and 1. The existing `.click()` tests (`detail` 0) are unchanged and pass. U checked Enter and Space on Use, Show more and Delete with no row selected: each acts once, both surfaces. | YES |
| Tests: render tests on the #217 harness, with the real sequence (press with `detail: 1`, layout changes, second press with `detail: 2` on what is now under the pointer, then `dblclick`) | `shiftedDoubleClick` (historyListScreen.test.ts:554-571) does exactly that, and it re-queries the element after `flush()`. The tests mount the real `HistoryScreen` and `HistoryList` with only the Wails boundary mocked. | YES |
| Keep the existing tests (text/time double-click uses the row, single click only selects, Copy's double-click never uses the row) | Unchanged and green. The one touched line (452) is a quote-style change by prettier, in the test name only. | YES |
| Changelog: a Bug Fixes line for #240 | `CHANGELOG.md:13`, under the existing `### Bug Fixes` heading (line 12). | YES |
| Changelog: a line correcting the 0.7.0 activity-log entry; `[0.7.0]` left as it is | `CHANGELOG.md:15`. I checked it against `internal/translate/activity_log.go:28-31` ("a request the user asked for logs at Info. An automatic request ... logs its request, result and in-flight history lines at Debug, and only its settled commit or drop at Info"). The line says the same. The `[0.7.0]` section is not in the diff. | YES |

### #241: a failed engine's dot says Translating…
| Requirement (brief) | What I checked | Compliant |
|---|---|---|
| Each engine's dot and tooltip shows that engine's own state once it reports, while others still run; an entry with `error` is `failed` | `resultPane.ts:274`: `if (loading && !results[engine]) return 'pending'`. An entry with no result falls through to `requested ? 'failed' : 'idle'`. The tooltip needs no change: `dotLabel` and `dotFailure` in `TranslateWindow.svelte` are already keyed on `st === 'failed'`. U saw `Google · Google is rate-limiting requests; try again shortly` (red) while `System · Translating…` stayed grey, with a real failure and with a stubbed one. | YES |
| The order otherwise stays: cancelled, done, pending, failed, idle | The function body keeps that order. Guards at resultPane.test.ts:590 (cancelled first) and 595 (the #81 idle rule) pin it. | YES |
| `resultPane.test.ts` covers it with two engines, one failed and one pending | Test at line 568. | YES |
| Sweep every caller of `statusDot`/`statusDots` and any other place that derives "Translating…" from the request-level `loading` | I re-ran the sweep myself, not only from F's list. `statusDot` has one caller (`statusDots`), and `statusDots` has one (`TranslateWindow.svelte:844`). The label strings are built in `dotLabel` (893-906) from the state `statusDot` returns. `paneState` already reads entry presence. The Translate button's "Translating" label (2296) and the request Stop (2278) describe the request, on purpose. `ScreenshotWindow.svelte:636`'s spinner shows only before any engine has reported, and its pending cards (`pendingEngines`) are already per engine. The marquee tick at 790 is an animation timer, not a state. | YES |

Note on wording: the brief says "an entry with `error` set is `failed`". The implementation uses entry presence, which is a superset: an entry with an empty result and no error also reads failed while loading. That is the rule `paneState` and `allReported` already use, it was the choice A (warning 2) asked for, and it keeps the dot and the pane from disagreeing. It is within the brief's intent, so I do not count it as a deviation.

### Files and scope
Changed files, from `git diff ca701d6..HEAD`: `HistoryList.svelte`, `historyListScreen.test.ts`, `resultPane.ts`, `resultPane.test.ts`, `CHANGELOG.md`, and this run's handoff directory. All are on the brief's "In" list. Nothing from the "Out" list changed: no `frontend/package.json` or lockfile, no Go, no `TranslateWindow.svelte`, no `ScreenshotWindow.svelte` (both are run K's area). `git status` is clean.

## Test-quality audit (`testing/test-quality.md` section 7)
New tests: 7 render cases (6 for #240, 1 guard) and 4 unit tests (2 for #241, 2 guards). Existing tests: unchanged.

| Test | Names one behavior | Fails alone, for the right reason | Cheapest tier, not duplicate | Behavior, not structure |
|---|---|---|---|---|
| historyListScreen.test.ts:573 Delete, second press on the next row's Delete | Yes | Yes: without the `detail >= 2` guard `DeleteHistory` is called `[[3],[2]]`; without `stopPropagation` first, row B is selected | Render tier is the cheapest that can show it (the bug is event order across a re-render) | Yes. The `DeleteHistory` call is the data-loss effect at the Wails boundary, the case section 2 allows |
| :595 Show more, second press on the text | Yes | Yes: without the flag the row is used | Yes | Yes |
| :609 `it.each` Use, Copy, Delete, Show more (second press on the row text) | Yes | Yes: breaking the flag fails all four rows | See the advisory below | Yes |
| :630 guard, the next double-click on text still uses the row | Yes | Yes: fails if the flag only ever gets set and never reset | Yes | Yes |
| resultPane.test.ts:568 two engines, one failed, one pending | Yes (the brief's required case) | Yes: RED was `expected 'pending' to be 'failed'` | Yes, unit tier | Yes |
| :574 the dot agrees with the pane while loading | Yes | Yes: the third payload (no result, no error) is the one an `.error`-only fix would fail | Yes | Yes |
| :590 guard, a stopped engine stays cancelled | Yes | Yes: fails if the new rule is put before the cancel check | Yes | Yes |
| :595 guard, nothing requested keeps a stale entry idle (#81) | Yes | Yes: fails if the new rule is put ahead of the `requested` check. T-red documented that A's literal wording would have done exactly that | Yes | Yes |

Section 6 smells: no assertion-free, unreachable-outcome, snapshot, timer-based or order-dependent test. Every test waits with `flush()`, not a clock. The suite is proportionate to two fix stories with six enumerated criteria (about 140 test lines); no test touches code the diff did not change.

**Advisory (non-blocking), and why it is not a gate finding.** Two small overlaps, which a later trim could remove:
- `historyListScreen.test.ts:609` fans out over four buttons, and all four rows pass through the same flag branch. The Show more row repeats test 595 (same sequence, a narrower assertion), and the Copy row repeats the Use row. If trimmed, drop the Show more row first.
- `resultPane.test.ts:574` loops over three payloads. The first two are the same branch as test 568. Only the third (no result, no error) discriminates "entry presence" from "`.error` set".

I did not mark these "delete or merge" because the brief's done-when lists the four buttons by name and asks for tests that "cover both rules". Each button is its own markup site in the template, so a change that turns one of them into a non-`button` element, or drops it from `rowButton`, breaks only its own row. That differs from a loop over values through one conditional. The cost is four table rows and three loop iterations. T-green judged them distinct as well.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | No API or binding change. |
| Error handling | PASS | The Delete failure path is unchanged (`deleteRow`'s catch and dialog). U forced a 500 on Delete: a double-click made exactly one attempt, and the list stayed unchanged. |
| UI/UX match to spec | PASS | Conforms to the approved wireframe (U's wireframe check: A1, A2, A3, B1, B2, C). No screen, control or string added. |
| Accessibility | PASS | No semantics changed: the buttons stay `<button>`, keyboard activation (`detail` 0) is unchanged, and U's Enter and Space checks pass. One pre-existing keyboard quirk is noted under Advisory. The vite-plugin-svelte warning about `<li onclick>` (now at line 462) is from code at HEAD that this diff does not touch. |
| Architecture gate | PASS | A and A-dup both PASS. No conflict with any of my findings. |
| Code organization | PASS | `rowButton` and `onButton` are private to the component, replace four inline closures and two repeated `closest('button')` checks, and add no module, action or dependency. No dead code, TODO, `console.log`, `.only` or `.skip` in the diff. |
| Security | N/A | No input, auth, secret or storage change. |
| Performance | PASS | A boolean flag and one event-handler wrapper per button. |
| Visual regression | N/A | No markup or style delta and no reference. See the visual-diff section. |
| Naming consistency | PASS (one nit) | See the advisory on `onButton`. |
| Test quality (`testing/test-quality.md` section 7) | PASS | See the table above. Two overlaps are advisory. |

## Scope check
F delivered the brief's scope, and no more, with three small judgment calls that I accept:
- A changelog line for #241. A had left it to O; F added it under the existing `### Bug Fixes` heading, with no new heading, so the other wave-1 runs can still rebase mechanically. The brief names only #240 and the 0.7.0 correction. Users do see the #241 change, so I accept it.
- The prettier quote change on test line 452 (see above).
- No edit to `TranslateWindow.svelte` or `ScreenshotWindow.svelte`, as A required. This is under-delivery only if the tooltip needed a template change, and I confirmed it does not.

## Verdict

PASS. All acceptance criteria are met, the tests can fail for the right reason, the sweep is complete and no out-of-scope file changed. Ready for O to commit.

## Advisory notes
1. **Trim candidates (tests).** See the test-quality section: the Show more row of the `it.each` at `historyListScreen.test.ts:609`, and the first two payloads of the loop at `resultPane.test.ts:574`. Optional, on the next edit of those files.
2. **Name.** `onButton(e)` in `HistoryList.svelte:210` returns a boolean, but the `on*` names in that file (`onRowDblclick`, `onRowMousedown`, `onSearch`, `onKeydown`) are event handlers, and its predicates are `isExpanded` and `canLoadMore`. `isFromButton` would read better. Non-blocking.
3. **Pre-existing keyboard defect, outside the brief.** `onKeydown` (`HistoryList.svelte:303`) claims Enter for the selected row and calls `preventDefault()`, and it does not exempt buttons. With a row selected, pressing Enter on a focused Delete, Copy or Show more button runs Use on the selected row and not the button. U observed this; the diff does not touch it, and the brief says keyboard activation must stay "exactly as now". It is a real keyboard issue and not a regression of this run. O should decide whether to file it for a later run (the History list is one component, so the fix is one place).
4. **Stale-flag edge (F's own note).** If a double-click's first press lands outside every row and its second press lands in a row, the flag can skip one Use. It cannot cause a wrong delete. U checked the nearest real case (Delete on the last row, the second press landing below the list, then a text double-click on another row still uses it). Acceptable.
5. **PR text.** `Closes #240`, `Closes #241`, `Closes #244`, `Refs #243`. Say that the evidence is the render tests plus U's headless walkthrough through the Wails server-mode build (headless Chromium), and that the throwaway results used there were stubbed results where injected. What that walk did not cover: the real macOS webview (WKWebView), the native clipboard behind Copy (only "Copy's double-click never uses the row" was checked), the System (Apple) engine's real answer, and the `kai:history:use` restore into the translate window (only the emit was counted).
