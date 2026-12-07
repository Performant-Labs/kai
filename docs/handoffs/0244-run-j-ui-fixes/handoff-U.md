# Handoff-U: Phase 8 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Issue:** #244 (stories #240, #241; epic #243)
**Handoff-T-green reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-T-green.md
**Handoff-F reviewed:** docs/handoffs/0244-run-j-ui-fixes/handoff-F.md
**Approved wireframe:** docs/handoffs/0244-run-j-ui-fixes/wireframe.html (handoff-D.md)

## T precondition
Confirmed: T-green returned no blockers (suite GREEN, 988/988 frontend tests, exit 0). T flagged two coverage holes for U, both walked below: the real `detail >= 2` second click after a layout shift in a browser (History window and Settings > History, at human speed), and the failed engine dot's tooltip while another engine still runs.

## Wireframe conformance
The wireframe adds no screen, control or string; it states target behaviour. Each screen/state matches:
- **A1 Delete double-click.** Rows `long, E, D, C, B, A`, double-click on C's Delete: result `long, E, D, B, A`, B survives, no Use event, no confirmation dialog, no row selected by the ignored press. Matches.
- **A2 Show more double-click.** The row expands ("Show more" -> "Show less"), stays expanded, no Use event. Matches.
- **A3 rule table.** Single click, keyboard (`detail` 0: Enter and Space), second press `>= 2` on a button, Use's double-click (one Use event, not two), Copy's double-click (no Use), text and time double-click (Use once), flag not stale (Copy double-click then text double-click still uses). All match.
- **B1/B2 dots.** Two engines, request open: the failed engine's dot reads `Google · <failure headline>` (red), the running engine's dot reads `System · Translating…` (muted). Done/Cancelled/idle states match the table. The tooltip and `aria-label` are the same string.
- **C states.** Empty, one, many (paged) rows behave as the rules require.

No divergence.

