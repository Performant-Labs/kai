# Handoff-F: Phase 5 - Run B: history (#131, #128)

**Date:** 2026-12-04
**Branch:** issue-0214-run-b-history
**Issue:** #214 (stories #131, #128)

## What was done

**#128: activity log in kai.log (Go)**
- `internal/model/model.go`: adds `TranslateRequest.Trigger` (JSON `trigger`, omitempty). It is typed as `model.Trigger`, and the `Trigger*` constants are the wire words: `button`, `cmd_enter`, `auto`, `copy_key`, `auto_clipboard`, `double_copy`, `paste`, `detected_source`, `swap`, `original`, `screenshot`, `screenshot_retranslate`.
- `internal/translate/activity_log.go` (new) is the one place the #128 lines are written:
  - `logRequest`: the request line.
  - `logEngineResult`: the per-engine result line. `logEngineEnded` now wraps it for the context retranslation and the back-translation.
  - `logHistorySaved` and `logHistorySkipped`: the history lines.
  - `triggerWord`: the allow-list, so only a fixed word is logged (else `invalid`, or `none` when empty).
  - `recordOutcome`: the one per-engine step both fan-outs and `Translate` call. It writes the result line, then saves the result, holds it, or logs the skip reason.
- `internal/translate/service.go`:
  - `TranslateMulti` and `translateAllStream` write the request line. Both fan-outs call `recordOutcome` and drop their own `logEngineEnded`, `saveHistory` and stash calls.
  - `Translate` gets a `newRequestID()`, a request line and a result line.
  - The screenshot flows set `TriggerScreenshot` or `TriggerScreenshotRetranslate`.
  - `saveHistory(requestID, res)` logs `history=saved row=<InsertHistory id>`, or `skipped` with `identity`, `duplicate row=<FindByKey id>` or `store_failed`.
  - The old `logEngineEnded` body moved to activity_log.go.
  - New field `autoLast`.
- `internal/translate/auto_history.go`:
  - A held result that is replaced or ignored logs `auto_superseded` at Debug.
  - A manual drop logs `auto_superseded` at Info.
  - A `CommitAutoHistory` of a replaced id logs `auto_superseded` at Info. A commit of the newest automatic request that holds nothing logs nothing more.
  - A commit saves through `saveHistory(id, …)`.
  - New `noteAutoRequest`.
- `internal/events/events.go`: adds `InputFillPayload{Text, Source model.Trigger}` (JSON `{text, source}`), and the `EventInputFill` doc now names it.
- `main.go`: `EventInputFill` is registered as `kevents.InputFillPayload`.
- `internal/hotkey/manager.go`: `showAndFill(w, emitter, text, source)`. The auto-clipboard path passes `auto_clipboard`, double Cmd+C passes `double_copy`, and `copyKeyOutcome` emits the payload with `copy_key`.
- `internal/service/translate_wrapper.go`: `ReportHistorySkipped(requestID, reason)` writes one Info line: `request=<id> history=skipped reason=<word>` plus the build attributes. The reason goes through `sanitizeSkipReason`. The id goes through the new `sanitizeRequestID`, which accepts only `[a-z0-9-]{1,64}`.
- `internal/service/window_wrapper.go`: `ShowHistory` logs `action=history_opened`.
- `internal/service/config_wrapper.go`: `SaveConfig` logs `action=settings_changed keys=<sorted JSON names>` for the keys whose value changed, never the values. It compares the JSON encoding before and after the copy.
- `internal/i18n/locales/split/{en-US,zh-CN}/logs.json` and the merged `locales/{en-US,zh-CN}.json` (via `scripts/merge-go-i18n.sh`): five message keys, `log.translate_request`, `log.translate_engine_result`, `log.history_saved`, `log.history_skipped` and `log.user_action`.

**#128: the gap tool**
- `scripts/history-gaps.sh` (new), run as `--logs DIR --db FILE`. The defaults are `~/.kai/logs` and `~/.kai/data/history.db`.
  - It reads `kai-*.log.gz`, `kai-*.log` and `kai.log`, never `frontend.log`. It opens History read-only.
  - It prints one line per request with no saved row that is still in History: `<id>  trigger=<w>  [skipped=<reasons>]  [saved_row_not_in_history=<rows>]  [no_history_line]`.
  - It exits 0.
- `scripts/test-unit.sh` now runs `bash scripts/history-gaps.test.sh`, as T's note 1 asked.

**#128: the window**
- `frontend/src/components/TranslateWindow.svelte`:
  - `translateWithSwitch(trigger)` and `translateIfSwitched(text, trigger, detected)` take the word.
  - Each way in names itself: button, Cmd+Enter, the fill's `source`, paste, detected-source retry, auto, swap and translate-original.
  - `nextTrigger` is carried to `doTranslate` the way `nextAuto` is: read and reset there, then sent as `trigger`.
  - The fill handler reads `{text, source}`.
  - A declined auto commit clears `autoCommit` and calls `ReportHistorySkipped(id, 'auto_not_committed')` once.
  - `Trigger` and `InputFillPayload` come from the generated bindings.
