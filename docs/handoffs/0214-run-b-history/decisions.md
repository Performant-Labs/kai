# Decisions: Run B: history (#214: #131, #128)

## A (architecture review, up front) — 2026-12-04T14:16:04-0700
- **Decided:** PASS, with 8 warn findings and no blocks (see `handoff-A.md`). The run has no survey, so the Reuse & Analogous-Feature map in `handoff-A.md` serves as the map for this run.
  - #128 extends kai.log through `slog`, using the issue #16 pattern: an i18n message, literal ASCII attribute keys and `buildinfo.LogAttrs()`. There is no new log, store or analytics path.
  - The trigger travels on `model.TranslateRequest`. An action that happens only in the window reaches kai.log through a `TranslateWrapper` `Report*` method that takes a sanitized fixed word.
  - The history line is written in `saveHistory` alone, which also takes the request id and the returned row id. The auto skip reasons are logged in `auto_history.go`. The history.db schema does not change.
  - #131 adds a row `ondblclick` that calls the existing `use()` in `HistoryList.svelte`, and the buttons are guarded against `dblclick` bubbling.
- **Assumed:**
  - The story issues #131 and #128, as the brief names them, are the plan's authority.
  - No design phase ran (there is no handoff-D.md in the run directory), so #131 has no approved restyle of the "Use" button.
- **Hedged:**
  - The codebase is inconsistent about attribute keys: 33 call sites localize them and 28 use literal keys. So the literal-key rule for #128 is a warn and not a block.
  - Whether the AC's "request line for each trigger" for auto is met at commit or drop time is left to T and S.
  - Where the gap tool goes (a `scripts/` script or a `docs/` recipe) depends on the write boundary. This review did not check that boundary.
- **Evidence:** I read the following:
  - `brief.md`, and issues #131 and #128 through `gh issue view`.
  - `internal/translate/service.go` (1-140, 215-300, 495-710, 1150-1194), `auto_history.go` and `source_switch.go:60-100`.
  - `internal/service/translate_wrapper.go` and `translate_wrapper_skip_test.go:1-50`.
  - `internal/logutil/logutil.go`, `internal/analytics/analytics.go:1-80`, `internal/i18n/i18n.go:60-160` and `logs_content_guard_test.go`.
  - `internal/historystore/schema.sql` and `query.sql`.
  - `frontend/src/components/HistoryList.svelte:180-300, 405-480`, `HistoryScreen.svelte`, `TranslateWindow.svelte:1160-1290` and `frontend/src/runtime/frontendLog.ts`.
  - `main.go:880-940`, and the grep counts of localized against literal slog attribute keys.

## A (architecture review, up front, this round) — 2026-12-04T15:06:00-0700
- **Decided:** PASS, with 11 warn findings and no blocks (see `handoff-A.md`, rewritten this round). This pass replaces the earlier uncommitted `handoff-A.md` draft and its entry above. As before, the Reuse & Analogous-Feature map in `handoff-A.md` serves as this run's map.
  - #128 extends kai.log through `slog`, in the #16 pattern: an i18n message, literal ASCII attribute keys and `buildinfo.LogAttrs()`. There is no new log, store or analytics path.
  - The trigger travels on `model.TranslateRequest`. The window carries it from each call site to the request the way `nextAuto` is carried. A fill's source reaches the window by changing `EventInputFill`'s payload to a struct, in the `HistoryUsePayload` pattern. The registration and both emit sites change together. There is no second fill event and no matching by timing.
  - The history line is written in `saveHistory` only. That covers all four of its callers, including the single-engine `Translate`, which gets a `newRequestID()`. It takes the request id and returns its outcome. The auto skips are logged in `auto_history.go`. The window's own declined commit reaches kai.log through one `TranslateWrapper` `Report*` method, which sanitizes the request id with its own check. The history.db schema does not change.
  - There is one per-engine result logger, extended from `logEngineEnded`, and one request-line helper, shared by both fan-outs.
  - #131 adds a row `ondblclick` that calls the existing `use()`, with the buttons (including "show more") guarded against `dblclick` bubbling.
- **Corrected from the earlier draft:**
  - The window, config and engine wrappers log only failures today. They are the seams for the new action lines, not existing action logging.
  - The locale path is `internal/i18n/locales/split/{en-US,zh-CN}/logs.json`.
  - `saveHistory` has four callers, not three.