## Run environment
- Build, from the worktree (outputs outside the tree): Swift bridge (`pkg/swiftbridge/scripts/build.sh`), `pnpm --dir frontend build:dev`, `go build -tags server` into `/private/tmp/claude-501/s/988642699043/scratchpad/kai244/kai-server`. `git status` stayed clean.
- Serve (per `docs/ui-walkthrough.md`): `HOME=<scratchpad>/kai244/home WAILS_SERVER_PORT=18244 ./kai-server`, as a background task. Host `localhost:18244`, headless Chromium (Playwright via the release's `u-drive.mjs` `launch`). No login (the app has none). Windows: `history.html`, `settings.html` (History tab), `translate.html`.
- Seed: throwaway History rows inserted with `sqlite3` into the temp HOME's `history.db` (engine id 2 = Google, `en` -> `es-MX`, timestamps in ms): `LONG-xxx...` (700 chars, 700-char result, newest), `src-E`, `src-D`, `src-C`, `src-B`, `src-A`; also 0 rows, 1 row and 120 rows (paged at 50). The real `~/.kai` was never read.
- Double-click driver: `page.mouse.down/up` with `clickCount` 1, then a gap of 180, 60 or 0 ms, then `clickCount` 2 at the same pointer position, so the second press hits whatever is under the pointer after the layout change.
- Use events counted from the `POST /wails/runtime` bodies that carry `kai:history:use`.
- No account-wide setting was changed. Settings was only opened for its History tab (a `localStorage` tab key in a throwaway browser context).
- **Stubbed results** (translate window only): a `kai:translate:result` event emitted through `POST /wails/runtime` (object 3, method 0) with the real `request_id`: Google "failed" (`error_kind: network`), System "done" with the text "stubbed result: Hola", System "failed" ("stub failure"). The real Google engine also answered every request with a real failure ("Google is rate-limiting requests; try again shortly"), so the failed-while-pending state was also reached with no stub (the Cancel check below used no stub).

## State matrix walked

### #240 History rows (History window; Settings > History reached by clicking the History tab, and by hard load of `settings.html`)
| State / control | Action -> expected -> observed | Result |
|---|---|---|
| many (6 rows) Delete | double-click C's Delete at 180 / 60 / 0 ms -> `long, E, D, B, A`, DB count 5, 0 Use events -> exactly that, in all 3 surfaces x 3 gaps (9 runs) | PASS |
| many (6 rows) Show more | double-click Show more at 180 / 60 / 0 ms -> row expands (705 chars shown), "Show less", 0 Use events -> exactly that, 9 runs | PASS |
| Use | double-click (180 ms and instant) -> exactly one Use event | PASS |
| Copy | double-click -> 0 Use events, console clean | PASS |
| row text / time | double-click -> Use once | PASS |
| flag not stale | Copy double-click, then text double-click on the same row -> Use once | PASS |
| row single click | selects the row, 0 Use events | PASS |
| single clicks | Use emits once; Show more toggles and toggles back; Delete deletes exactly one | PASS |
| keyboard (`detail` 0) | with no row selected: Enter and Space on Use (once), Show more (toggles), Delete (exactly one) -> all work, both surfaces | PASS |
| one row | double-click the only row's Delete -> empty state "No history yet. Translations you make will appear here.", 0 rows, 0 Use events, DB 0 | PASS |
| zero rows | fresh load -> empty copy, no rows, no Load more | PASS |
| many (120 rows, paged 50) | double-click Delete on row 3 -> 50 -> 49 rows, DB 119, one row removed, Load more still present | PASS |
| last row | double-click Delete on the last row (the second press lands below the list) -> one row deleted; a following text double-click on another row still uses it | PASS |
| error | Delete forced to fail with an injected HTTP 500 on its binding call: a double-click on C's Delete made exactly one delete attempt, no row removed, the list unchanged; console shows only the app's own `[history] Failed to delete history` error and the injected 500 | PASS |
| mobile 360px | double-click Delete -> `long, E, D, B, A`; double-click Show more -> expanded, 0 Use events; no horizontal overflow -> History window and Settings tab | PASS |

Reached via SPA nav and hard load: the History window has no in-app nav link (a separate window, `history.html`), so it was opened directly; Settings > History was reached by clicking the tab and by a hard load, with identical results.

Copy (CTA appropriateness): Copy stays disabled for a row without a result (unchanged code; the seed rows all have results, so the disabled state was not walked).

### #241 Translate window dots (two engines: System and Google)
| State | Action -> expected -> observed | Result |
|---|---|---|
| idle | dots read `System`, `Google` (name alone) | PASS |
| request open, nothing reported | both read `... · Translating…` | PASS |
| one failed, one pending | Google reports failure (real, and stubbed) -> Google tooltip/aria-label `Google · Google is rate-limiting requests; try again shortly`, red; System stays `System · Translating…`, muted; the Stop/Cancel control still present | PASS |
| failed + done | System result arrives -> `System · Done`, Google keeps its failure headline | PASS |
| stubbed failure on System | System dot -> `System · Translation failed`, not Translating… | PASS |
| failed + cancelled | Cancel System while Google already failed (no stub) -> `System · Cancelled`, Google keeps its failure | PASS |
| mobile 360px | no horizontal overflow, both dots present | PASS |

Console clean in every translate run (the only message filtered is Wails' "Browser Environment Detected" warning, expected in server mode).

## Findings
None.

Observations that are not findings (outside this change, unchanged by the diff):
- After a Show more double-click the row ends up selected: the second press lands on the row text, and a click on the row text selects the row, as before. It does not use the row.
- The list's window `keydown` handler claims Enter for the **selected** row. With a row selected, pressing Enter on a focused button uses the selected row rather than activating the button. `onKeydown` is not in the diff. With no row selected, Enter and Space activate the button once. My first script hit this and its 6 keyboard checks failed; I re-ran the keyboard checks on a fresh page with no row selected (second script), and they pass.
- Not exercised (server mode cannot): the native clipboard behind Copy (only "Copy's double-click never uses the row" was checked), the System (Apple) engine's real result, hotkeys, tray, native windows. The `kai:history:use` restore into the translate window was not walked (only the emit was counted).
- The stubbed System/Google results check the page's handling of a result; they do not show an engine works.

## Evidence
Screenshots (in the run's e2e artifact folder, `u-screenshots/`): `delete-dbl-after.png`, `showmore-dbl-after.png`, `empty-after-last-delete.png`, `mobile-history-window-before.png`, `mobile-history-window-after.png`, `mobile-settings-history-before.png`, `mobile-settings-history-after.png`, `translate-pending.png`, `translate-google-failed-system-pending.png`, `translate-both-reported.png`, `translate-360.png`.

Console / state excerpts:

    PASS | history-window | Delete dblclick gap=180ms on C | before ["LONG-xxx","src-E","src-D","src-C","src-B","src-A"], after ["LONG-xxx","src-E","src-D","src-B","src-A"], db 5, useEvents 0, selected [], errs []
    PASS | history-window | Show more dblclick gap=180ms | labelBefore "Show more", labelAfter "Show less", textLen 705, useEvents 0, errs []
    PASS | history-window | MANY rows (120, paged 50): dbl Delete deletes exactly one | n0 50, n1 49, db 119, loadMore 1
    PASS | translate | STUBBED RESULT: Google failed while System pending | titles ["System · Translating…","Google · Google is rate-limiting requests; try again shortly"]
    PASS | translate | Cancel System while Google already failed (real) | after ["System · Cancelled","Google · Google is rate-limiting requests; try again shortly"]

Totals: 70 passing checks across three scripts, 0 open failures (6 first-script keyboard checks failed on the Enter-key artifact above and were superseded by the 12 keyboard checks that pass).

Cleanup: the server was stopped, and the throwaway HOME, DB rows, built binary and probe scripts live only in the session scratchpad and were removed. The worktree is unchanged (`git status` clean apart from this handoff and the decisions entry).

## Verdict
PASS. Every affected control behaves on the real path (Settings tab by click and hard load, History window by direct load), the console is clean, 360px is fine, and the running UI conforms to the approved wireframe.