- `frontend/src/utils/events.ts`: the `EventInputFill` comment names the new payload. Nothing else changed.
- `frontend/bindings/**`: regenerated, not hand-edited.

**#131: double-click on a History row**
- `frontend/src/components/HistoryList.svelte`:
  - The row's `ondblclick` calls the existing `use(h)`, unless the target is inside a button (Use, Copy, Delete, Show more).
  - The row's `onmousedown` prevents the default on the second press (`detail >= 2`) outside a button, so a double-click selects no text and a drag still does.
  - The Use button's styling is unchanged.

## Design decisions

- **One F pass despite the scope cap.** The change touches more than 6 files across the Go backend, the window and a script, which is over the cap. I did not split it, because:
  - The brief makes this one run and one PR.
  - A reviewed the plan whole and said to split along the stories only if needed.
  - T's RED covers both stories, so a `scope-cap-split` stop would have discarded a valid RED.
- **A typed `model.Trigger`, not a plain string.** The bindings generate a `Trigger` enum from it, so the window imports the words and never re-declares them. This answers A's warn #10 against hand-written contract copies. The backend still treats the field as untrusted, through the allow-list in `triggerWord`.
- **The trigger is passed as an argument at the explicit entry points** (`translateWithSwitch(trigger)`), not set as hidden state before a no-argument call. The automatic path, swap and translate-original call `doTranslate` without the wrapper, so they set `nextTrigger` themselves, as `nextAuto` is set. Every path into `doTranslate` sets the word, and `doTranslate` resets it.
- **`recordOutcome` takes the result line and the history decision out of both outcome switches** (A warn #6). The switches keep only their payloads and their existing error and analytics lines. It runs before the emit, as the save did, so the "history is written before the result event" ordering still holds.
- **`logEngineEnded` is kept as a thin wrapper over `logEngineResult`** for `context_translate.go` and `back_translate.go`. They have no history, and their call sites stay unchanged. Their cancel lines now carry `outcome=cancelled|superseded` and the new result message instead of the old `translate_engine_cancelled` message and `cause=`. `log.translate_engine_cancelled` is still used by `engine/apple_darwin.go`, so the key stays.
- **The superseded reason.** A request that a newer one replaces while it runs gets `history=skipped reason=superseded` at the request's own level. Without it, a manual request superseded by another (a fill during a running translation) would be listed by the gap tool with no reason. The result line for superseded stays at Debug, per the #109 rule.
- **`autoLast` in the auto-history state.** When every engine of an automatic request fails or is cancelled, nothing is held. The window still commits that request's id. Without `autoLast`, that commit would log a false `auto_superseded` at Info. With it, the commit of the newest automatic request that holds nothing logs nothing more: its Debug request, result and history lines already tell it. This also keeps the flood test's Info count independent of failures.
- **`saveHistory` returns nothing.** A warn #5 suggested returning its outcome. No caller reads it: `CommitAutoHistory` keeps its contract of "how many results it handed to the history", and the tests read the log. So I left out a return value that nothing would use.
- **The declined commit clears `autoCommit`.** Otherwise a second `commitAutoNow`, for example on window close after the timer fired, would report the same request twice. Any later request replaces `autoCommit` anyway, so no commit is lost.
- **Gap tool keying.** A request is any id with a `trigger=` line or a `history=` line. Other lines that carry `request=` (back-translate, context retranslation, duplicate-report) are ignored, so they are never reported as false gaps.

## Reuse / extend-vs-new

This follows A's Reuse map (handoff-A.md). There is no parallel log, store or event.
- **kai.log through `slog`** in the #16 pattern: localized message, literal ASCII keys, and `buildinfo.LogAttrs()` on the request and window lines.
- **`saveHistory`** is still the only history writer, and it now also writes the only `history=saved` line.
- **`auto_history.go`** owns the auto skip reasons.
- **`logEngineEnded`** was extended into `logEngineResult`, the one per-engine logger.
- **`model.TranslateRequest`** gained `Trigger`.
- **`EventInputFill`'s payload** became a struct in the `HistoryUsePayload` pattern. There is no second fill event.
- **`TranslateWrapper`** gained `ReportHistorySkipped`, in the `ReportSourceSwitchSkipped` pattern, and reuses `sanitizeSkipReason`.
- **`HistoryList.svelte`'s `use()`** handles the double-click, so there is no second `EventHistoryUse` emit.
- **New objects:**
  - `scripts/history-gaps.sh`. The AC asks for it, and A justified it.
  - `internal/translate/activity_log.go`. This is a file, not a new subsystem: it holds the shared helpers A #6 asked for, plus the moved `logEngineEnded`.

## Architecture notes for A

- **Contract changes:**
  - `TranslateRequest` gains `trigger`, with new type `model.Trigger`.
  - The `EventInputFill` payload changes from `string` to `events.InputFillPayload`. The registration, both emit sites and the window changed together.
  - New binding `TranslateWrapper.ReportHistorySkipped(requestID, reason)`.
  - These are public-interface changes, so I report `archChanged: true`.
- **New dependency edge:** `internal/hotkey` now imports `internal/model`. `events` already imports `model`, so the direction is unchanged: low-level model, imported upward.
- **The history.db schema is unchanged.** There is no request_id column. The join is the `row=` in the log line.
- **Generated bindings were regenerated with wails3 v3.0.0-beta.24.** That is the go.mod and Makefile pin. The machine's installed `wails3` is beta.25, so I ran the generator through `go run github.com/wailsapp/wails/v3/cmd/wails3 generate bindings -clean=true -ts -i`. The diff holds only the expected additions: the `Trigger` enum, the `trigger` field, `InputFillPayload`, `ReportHistorySkipped`, the `ShowHistory` doc line, and the `kai:input:fill` event type. I reverted the go.sum lines `go run` added for the generator's own dependencies. CI's `make bindings` uses the installed binary and does not touch go.sum.
- **Log levels:**
  - Automatic requests: the request, result and in-flight history lines are at Debug. The settled commit or drop is at Info.
  - Superseded results are at Debug.
  - Everything else is at Info.

## Deviations from spec / wireframe

- There is no wireframe (no handoff-D).
- The trigger words for swap, translate-original, paste, the detected-source retry and the screenshot retranslate were F's choice, as T left them open: `swap`, `original`, `paste`, `detected_source` and `screenshot_retranslate`.
- New skip-reason words beyond T's pinned set: `superseded` and `store_failed`, both explained above.
- An empty trigger is logged as `none`, and a non-word as `invalid`.
- #128's optional text hash and full-text setting were not built, per A warn #8. S settles them.
- Not built: action lines for window shown or hidden, engine toggled, and screenshot start or cancel. T left these unpinned (see "Known issues").

## Tier 1 self-check (incl. tests now GREEN)

All commands were process-guarded and run from the worktree.

- **Swift bridge build** (`pkg/swiftbridge/scripts/build.sh`): exit 0.
- **`go test -vet=off ./internal/... ./pkg/... -count=1`**: every package ok, including `internal/translate` (the 8 activity-log tests), `internal/service` (the 4 new tests), `internal/hotkey` (the 7 updated tests) and `internal/i18n` (locale parity and merge tests).
  ```
  ok  cnb.cool/dtapp/kai/internal/hotkey     0.063s
  ok  cnb.cool/dtapp/kai/internal/i18n       0.035s
  ok  cnb.cool/dtapp/kai/internal/service    1.294s
  ok  cnb.cool/dtapp/kai/internal/translate 13.380s
  (all 20 packages ok)
  ```
- **Root package, outside the suite** (T's test #14): `go test -vet=off . -run InputFillIsRegistered -count=1` passes, `ok cnb.cool/dtapp/kai 0.033s`. It ran after a local `pnpm --dir frontend build`, so `frontend/dist` (gitignored) existed for the embed.
- **`pnpm --dir frontend test`**: `Test Files 4 failed | 79 passed (83); Tests 5 failed | 903 passed (908)`.
  - All of T's new and migrated tests pass: historyListScreen #131 (5), translateTrigger (8), mountedSourceSwitch and mountedSourceCorrection.
  - The 5 failures are existing source-text regex tests that pin the old call shape. They are listed below for T.
- **`bash scripts/history-gaps.test.sh`**: `PASSED` (10/10 ok).
- **`pnpm --dir frontend build`**: built.
  - Two a11y warnings, both from before this change: the divider `<div>`, and the History `<li>` with `onclick` but no key handler. The row already had its `onclick` and Enter-to-use.
- **`prettier --check`**: clean on the three touched frontend source files, after `prettier --write` on TranslateWindow.svelte, which changed only my lines.
- **`gofmt -l internal`**: clean.
- **`go vet ./internal/...`**: only the 4 `non-constant format string` warnings `service.go` already had. The suite runs with `-vet=off`.
- **Not run:** svelte-check. It cannot start here, with `TypeScript 7 support currently requires both TypeScript 7 and TypeScript 6 installed`. That is an environment issue, not caused by this change.
- **Release-script tests** (`release`, `release-ask-ai`, `install-release`): see the addendum at the end of this file.

## Evidence appendix

`docs/handoffs/0214-run-b-history/evidence.md`. It covers these facts:
- `InsertHistory` returns the row id, and `FindByKey` returns the duplicate's id.
- Wails panics on a registration and payload mismatch.
- The shapes of the window's and the backend's request ids.
- Rotated log naming and compression.
- The log and History paths.
- `commitStillValid`.

## Tests that look wrong (for T)

These five existing tests match TranslateWindow.svelte's source text against the no-argument call shape. Issue #128's contract (T's handoff: "the window sends `trigger`: button, `cmd_enter`, a fill's `source`") needs each entry point to name its trigger. Their intent still holds: the button, Cmd+Enter and the fill go through `translateWithSwitch`, never `doTranslate`. Only the literal text changed. I did not edit them.

1. **`autoSourceSwitch.test.ts`**, "the Translate button and Cmd+Enter translate with the switch". It expects `/onclick=\{translateWithSwitch\}/`.
   - The markup is now `onclick={() => translateWithSwitch(Trigger.TriggerButton)}`.
   - Its `handleTranslateShortcut` `toContain('translateWithSwitch(')` check still passes.
2. **`sessionRetention.test.ts`**, "EventInputFill still replaces the text and translates". It expects `/translateWithSwitch\(\)/`. The handler now calls `translateWithSwitch(fill.source)`.
3. **`sourceUndo.test.ts`**, "the EventInputFill handler goes through setSource before translating". It searches for `indexOf('translateWithSwitch()')`, which is now `-1`. The order it means to check still holds: `setSource(text, 'program')` comes before `translateWithSwitch(fill.source)`.
4. **`translateShortcut.test.ts`**, "only calls doTranslate when not already awaiting and there is input (matches the button)". It expects `/translateWithSwitch\(\)/`. The call is now `translateWithSwitch(Trigger.TriggerCmdEnter)`.
5. **`translateShortcut.test.ts`**, "the primary Translate button includes a muted ⌘⏎ hint, only while actionable". It anchors on `markup.indexOf("onclick={translateWithSwitch}")`. The anchor is now `onclick={() => translateWithSwitch(Trigger.TriggerButton)}`, and the hint markup around it is unchanged.

A pattern such as `/translateWithSwitch\(/`, or the new literal, restores each test's intent.

There is also T's note 3: the other TranslateWindow test files mock `translatewrapper.ts` without `ReportHistorySkipped`. None of them hit a declined commit in this run, since all of them pass. A future test that does would need the mock export.

## Known issues

- **The suite is not fully GREEN until T updates the 5 source-shape tests above.** Everything else is green.
- **Not built: action lines for window shown or hidden, engine toggled, and screenshot start or cancel.** #128's item 1 lists them. T did not pin them, and `ToggleEngineEnabled` needs a running app to test.
  - Hotkey triggers and clipboard reads were already logged.
  - History opened and settings changed are now logged.
  - S should judge the rest against #128.
- **#128 AC2 (a day of use where every row matches) and #131 AC3 (checked on the installed app) are hand checks.** They belong to U, S and the operator. `scripts/history-gaps.sh` is the tool for AC2.
- **At the default Info level, an automatic request that every engine failed or cancelled leaves no line at all.** Its lines are at Debug by the no-flood rule. This is consistent, because the gap tool sees no request line for it either. A user who wants those lines sets the log level to debug.

## Files changed

Production:
- internal/model/model.go
- internal/events/events.go
- internal/hotkey/manager.go
- internal/translate/activity_log.go (new)
- internal/translate/service.go
- internal/translate/auto_history.go
- internal/service/translate_wrapper.go
- internal/service/window_wrapper.go
- internal/service/config_wrapper.go
- internal/i18n/locales/split/en-US/logs.json
- internal/i18n/locales/split/zh-CN/logs.json
- internal/i18n/locales/en-US.json (generated by scripts/merge-go-i18n.sh)
- internal/i18n/locales/zh-CN.json (generated by scripts/merge-go-i18n.sh)
- main.go
- scripts/history-gaps.sh (new)
- scripts/test-unit.sh
- frontend/src/components/TranslateWindow.svelte
- frontend/src/components/HistoryList.svelte
- frontend/src/utils/events.ts

Generated (`frontend/bindings`, outside `pathSets.production`, covered by `pathSets.app`):
- frontend/bindings/cnb.cool/dtapp/kai/internal/events/index.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/events/models.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/model/index.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/model/models.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts
- frontend/bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts
- frontend/bindings/github.com/wailsapp/wails/v3/internal/eventdata.d.ts

Handoff directory: handoff-F.md, evidence.md (new), and a decisions.md entry.

## Addendum: release-script tests

Run in the same process-guarded call as the rest of the Tier 1 check:

```
release=0
release-ask-ai=0
install-release=0
history-gaps=0
```

Every part of `scripts/test-unit.sh` passes, except the 5 flagged frontend source-shape tests.
