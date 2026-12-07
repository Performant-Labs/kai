# Handoff-A-dup: Phase 7 - Run L: LLM engines with stored keys (#220)  (anti-duplication gate)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Diff base:** 3acdd09 (brief commit)   **Diff head:** 31442e7
**Reuse map:** N/A (no survey.md; the brief plus the "Reuse path" in `handoff-A.md` act as the map)
**Verdict:** PASS

## Summary
F extended the one existing decorator, `secretRedactor` / `WithSecrets` in `internal/engine/secrets.go`, and built no parallel path. The one new type, `secretPromptRedactor`, is unexported, embeds `*secretRedactor` and declares only `Prompt`. That is the second-wrapper shape the brief names (AC1) and `handoff-A.md` approved. It reuses `withText` and the single replacer built in `WithSecrets`.

## Checks against the Reuse path
- Extend `secretRedactor`, no re-declaration: `Name`, `Translate`, `SupportsAutoSource` and `notConfigured` are promoted through the embedded pointer. Nothing is copied. OK.
- The replacer is built once, before the type is chosen. The `len(distinct) == 0` early return stays first, so an engine with no secret is returned bare. OK.
- `Prompt` uses `withText(r.replacer.Replace(err.Error()), err)`, the same rule as `Translate`, and returns the answer unchanged. OK.
- `WithSecrets` keeps the `Translator` return type, and no exported symbol is added. OK.
- Untouched, as required: `internal/service/engine_wrapper.go`, both `Prompter` assertions in `context_translate.go`, and `prompter.go`. No `Unwrap`/`AsPrompter` escape hatch. OK.
- Sweep re-checked by grep over non-test code: type assertions on a `Translator` exist only at `engine.go:31` (autoSource), `notconfigured.go:49` and `context_translate.go:172,193` (Prompter), plus the new `secrets.go:72`. All three optional interfaces are now visible through the wrapper. No other decorator of `Translator` exists. OK.
- Tests reuse the existing harnesses: `promptEngine` embeds the existing `fakeEngine` (`errors_test.go`), and the `internal/translate` test uses the existing `newContextService` and `fakeLLM`. No second plain fake was created. Key-shaped strings are assembled at run time. OK.
- File scope is within the brief's "In" list (secrets.go, tests, CHANGELOG, handoff dir). The frontend and lockfiles are not touched.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/engine/secrets.go:~63,~99` | The redact-and-wrap line `withText(r.replacer.Replace(err.Error()), err)` now appears in both `Translate` and `Prompt`. It is a one-line rule, and the brief asks for the "same rule", so this is not a parallel path. If a third method is ever added, extract a small `redact(err)` method on `secretRedactor`. | None now; optional follow-up. |

No duplication; extension is clean. No architectural drift found.

## Notes for F
None (PASS).