- **Assumed:**
  - Issues #131 and #128, as the brief names them, are the plan's authority.
  - No design phase ran (there is no handoff-D.md), so #131 has no approved restyle of the "Use" button.
  - The history.db path is `~/.kai/data/history.db`, per the `main.go:145-146` comment.
- **Hedged:**
  - Attribute keys are mixed in the codebase (33 localized call sites against at least as many literal ones), so the literal-key rule is a warn.
  - Whether the auto "request line for each trigger" is met at commit or drop time is left to T and S.
  - Whether the short text hash needs a key, or can be dropped, is left to S against #128.
  - Not verified: whether the F stage's write boundary allows the regenerated `frontend/bindings/**`. It is covered only by `pathSets.app`, the CI bindings-drift gate requires it, and no commit since `bfcc956` has changed it. This is flagged as warn #10.
- **Evidence:** I read the following:
  - `brief.md`, and issues #131 and #128 through `gh issue view`.
  - The release's `architecture-reviewer.md`, `workflow-coding-pipeline.md` (the phase table), `pipeline-conventions.md` §1 and `architecture/design-patterns.md` (severity rules).
  - `internal/translate/service.go` (215-300, 495-715, 780-830, 985-1060, 1140-1194), `auto_history.go` and `source_switch.go:60-95`.
  - `internal/service/translate_wrapper.go` and `translate_wrapper_skip_test.go:1-60`, plus `config_wrapper.go:95-125` and grep of the window and engine wrappers.
  - `internal/model/model.go:234-265`, `internal/events/events.go`, `main.go:85-102,143-150` and `internal/hotkey/manager.go:195-320`, plus grep for the hotkey log lines.
  - `internal/logutil/logutil.go` and `internal/settings/service.go:90-130,288-294`.
  - `internal/historystore/query.sql`, `query.sql.go:99` and `store.go:80`.
  - `internal/i18n/locales/split/*/logs.json` and `logs_content_guard_test.go`.
  - `frontend/src/components/HistoryList.svelte:180-537` and `TranslateWindow.svelte` (130-150, 590-602, 855-960, 1150-1300), plus `translateProgress.ts:31-35`.
  - `.aftersight/project.json`, `Makefile` (bindings target and pin), `.github/workflows/push.yml:142-155`, and `git log` of `frontend/bindings` since `bfcc956`.

