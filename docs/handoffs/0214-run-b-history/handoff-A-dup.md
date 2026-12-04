# Handoff-A-dup: Phase 8 - Run B: history (#131, #128)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0214-run-b-history
**Diff base:** 7a86481d3063f545f1ff1d4742e3f4225da93395   **Diff head:** c0977c9549407c29d2344eaddcbb0bd7b963081a
**Reuse map:** the map inside docs/handoffs/0214-run-b-history/handoff-A.md (there is no survey.md in this run)
**Verdict:** PASS

## Summary
F extended the objects the map named and built no parallel path. The new lines go to kai.log through `slog`, with one history writer (`saveHistory`) and one hold (`auto_history.go`). The trigger rides on `model.TranslateRequest`, and the fill payload became a struct in the `HistoryUsePayload` pattern. The double-click goes through the existing `use(h)`. The only new objects are the gap script (the one new object the map allowed) and `internal/translate/activity_log.go`, which holds the logging that both fan-outs now share. The five things A's handoff named as block risks were each checked and are clean.

## Checks against the five named risks (handoff-A.md, Notes for O)
- **Parallel log or store (#1):** none. No new log file, log package or store. The lines are `slog` lines through the existing `Rotator` in kai.log, with literal keys and `buildinfo.LogAttrs()` as in the #16 line. Analytics and frontend.log are not used. The window's declined commit goes through a `TranslateWrapper` method, as in #16.
- **Trigger by timing, or a second fill event (#2):** none. `Trigger` is a field of `model.TranslateRequest`. The window carries it with `nextTrigger`, set at each way in and read and reset in `doTranslate`, the same as `nextAuto`. `EventInputFill` is still the single fill event. Its registration (`main.go`), both emit sites (`showAndFill` and `copyKeyOutcome`) and the window handler changed together.
- **Second history writer or schema change (#5):** none. `saveHistory` is still the only writer, and it now takes the request id and logs `history=saved row=` or the skip reason. `auto_history.go` still owns the hold, and `CommitAutoHistory` saves through `saveHistory(id, ...)`. There is no schema, sqlc or migration change.
- **Result and request lines written separately in each place (#6):** none. `logRequest` is called from `TranslateMulti`, `Translate` and `translateAllStream`. `recordOutcome` is called once per engine by both fan-outs and by `Translate`, and it replaced the per-arm `logEngineEnded`, `saveHistory` and stash calls. `logEngineEnded` is kept as a thin wrapper over `logEngineResult`, so the two no-history callers (`context_translate.go`, `back_translate.go`) did not change. That is an extension of the old logger, not a copy of it.
- **Hand-written binding types (#10):** none. `frontend/bindings/**` was regenerated, and the window imports `Trigger` and `InputFillPayload` from the bindings. Nothing in `frontend/src` redeclares the words.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/service/translate_wrapper.go` (`sanitizeRequestID`) | A new sanitizer sits beside `sanitizeSkipReason`. It is not a copy of it: the id has a different charset (`[a-z0-9-]{1,64}`) that `sanitizeSkipReason` rejects, and A's finding #3 asked for exactly this. | None needed. If a third sanitizer of the same shape appears, fold them into one table-driven helper. |
| 2 | warn | `internal/translate/service.go` (`Translate`) | `Translate` now opens a request id, a request line and a result line of its own. It reuses `logRequest` and `recordOutcome`, so it is not a parallel path. It adds log output to a binding that no frontend code calls. | None. A's finding #5 prescribed this. A later story could remove the dead binding. |
| 3 | warn | `internal/translate/activity_log.go` | The log helpers moved out of `service.go` into a new file in the same package, beside `auto_history.go` and `source_switch.go`. This matches how the package splits other concerns. It is one owner of the #128 lines, not a second one. | None. |

No duplication; the extension is clean. No architectural drift was introduced beyond what the up-front review settled.

## Notes for F
None (PASS).
