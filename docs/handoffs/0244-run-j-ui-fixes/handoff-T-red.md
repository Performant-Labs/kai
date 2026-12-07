# Handoff-T-red: Phase 4 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Brief / wireframe reviewed:** docs/handoffs/0244-run-j-ui-fixes/brief.md, docs/handoffs/0244-run-j-ui-fixes/wireframe.html (via handoff-D.md), docs/handoffs/0244-run-j-ui-fixes/handoff-A.md

## A precondition
Confirmed: A returned PASS on the plan (Phase 3), with no block findings and 7 warnings. These tests follow warnings 2 (the dot uses entry presence, like `paneState`), 5 (an ignored second press still stops propagation) and 6 (the #240 tests go in the #131 block, with a two-target press helper and real render tests).

## Tests authored

Staged by explicit path: `frontend/src/components/historyListScreen.test.ts`, `frontend/src/utils/resultPane.test.ts`. No production file was touched.

### #240: History row double-click (render tier, `historyListScreen.test.ts`, inside `describe('HistoryList, double-click to use (issue #131)')`)

Tier: component render (the real `HistoryScreen` → `HistoryList` mounted in jsdom, with only the Wails boundary mocked). This is the cheapest tier that can show the bug. The defect is the order of DOM events across a re-render: the first press changes the list, and the second press lands on a different element. A unit test cannot reproduce that.

New helpers, local to the block:
- `press(el, detail)`: mousedown, mouseup and click, each with the given `detail`.
- `shiftedDoubleClick(first, underPointer)`: press `first` with `detail: 1`, then `flush()` so the layout change renders. It then re-queries the element now under the pointer and sends it the second press (`detail: 2`) and `dblclick`. This is the sequence the brief asks for. The existing `doubleClick` sends both presses to one element and cannot show the bug.

| # | Test (line) | Criterion it pins |
|---|---|---|
| 1 | `a double-click on Delete deletes exactly one row: the second press on the next row's Delete does nothing` (573) | "A double-click on Delete deletes exactly one row." Uses the walkthrough's list `long, E, D, C, B, A` (ids 6..1). P1 deletes C, the list shifts, and P2 (`detail: 2`) lands on B's Delete. It asserts `DeleteHistory` was called exactly `[[3]]`, the rows are `[6,5,4,2,1]`, no Use was emitted, and **no row is selected**. That last check is A's warning 5: an ignored second press must still `stopPropagation()`, or it would select row B. |
| 2 | `a double-click on Show more unfolds the row once and does not use it, though the second press lands on the text` (595) | "Double-clicking Show more uses the row" (bug 2). P1 unfolds, and P2 plus `dblclick` land on the row text. It asserts no Use, that the row is still unfolded (full text, and the button reads "Show less"), so Show more acted exactly once. |
| 3-6 | `it.each`: `a double-click that begins on {Use, Copy, Delete, Show more} never uses the row the second press lands on` (609) | "A double-click that begins on any row button never uses the row, wherever the second press lands." In each case P2 and `dblclick` land on the row text of the row now at index 0. For Delete, that is the *other* row, which moved up. The only Use allowed is Use's own single click (exactly 1, carrying its row's payload). Every other button allows 0. |
| G1 | `after a double-click that began on a button, the next double-click on the row text still uses the row` (630) | **Guard, passes now.** It keeps the existing "double-click on text uses the row" rule. It fails if F's "began on a button" flag stays set after one double-click and blocks the next real double-click on a row. |

Existing tests kept unchanged and still green: a text double-click uses the row (452), a single click only selects (484), button clicks do not bubble (493), and a double-click on Copy, Show more or Delete does not use the row (504). Single-click and keyboard (`detail: 0`) activation stay covered by the existing tests that use `.click()` (the show-more, delete and copy tests). A detail-1 single press of every button is covered by tests 1-6 above (their first press). I wrote a separate "single press with detail 1" test as well, then deleted it as redundant.

Formatting: `prettier --write` also changed one existing line in this describe block, at line 452. It changed `'...that row\'s payload...'` to the double-quoted form, which makes the file prettier-clean. The file at `HEAD` was not prettier-clean before.

### #241: a failed engine's dot (unit tier, `resultPane.test.ts`, new `describe("a failed engine's dot while other engines still run (#241)")`)

Tier: unit. `statusDot`, `statusDots` and `paneState` are pure functions, and the dot's tooltip text (`dotLabel`, `dotFailure` in `TranslateWindow.svelte`) is already keyed on `st === 'failed'`. The brief puts the #241 tests in `resultPane.test.ts`. I did not add a mounted TranslateWindow tooltip test. The only harness for one is `mountedStop.test.ts`, which is outside this run's file area and in run K's (#245) area. The U walkthrough checks the tooltip on the real page.