## T (Phase 4, RED) — 2026-12-04T15:35:20-0700
- **Decided:** RED is valid (see `handoff-T-red.md`). Tests were authored in the following places:
  - `internal/translate/activity_log_test.go`: 8 tests.
  - `internal/service/activity_log_test.go`: 4 tests.
  - `internal/hotkey/manager_test.go`: 7 tests updated or rewritten for the fill payload.
  - `main_input_fill_event_test.go`: 1 test.
  - `frontend/src/components/historyListScreen.test.ts`: 5 tests (#131).
  - `frontend/src/components/translateTrigger.test.ts`: 8 tests.
  - 14 fill fire sites migrated to `{text, source}` in `mountedSourceSwitch.test.ts` and `mountedSourceCorrection.test.ts`.
  - `scripts/history-gaps.test.sh`: 10 checks.
  
  The words were settled where A left them open:
  - Skip reasons are snake_case (`auto_superseded`, `auto_not_committed`), not the issue's hyphens, to match `sanitizeSkipReason` and `ErrorKind*`.
  - Trigger words: `button`, `cmd_enter`, `auto`, `copy_key`, `auto_clipboard`, `double_copy`, `screenshot`.
  - Log keys: `request`, `trigger`, `from`, `to`, `engines`, `runes`, `engine`, `outcome`, `error_kind`, `history`, `row`, `reason`, `action`.
  - The window method is `TranslateWrapper.ReportHistorySkipped(requestID, reason)`. The gap tool is `scripts/history-gaps.sh --logs DIR --db FILE`.
  - Auto "request line for each trigger" (A's hedge): the request and result lines are at Debug. At Info, only the settled commit or drop is logged. The flood test compares Info line counts for bursts of 2 and 12.
- **Assumed:**
  - The trigger reaches the backend as the JSON field `trigger` of `TranslateRequest`. The tests build requests from JSON, so they do not depend on the Go field name.
  - `EventInputFill`'s payload JSON is `{text, source}`, and the hotkey tests read it as JSON.
  - `history.db`'s table is `history(id, …)`, per `internal/historystore/schema.sql`.
- **Hedged:**
  - The action lines for window shown/hidden, engine toggled and screenshot start/cancel are not pinned. `ToggleEngineEnabled` needs a running app (`w.app.Event`). S checks them against #128 item 1.
  - The three #131 click and double-click guards, and the "commit reports nothing" guard, pass today by design. They are guards on F's change, not RED.
  - `scripts/test-unit.sh` is a production path, so F wires `history-gaps.test.sh` into it.
  - The main-package test is outside `scripts/test-unit.sh` (which tests `./internal/... ./pkg/...` only).
- **Evidence:**
  - Runs, all process-guarded:
    - `bash scripts/test-unit.sh`: exit 1.
    - `go test ./internal/... ./pkg/...`: only hotkey (6), service (build failed: `ReportHistorySkipped` undefined) and translate (8) fail.
    - Service tests under a scratch `-overlay` stub: only the 4 new tests fail.
    - main test under a dist overlay: registered type `string`.
    - Frontend: 22 failed / 886 passed, all in the 4 named files.
    - Release-script tests: exit 0.
    - `history-gaps.test.sh`: exit 1, because the tool is absent.
  - The gap test passed 10/10 against a throwaway correct implementation in scratch, and 6 checks failed against a broken one.
  - Scratch overlays and fixtures were deleted.

## T (Phase 4, RED, second pass) — 2026-12-04T15:58:06-0700
- **Decided:**
  - RED is valid. The first pass's suite is kept unchanged. A review against the brief, A's map and the handoff's contract found no test that is green before the feature, fails for a setup reason, or duplicates another.
  - Two corrections to `handoff-T-red.md`, recording only:
    - The flood test pins an auto stash replaced by another auto stash below Info. It was described as "not pinned".
    - `main_input_fill_event_test.go` is run by no suite or CI step. `make test-go` covers `./internal/... ./pkg/...` only, and CI just compiles the root package. T runs it explicitly at RED and at GREEN.
- **Assumed:** the first pass ended before it returned its verdict, which is why the phase was asked again. Its staged files were complete and consistent with its record.
- **Hedged:** the root-package registration test depends on T running it at GREEN. A missed registration change would otherwise surface only as a Wails panic on the first fill, which U would hit.
- **Evidence:** every run was process-guarded.
  - `go test -vet=off ./internal/... ./pkg/... -count=1`: hotkey 6, service build failed, translate 8. All other packages pass.
  - Service with a scratch `-overlay` stub: 4 failing tests, at `activity_log_test.go:35,53,67,93`.
  - `go test -overlay <dist> . -run InputFillIsRegistered`: "already registered with data type string".
  - `pnpm --dir frontend test`: 22 failures in historyListScreen (2), translateTrigger (7), mountedSourceSwitch (4) and mountedSourceCorrection (9).
  - Release-script tests: exit 0. `history-gaps.test.sh`: exit 1, because the tool is absent.

## F (Phase 5, implementation) — 2026-12-04T16:33:34-0700
- **Decided:**
  - Implemented in one F pass, not split. The scope is over the cap (Go backend, window, bindings, a script), but the brief makes this one run and one PR, A passed it whole, and T's RED already covers all of it, so a split would discard a valid RED.
  - The trigger is a typed `model.Trigger` with `Trigger*` constants, so the bindings generate a TS enum the window imports: no hand-written copy of the words. Words beyond T's set: `paste`, `detected_source`, `swap`, `original`, `screenshot_retranslate`. The backend logs a word outside the set as `invalid` and an empty one as `none`.
  - One logging file, `internal/translate/activity_log.go`: `logRequest` (called by TranslateMulti, Translate and translateAllStream), `logEngineResult` (the per-engine line, which `logEngineEnded` now wraps for the context and back translations), the history-line helpers, and `recordOutcome`, which both fan-outs and Translate call once per engine. It writes the result line and then saves, holds, or logs the skip, so neither switch repeats it.
  - `saveHistory(requestID, res)` is the only writer of `history=saved row=N`. It also logs `identity`, `duplicate row=<dup>` and `store_failed`. It returns nothing: no caller needs its outcome.
  - Auto history: a held result replaced by a newer automatic one logs `auto_superseded` at Debug. A manual drop and a commit of a replaced id log it at Info. A new field, `autoLast`, keeps a commit of the newest automatic request, whose engines all failed or were cancelled, from being mislabelled `auto_superseded`. A request that is superseded while it runs logs `history=skipped reason=superseded` at its own level.
  - In the window, `translateWithSwitch(trigger)` and `translateIfSwitched(text, trigger, detected)` take the word. Swap, translate-original and auto set `nextTrigger` directly. `doTranslate` reads and resets it. A declined auto commit clears `autoCommit` and calls `ReportHistorySkipped` once.
  - #131: the row's `ondblclick` calls `use()` unless the target is inside a button. A row `onmousedown` with `detail >= 2`, outside a button, prevents the default, so a double-click does not select text and a drag still does.
  - Settings changed: `SaveConfig` logs `keys=` with the sorted JSON names whose encoded value changed, never the values.
- **Assumed:** CI's `make bindings` runs wails3 v3.0.0-beta.24 (`Makefile` tool-deps pin). The machine has beta.25, so the bindings were generated with `go run github.com/wailsapp/wails/v3/cmd/wails3`, the go.mod version (beta.24). The go.sum lines that `go run` added were reverted.
- **Hedged:** five existing source-text tests pin the old no-argument call shapes (`onclick={translateWithSwitch}`, `translateWithSwitch()`). They fail now, and they are flagged for T in handoff-F.md, not edited. svelte-check cannot start in this environment (a TypeScript 7/6 install mismatch), so the window was compiled with `vite build` and not type-checked.
- **Evidence:** `go test -vet=off ./internal/... ./pkg/... -count=1` all ok. `go test -vet=off . -run InputFillIsRegistered` ok. `pnpm --dir frontend test`: 903 passed and 5 failed, all 5 flagged source-shape tests. `history-gaps.test.sh` PASSED 10/10. `pnpm --dir frontend build` ok. Facts in unchanged code: `evidence.md`.

## T (Phase 7, GREEN + Tier 2) — 2026-12-04
- **Decided:**
  - Repaired the 5 source-shape tests F flagged, changing only the literal call shape (and pinning the trigger word for the button and Cmd+Enter). No production code touched.
  - Verdict PASS: `bash scripts/test-unit.sh` exits 0 (Go all ok, frontend 908/908, release and gap-tool script tests pass), root-package `InputFillIsRegistered` passes.
- **Assumed:** svelte-check being unrunnable (TypeScript 7/6 mismatch) is an environment issue, not caused by this change; `vite build` compiled the window.
- **Hedged:** the unbuilt action lines (window shown/hidden, engine toggled, screenshot start/cancel) are left to S against #128 item 1. #131 AC3 and #128 AC2 are hand checks, so the PR should use `Refs` for them.
- **Evidence:** the two mutations (removing `ondblclick`, breaking `triggerWord`) made 2 and 1 tests fail, and were reverted. A prettier pass reformatted unrelated lines in `sessionRetention.test.ts`; that file was reset and given a one-line change.

## A-dup (Phase 8) — 2026-12-04
- **Decided:** PASS. F extended `saveHistory`, `auto_history.go`, `model.TranslateRequest`, the `EventInputFill` payload, `TranslateWrapper` and `use()`. No parallel log, store, history writer or fill event. The five risks A named at the plan review were each checked and are clean.
- **Assumed:** the Reuse map in handoff-A.md stands in for a survey.md, because the run has none.
- **Hedged:** three `warn` findings (the new `sanitizeRequestID`, the log output added to the uncalled `Translate` binding, and the new `activity_log.go` file) pass, with no follow-up needed.
- **Evidence:** read the full diff of the Go, window and list changes against 7a86481; `activity_log.go` read in full; the bindings diff is generated output.

## T (Phase 7 rework, test-only, from S) — 2026-12-04
- **Decided:** added three subtests in `internal/translate/activity_log_test.go` for the branches S showed untested (`superseded` history line, `store_failed`, `autoLast` in `CommitAutoHistory`). No production code touched. Verdict PASS.
- **Assumed:** closing the history store before a translation is a faithful way to drive `InsertHistory` to fail (the ignored `FindByKey` error leaves dup 0, so the insert is reached).
- **Hedged:** none.
- **Evidence:** each of S's three mutants, rebuilt as scratchpad overlays, fails exactly its new subtest and nothing else; the subtests pass 20 times under `-race`; `bash scripts/test-unit.sh` exits 0 (Go all ok, frontend 908/908, script tests PASSED).
