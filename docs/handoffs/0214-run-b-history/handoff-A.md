# Handoff-A: Phase 4 - Run B: history (#131, #128)  (up-front plan review)

**Date:** 2026-12-04
**Branch:** issue-0214-run-b-history
**Brief reviewed:** docs/handoffs/0214-run-b-history/brief.md   **Reuse map:** none in the run (the brief-from-issue step copies the issue and writes no `survey.md`). The map below stands in for it, and the Phase 8 anti-duplication gate will check the diff against it.   **Wireframe:** N/A (no `handoff-D.md` in the run directory)
**Verdict:** PASS

This pass replaces an earlier, uncommitted `handoff-A.md` from this run. That draft got the main calls right and they are kept here. It also had four errors, corrected below:
- It said the window, config and engine wrappers "already log" their actions. They log only failures.
- It gave the locale files the wrong path.
- It missed the fourth caller of `saveHistory`: the single-engine `Translate`.
- It did not say how a fill's trigger can reach the request.

This pass also adds three findings: one for the generated bindings, one for the shared result-line helper, and one for the request id sanitizer.

## Summary

PASS. The brief makes each story's issue the authority. Both issues name objects that already exist and should be extended:
- #131 names the existing "Use" path: `use()` in `HistoryList.svelte`, which emits `EventHistoryUse`.
- #128 says to "Extend the current log rather than adding a parallel system". It names `saveHistory`, `CommitAutoHistory` and `auto_history.go`.

Nothing in the plan puts code in the wrong layer or calls for a parallel object. All 11 findings are `warn`. Most of them settle a placement the plan leaves open, where the codebase already has a precedent: issue #16's "one file tells the whole story" logging and the struct-payload event pattern. Two are operational (the generated bindings and the gap tool's write boundary). T and F build to the Reuse map below, and A-dup checks the diff against it.

## Reuse & Analogous-Feature map (for T, F and A-dup)