| # | Test (line) | Criterion it pins |
|---|---|---|
| 7 | `two engines, request open: the one that failed is failed, the one still running is pending` (568) | The brief's required case: `statusDots(ENGINES, { google: <error payload> }, loading=true, requested=true)` gives google `failed` and deepl `pending`. |
| 8 | `while the request runs, the dot agrees with the pane for an engine that reported without a result` (574) | "An entry with `error` set is failed", plus A's warning 2: use the module's one "reported" test (entry presence), so the dot and the pane cannot disagree. The test loops over three payloads with `loading: true`: an error payload, an error with no `result` field, and an empty success payload (`result: ''`, no error, as `service.go:600` can send). For each one it asserts `paneState(...) === 'failed'` **and** `statusDot(...) === 'failed'`. |
| G2 | `a stopped engine stays cancelled while the request runs, even with a failure entry` (590) | **Guard, passes now.** The order stays: `cancelled` first. |
| G3 | `with nothing requested, a stale entry with no result is idle, not failed (the #81 rule)` (595) | **Guard, passes now.** Both `{result: ''}` and an error entry, with `loading=false, requested=false`, stay `idle`, as in `paneState`'s existing "idle stays idle when a stale empty results map is present" test. **Note for F:** A's suggested wording ("when `results[engine]` is present, return `'failed'`", before `if (loading)`) would turn these into `failed` if it is placed ahead of the `requested` check. The rule that keeps both the brief and #81 is the one `paneState` already uses: `pending` only when `loading && !results[engine]`, and otherwise `requested ? 'failed' : 'idle'`. |

Not covered by a test: the `CHANGELOG.md` `[Unreleased]` lines. They are a documentation deliverable that S checks against the brief. No test reads the changelog prose.

## RED confirmation

Command, the authoritative suite from `.aftersight/project.json`, run under the build env and the process guard:

    bash scripts/test-unit.sh        -> exit 1
    Test Files  2 failed | 87 passed (89)
         Tests  8 failed | 980 passed (988)

The Swift bridge build and all Go packages (`go test ./internal/... ./pkg/...`) pass. The script stops at the frontend step. The only failures are the 8 new RED tests. All 980 other frontend tests, including the 3 new guards and every existing #131, #81 and #211 test, pass.

Focused run: `pnpm exec vitest run src/components/historyListScreen.test.ts src/utils/resultPane.test.ts` gives `8 failed | 83 passed (91)`. Each failure is on the feature assertion, not on an import or setup step:

1. Delete double-click:
   `AssertionError: expected [ [ 3 ], [ 2 ] ] to deeply equal [ [ 3 ] ]` at `expect(h.del.mock.calls).toEqual([[3]])`. The second press deleted row B, the bug as seen in the walkthrough.
2. Show more double-click:
   `AssertionError: expected [ [ 'kai:history:use', { …(5) } ] ] to have a length of +0 but got 1` at `expect(useCalls()).toHaveLength(0)`. The row was used.
3. Begins on Use: `expected [ …(2) ] to have a length of 1 but got 2`. The row's `dblclick` used the row a second time.
4. Begins on Copy: `expected [ [ 'kai:history:use', … ] ] to have a length of +0 but got 1`
5. Begins on Delete: `expected [ [ 'kai:history:use', … ] ] to have a length of +0 but got 1`. It used the row that moved up.
6. Begins on Show more: `expected [ [ 'kai:history:use', … ] ] to have a length of +0 but got 1`
7. Two engines: `AssertionError: expected 'pending' to be 'failed'` at `expect(dots.google).toBe('failed')`
8. Dot agrees with pane: `AssertionError: {"engine":"google","result":"","error":"network down","error_kind":"network"}: expected 'pending' to be 'failed'`. The `paneState` assertion on the line before passes ('failed'), so the dot alone is wrong.

Other checks:
- `prettier --check` on both test files: clean.
- `svelte-check` could not run in this environment. It throws before checking anything: "TypeScript 7 support currently requires both TypeScript 7 and TypeScript 6 installed ... and requires using the --tsgo ... flag". That comes from the project's toolchain at `HEAD`, not from these tests, and fixing it would need a `package.json` change, which is out of scope. Vitest compiles the tests without type errors at runtime.

## Ready for F
RED is valid. F may implement against these tests. The 8 RED tests fail only on their feature assertions. The 3 guards (G1-G3) pass now and must stay green: they mark where a fix in the wrong place would cause a regression (a sticky "began on a button" flag, the cancelled-first order, and the #81 idle rule).