- **Relevant code mapped:**
  - **kai.log:**
    - `internal/logutil/logutil.go`. `Rotator` writes kai.log through `slog.NewTextHandler`, so lines are `key=value` with a quoted, localized `msg` (`rebuildHandler`, 146-149). It rotates daily, gzips old files and deletes them after the retention period.
    - `FrontendWriter` and `FrontendLogService` write the separate frontend.log.
    - `main.go:1176-1210`: `initLogging` and `applyLogConfig`.
    - `internal/settings/service.go:193-206`: `LogConfig`. The default (`:292`) is `{Level: "info", RetentionDays: 30, Compress: true}`.
  - **`internal/translate/service.go`:**
    - `Translate` (221-237). Single-engine, no request id by #109's design. Bound through `TranslateWrapper.Translate`, but no frontend code calls it today. It calls `saveHistory` at 234.
    - `TranslateMulti` (509-557). The window's only translate binding (`TranslateWindow.svelte:1271`). It opens the request, drops a held auto row for a manual request (538-541), and already sends analytics `"trigger": "manual"` (553).
    - `translateMultiEngine` (561-596): the outcome switch. It calls `saveHistory` at 590 and sets `payload.RequestID = ar.id` only afterwards, at 594.
    - `runEngine` and `outcomeOf` (628-689): the per-engine step and outcome that both fan-outs share.
    - `logEngineEnded` (699-708): an engine that ended with no result. A user cancel logs at Info, a superseded engine at Debug.
    - The screenshot flows: `ScreenshotTranslate` (785, backend id at 805), `ScreenshotRetranslate` (957, id at 973), and `translateAllStream` (989-1090), whose outcome switch calls `saveHistory` at 1049.
    - `saveHistory` (1152-1190). Its doc calls it "the one choke point every caller of translateWithEngine goes through". It has four callers: `Translate`, `translateMultiEngine`, `translateAllStream` and `CommitAutoHistory`.
  - **`internal/translate/auto_history.go`:** `stashAutoHistory`, `dropAutoHistory` and `CommitAutoHistory`. This file is the one owner of auto-history state.
  - **`internal/historystore`:**
    - `query.sql:1`: `InsertHistory :execlastid`. `query.sql.go:99` returns `(int64, error)`, the row id, and `saveHistory` throws it away.
    - `store.go:80`: `FindByKey` returns the duplicate's id.
  - **`internal/service/translate_wrapper.go`:** the Wails binding layer for the translate service.
    - `ReportSourceSwitchSkipped` (39-45) and `sanitizeSkipReason` (47-61), which accepts only `[a-z_]{1,40}`.
    - `CommitAutoHistory` (91-96).
  - **`internal/model/model.go:234-249`:** `TranslateRequest`, which carries `RequestID` (#109) and `Auto` (#57). Fixed-word constants live beside it (`ErrorKind*`, 251-265).
  - **The fill path:**
    - `internal/events/events.go:34-36`: `EventInputFill`, payload `string`.
    - `main.go:95`: `application.RegisterEvent[string](kevents.EventInputFill)`. `main.go:85-87`: "The emitted payload type must exactly match the registered type, otherwise Wails3 validateCustomEvent panics".
    - Two emit sites: `internal/hotkey/manager.go:208-219` (`showAndFill`, used by auto-clipboard and double Cmd+C) and `:308-313` (`copyKeyOutcome`, the copy key).
    - The struct-payload precedent: `HistoryUsePayload` (`events.go:201-211`, registered at `main.go:102`).
  - **User actions the backend already logs:**
    - Hotkey trigger, Alt+A and Alt+S: `manager.go:375,391`.
    - Copy-key read: `manager.go:261`.
    - Auto-clipboard read: `manager.go:226`.
    - Double Cmd+C: `manager.go:453`.
    - Accessibility and Input Monitoring missing: `manager.go:251,459`.
    - Screenshot capture failure: `service.go:792`.
  - **Backend entry points that log only failures today:** `WindowWrapper.ShowTranslateWindow` (`window_wrapper.go:100`), `ShowHistory` (206), `ShowScreenshotWindow` (226), `ConfigWrapper.SaveConfig` (`config_wrapper.go:97`, which already compares `Language`, `Theme` and `FontSize` one at a time) and `EngineWrapper.ToggleEngineEnabled` (`engine_wrapper.go:476`). These are the seams for the new action lines.
  - **The window:**
    - `TranslateWindow.svelte:1159-1166`: `translateWithSwitch` ("the Translate button, Cmd+Enter and the fill (hotkey, tray, auto-clipboard) come here").
    - Call sites: the button (1967), Cmd+Enter (`handleTranslateShortcut`, 596-601), a fill (860-870), auto (1168-1174), swap (1229) and translate-original (1156). All reach `doTranslate` (1232).
    - The `nextAuto` flag: set before the switcher call, read and reset in `doTranslate`. It is the precedent for carrying "which kind of request" from a call site to the request.
    - `commitAutoNow` (1178-1187) is a decision made only in the window. When `commitStillValid` fails it returns without calling the backend. It also runs on window close (909-914).
  - **History list:** `frontend/src/components/HistoryList.svelte`: `use()` (198-203), the row `<li>` (415-424), the row buttons with click-only `stopPropagation` (445-475), "show more" (499-508), and Enter → use (278). `HistoryScreen.svelte` and `settings/HistoryTab.svelte` both mount this component.
  - **Generated bindings:** `frontend/bindings/**` is tracked (30 files) and generated by `make bindings` (`Makefile:52-53`, `wails3 generate bindings -clean=true -ts -i`, pinned to v3.0.0-beta.24). The CI "bindings-drift" gate (`.github/workflows/push.yml:142-155`) fails if the committed copy differs from what the generator produces.
- **Closest analogous feature:**
  - **For #128:** issue #16's decision logging. `PlanSourceSwitch` (`internal/translate/source_switch.go:72-87`) writes one Info line per decision: an i18n message, literal ASCII attribute keys and `buildinfo.LogAttrs()`, with the text's length and never the text. `TranslateWrapper.ReportSourceSwitchSkipped` brings a decision made only in the window into kai.log as a sanitized fixed word. The test pattern is `internal/service/translate_wrapper_skip_test.go`: capture `slog.Default()` and assert on `key=value`.
  - **For #131:** issue #60's "Use": `use()` → `emitEvent(EventHistoryUse, usePayload(item))`.
- **Objects this change would touch:**
  - `translate.Service`: `saveHistory`, `Translate`, `TranslateMulti`, `translateMultiEngine`, `translateAllStream`, the screenshot entry points and `logEngineEnded`.
  - `auto_history.go`, `model.TranslateRequest` and `TranslateWrapper`.
  - The `EventInputFill` payload and its registration and two emit sites.
  - The window, config and engine wrapper entry points.
  - `TranslateWindow.svelte` and `HistoryList.svelte`.
  - The `log.*` keys in `internal/i18n/locales/split/{en-US,zh-CN}/logs.json`.
  - The regenerated `frontend/bindings/**`.
  - One new gap-listing script.
- **Extend-vs-new recommendation:**
  - EXTEND kai.log (`logutil.Rotator`, through `slog`).
  - EXTEND `saveHistory` as the one place that records a history outcome.
  - EXTEND `auto_history.go` for the auto skip reasons.
  - EXTEND `model.TranslateRequest` with the trigger.
  - EXTEND the `EventInputFill` payload, as a struct in the `HistoryUsePayload` pattern, with the fill's source.
  - EXTEND `logEngineEnded` into the one per-engine result logger both fan-outs call.
  - EXTEND `TranslateWrapper` with a `Report*` method in the #16 pattern, for decisions made only in the window.
  - EXTEND `HistoryList.svelte`'s `use()` for the double-click.
  - The only NEW object this justifies is the gap-listing script. The AC asks for it, and nothing like it exists.

## Findings

| # | Severity | Plan element | Drift dimension | Finding | Suggested fix |
|---|---|---|---|---|---|
| 1 | warn | The brief's "Area: ... a new log" | pattern consistency | The brief's area line says "a new log". #128, the authority, says: "Extend the current log rather than adding a parallel system, unless the existing format cannot carry it". The format can carry these lines: slog `key=value` lines in kai.log, inside the existing 30-day gzip retention. Each of these would be a parallel path: a new log file, a new log package, a SQLite log store like `httplogstore`, or routing through `analytics.Track`, which goes to PostHog (remote, gated and anonymous). | Write every #128 line to kai.log through `slog`. Add no log file, log package or log store. Use neither analytics nor frontend.log for these lines. A-dup will block a parallel log. |
| 2 | warn | How each request learns its trigger (hotkey, copy key, auto-clipboard, double copy, button, Cmd+Enter, auto, screenshot) | layering / contract placement | All the window's triggers call one binding, `TranslateMulti`, so the backend cannot tell what started a request unless the request says so. For a fill, the window cannot tell either: `EventInputFill` carries only the text (`main.go:95` registers it as `string`). The #16 line points at "the line above it" for how the text arrived, which is matching by position, and the AC's per-request trigger needs more than that. A backend shortcut that remembers the last fill in the hotkey manager and has the translate service read it would couple `hotkey` to `translate` and still match by timing. | Add a fixed-word `Trigger` field to `model.TranslateRequest`, with its values as constants in `model` like `ErrorKind*`, and sanitize it in the backend. Keep `Auto` as #57's history-hold flag, and derive neither field from the other. In the window, carry the word the way `nextAuto` is carried: set it at each call site (button, Cmd+Enter, fill, auto, swap, original), read and reset it in `doTranslate`, and give it a default. Do not change `sourceSwitchFlow.ts`'s API for this. For fills, change `EventInputFill`'s payload to a struct (`InputFillPayload{Text, Source}`) in the `HistoryUsePayload` pattern. Change the registration at `main.go:95`, both emit sites (`showAndFill` and `copyKeyOutcome`) and the window handler together. A mismatch panics in Wails. Add no second fill event. The screenshot flows set their own trigger in the backend. Never match a log line to a request by timing. |
| 3 | warn | Decisions made only in the window: the auto commit the window declines | layering / cross-cutting | `commitAutoNow` (`TranslateWindow.svelte:1178-1187`) returns without calling the backend when `commitStillValid` fails, so the backend never hears that this request was not committed. The obvious route (console → `FrontendLogService` → frontend.log) is the one #16 rejected: "The frontend's own log file was empty in practice" (`translate_wrapper.go:42`). Such lines also cannot be joined with kai.log. `sanitizeSkipReason` accepts only `[a-z_]`, so it would reject the window's request ids (`req-<base36>-<n>-<rand>`, `translateProgress.ts:31-35`). | Add one `TranslateWrapper` `Report*` method in the #16 pattern. Have it take a fixed snake_case reason (sanitized with `sanitizeSkipReason`) and the request id (sanitized with its own bounded `[a-z0-9-]` check, never logged raw). It logs at Info with `buildinfo.LogAttrs()`. Use it only for decisions the backend cannot see. A Translate button press or Cmd+Enter needs no separate action line, because the request line with its `trigger=` is that line. |
| 4 | warn | Attribute keys and messages for the new lines | cross-cutting (i18n) | The codebase is inconsistent, so this is a warn and not a block. 33 call sites localize attribute keys through `i18n.T("log.field_*")`. The zh-CN values are `长度` and `来源` (`internal/i18n/locales/split/zh-CN/logs.json:18,70`). Literal ASCII keys are at least as common, and include the translate service and the #16 line. Messages are localized almost everywhere. So a gap tool or test that matches the message text, or a localized key, breaks when the UI language is Chinese. | Follow the #16 line exactly: an i18n `log.*` message (add it to both `internal/i18n/locales/split/*/logs.json`, then run `scripts/merge-go-i18n.sh`), literal ASCII keys such as `request=`, `trigger=`, `engine=`, `outcome=`, `history=`, `row=` and `reason=`, and `buildinfo.LogAttrs()`. Use values with no spaces (`auto_superseded`, or the issue's `auto-superseded`, but pick one and keep it), so the TextHandler leaves them unquoted. Tests and the gap tool match on attributes, never on message text. Converting the existing hotkey lines that use localized keys is out of scope. |
| 5 | warn | Where the history line is written | pattern consistency / abstraction | `saveHistory` is the stated choke point (`service.go:1152-1155`), but it is not given the request id. The id goes onto the payload only after the save (`service.go:594`). It has four callers, including the single-engine `Translate`, which has no request id. `InsertHistory` already returns the row id, and `FindByKey` the duplicate's id. Neither is used. | Pass the request id into `saveHistory`. Log `history=saved row=<id>` and `history=skipped reason=duplicate row=<dup id>` or `reason=identity` there, and only there. Have it return its outcome so `CommitAutoHistory` and the unit tests the AC asks for can read it. For `Translate`, generate an id with `newRequestID()`, as `TranslateMulti` does when none is sent, and keep it on the same path. Do not add a second `saveHistory` variant, and do not remove the binding in this run. Log `cancelled` and `failed` from the fan-outs' outcome switches, which decide them before `saveHistory`. Log `auto-superseded` (stash replaced or dropped, and a `CommitAutoHistory` call for a replaced or unknown id) in `auto_history.go`, which owns that state. Log the window's own `auto-not-committed` through the method in #3. Add no second history writer, and leave the history.db schema alone: no `request_id` column, sqlc or migration. The issue's join is the row id in the log line. |
| 6 | warn | The request line and the per-engine result line | abstraction (anti-duplication) | Both fan-outs already share one per-engine step (`runEngine` and `outcomeOf`) and one no-result logger (`logEngineEnded`). Writing the result line by hand in each arm of both outcome switches (`translateMultiEngine` 563-592, `translateAllStream` 1022-1050) would be eight copies of one decision. Writing the request line separately in `TranslateMulti`, `ScreenshotTranslate` and `ScreenshotRetranslate` would be three. | Build one per-engine result logger by extending `logEngineEnded`, which already takes the engine, the request and the cause. Give it the outcome (`ok`, `failed` plus `ErrorKind`, `cancelled`, `identity`, `superseded`) and call it once per engine from both switches. Write one request-line helper that all three entry points call with the request id, trigger, pair, engines and text length. That makes this logic a seam both paths share, not something rebuilt in each place. |
| 7 | warn | Log volume and levels for auto requests | cross-cutting (logging) | The repo already has a level rule: `logEngineEnded` logs a routine event (superseded) at Debug and one that matters to the user (a cancel) at Info. The default level is info. If every auto request logged its request and result lines at Info, one line each per pause, the AC's flood test would fail. | Apply the same rule. Auto request and result lines go at Debug. The settled commit or drop goes at Info, with the request id. Whether the AC's "request line for each trigger" is met for auto at commit or drop time is for T and S to settle in the tests. |
| 8 | warn | Privacy: #128's "Open decision" (a full-text setting), the "short text hash", and "Settings changed (key name, not secrets)" | cross-cutting (privacy) | **Full-text setting:** the issue leaves it open, the AC does not require it, and the brief says "Needs from the owner: none". Building it would reverse an established rule (#11, #203: never the text, only its length). Two tests guard that rule: `internal/i18n/logs_content_guard_test.go` and `internal/hotkey/manager_privacy_test.go:48-62`. **Hash:** a short unkeyed hash of a short text can be reversed by guessing, and kai.log "gets pasted into issues" (`manager.go:259-260`). **Settings:** `SaveConfig` gets the whole settings struct, and engine credentials are saved through `EngineWrapper`. | Do not build the full-text setting in this run. If the hash is logged, compute it in one helper and add a test in the privacy-guard style showing the line never contains the text. Whether it needs a key (or can be dropped, since request id → row id already joins) is for S to settle against #128. Log settings changes from `SaveConfig`'s existing field-by-field comparison as a list of changed JSON key names, never values. An engine toggle or config save logs the engine name and the action, never a credential field. |
| 9 | warn | #131: double-click on a row | pattern consistency | Route it through the existing `use(h)`, with no second `emitEvent(EventHistoryUse, ...)` path and no change to how the translate window restores an entry. A gap: the row buttons, including "show more" (499-508), stop only `click`. `dblclick` is a separate event, so a double-click on Copy, Delete or "show more" still bubbles to a row-level `ondblclick`. Making the "Use" button larger is a UI change with no wireframe (no handoff-D), and the issue asks to confirm it with the owner first. | Put `ondblclick` on the `<li>` and have it call `use(h)`. Guard the buttons the same way their clicks are guarded: either `stopPropagation` on `dblclick` for each button, or one `closest('button')` check in the row handler. Suppress text selection from the double-click on that same `<li>`, not with a stylesheet rule that stops all selection of the row's text. Leave the button's styling alone in this run. |
| 10 | warn | Generated bindings | cross-cutting / scope | Three planned changes regenerate tracked files under `frontend/bindings/`: the new `TranslateRequest` field, the new `TranslateWrapper` method and the new `EventInputFill` payload type. The CI bindings-drift gate (`push.yml:142-155`) fails unless the output of `make bindings` is committed. `frontend/bindings/**` lies outside `pathSets.production` and `pathSets.tests`. Only `pathSets.app` (`frontend/**`) covers it. No change under `frontend/bindings` has landed since the path sets were adopted (`bfcc956`), so it is untested whether the F stage's write boundary allows it. The drift risk: F could route around it by declaring the types by hand in `frontend/src` or calling a binding by name. That would be a parallel contract. | Regenerate with `make bindings` (wails3 v3.0.0-beta.24, `Makefile:249-258`) and commit the output. Never hand-edit or shadow a binding. If the boundary refuses the regenerated files, that is a seed or boundary stop to report, not a reason to change the design. A-dup will block hand-written binding types. |
| 11 | warn | Placement of the gap-listing tool, and the run's scope | file structure / scope | The AC allows "a `sqlite3` + `grep` recipe in `docs/`", but `pathSets.production` lists only `docs/releasing.md` and `docs/release-checklist.md` under docs. It lists `scripts/*.sh`, and `scripts/*.test.sh` is in `tests`. Old logs are `.gz` after rotation. Separately, #128 touches the hotkey manager, three wrappers, both translate fan-outs, the screenshot flow and the frontend. Together with #131, that is a large single PR. | Write `scripts/<kebab-name>.sh` with a sibling `scripts/<kebab-name>.test.sh`, and add the test to `scripts/test-unit.sh`, which runs only the scripts listed in it. Have it read compressed days too (`zgrep`, or `gzip -dc`). Have it key on `request=` and `row=` attributes, and on history.db at `~/.kai/data/history.db` (`main.go:276`). If the implement stage reaches `scope-cap-split`, split along the two stories. |

There are no `block` findings.

## Notes for O

None required (PASS). There is no survey, so T, F and A-dup should treat the Reuse & Analogous-Feature map above as this run's map. At Phase 8, A-dup will check in particular for these:
- a parallel log or store (#1)
- trigger matched by timing, or a second fill event (#2)
- a second history writer or a schema change (#5)
- result or request lines written separately in each place instead of the shared helpers (#6)
- hand-written binding types (#10)

## Patterns referenced

- `internal/service/translate_wrapper.go:39-61` and `internal/service/translate_wrapper_skip_test.go`: issue #16, a decision made in the window written to kai.log as a sanitized fixed word, with its test pattern.
- `internal/translate/source_switch.go:72-87`: one Info line per decision, literal keys, `buildinfo.LogAttrs()`, never the text.
- `internal/translate/service.go:221-237, 561-596, 699-708, 989-1090, 1152-1190` and `internal/translate/auto_history.go`: the history choke point and its four callers, the shared outcome path, the log-level precedent, and the owner of auto-history state.
- `internal/events/events.go:34-36, 201-211`, `main.go:85-102` and `internal/hotkey/manager.go:208-228, 308-313`: the fill event, the struct-payload pattern and the two emit sites.
- `frontend/src/components/HistoryList.svelte:198-203, 415-508` and `frontend/src/components/TranslateWindow.svelte:1159-1187, 1232-1280`: `use()` and the row with its per-button `stopPropagation`, plus the window's trigger call sites, the `nextAuto` precedent and the auto commit.
