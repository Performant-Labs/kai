# Handoff-A: Phase 3 - Run L: LLM engines with stored keys (#220)  (up-front plan review)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Brief reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/brief.md (commit 3acdd09)   **Reuse map:** N/A (this run has no survey.md, so the brief's "The defect", "Done when" and "Files" sections are the map; the "Reuse path" below is what A holds F to at Phase 7)   **Wireframe:** N/A (uiSurface: false)
**Verdict:** PASS

## Summary

PASS. The brief extends the one existing `Translator` decorator, `secretRedactor` in `internal/engine/secrets.go`. It leaves registration (`internal/service/engine_wrapper.go:122`) and both `Prompter` call sites (`internal/translate/context_translate.go:172,193`) as they are, which is the fix the `WithSecrets` doc comment already asks for (`secrets.go:29-32`). Go cannot add a method to a type only for some values, so a second wrapper type that embeds `secretRedactor` and adds only `Prompt` is the smallest shape that holds. It follows the decorator's own pattern and needs no new layer, package or exported type. A repo-wide sweep confirms the brief's list: code asserts exactly three optional interfaces on a `Translator` value, and the wrapper hides only `Prompter`. There are five warns and no blocks.

## Findings

| # | Severity | Plan element | Drift dimension | Finding | Suggested fix |
|---|---|---|---|---|---|
| 1 | warn | "Update the `WithSecrets` doc comment to name every forwarded interface" (Done when 3) | pattern consistency / abstraction level | The two interfaces forwarded today are **default-valued**. When an engine does not implement one, its predicate still gives an answer: `SupportsAutoSource` gives true (`engine.go:30-35`) and `IsNotConfigured` gives false (`notconfigured.go:48-53`). So `secretRedactor` implements both methods for every engine and delegates to the predicate (`secrets.go:69,72`). `Prompter` is **presence-signalled**: the callers' type assertion is the answer, and there is no predicate. It is the first interface that needs a separate wrapper type. A second presence-signalled interface would double the types (2^n). If the doc comment only lists names, the next author will not know which of the two shapes a new interface needs. | In the updated doc comment, name all three interfaces and state the rule: a default-valued interface is forwarded by a method that always delegates to its predicate; a presence-signalled one gets a wrapper type that `WithSecrets` chooses by asserting on `t`. Add one sentence that a second presence-signalled interface is the point to reconsider the shape. No code change beyond that. |
| 2 | warn | `secretPromptRedactor` "embeds it and adds `Prompt`" (Done when 1) | abstraction level / duplication | The prompt variant must reuse everything else. If it re-declares `Name`, `Translate`, `SupportsAutoSource` or `notConfigured`, or keeps a copy of the replacer setup, that is a second copy of the decorator. `Prompt` must also use the same error rule as `Translate` (`secrets.go:61-65`): `withText(r.replacer.Replace(err.Error()), err)` on error, with the answer passed through unchanged. | Embed `*secretRedactor` (or the value) so its four methods are promoted, and declare only `Prompt`. Build the replacer once in `WithSecrets` and choose the type after that. Keep `WithSecrets` returning `Translator`, with the new type unexported. A-dup checks this. |
| 3 | warn | "`secrets_test.go` or a new test file in `internal/engine`" (Files) | naming and file structure | `secrets_test.go` does not exist. The four `WithSecrets` tests and their fakes, `fakeEngine` and `noAutoEngine`, are in `internal/engine/errors_test.go:133-200` (package `engine`). If a new file declares a second plain fake translator, the test fakes are duplicated. | Either file is acceptable. A new `secrets_test.go` is fine, since it is the Go home next to `secrets.go`. Reuse `fakeEngine` (same package) and make the Prompter fake embed it the way `noAutoEngine` does (`errors_test.go:145-148`). Do not move the existing tests in this run. |
| 4 | warn | Secret-shaped literals in the new tests (Done when 5) | cross-cutting (secret scan) | Existing tests build key-shaped strings at run time so the committed source holds no literal key (`errors_test.go:154-155`, `engine_wrapper_notconfigured_test.go:97-98`: `"sk-"+"live-…"`). If a new test writes a literal `sk-…` key, the repository's secret scan can trip. | Assemble every key-shaped value at run time, as the neighbouring tests do, in both `internal/engine` and `internal/translate`. |
| 5 | warn | Guard test (Done when 4) and end-to-end test (Done when 5) | pattern consistency | (a) The brief's example guard wraps only the three LLM constructors. The regression it guards against is any optional interface on any credentialed engine, and the repo already has that shape: `correct_test.go:75-84` builds every translator constructor with an empty config. (b) Two call sites assert `Prompter`: the selected engine at `context_translate.go:172` and the cloud fallback loop over `cloudPromptEngines` at `:193`. An end-to-end test of only one leaves the other's wrapped path unproven. The harness `newContextService` plus `fakeLLM` (`context_translate_test.go:21-70`) handles both without a new seam. | (a) Base the guard on the `correct_test.go:75-84` list. Gemini comes from `NewGemini` with an `HTTPClient`, as in `errors_test.go:48`. For each engine, compare the bare and wrapped answers for `Prompter`, `SupportsAutoSource` and `IsNotConfigured`. (b) Register `engine.WithSecrets(&fakeLLM{name: "openai", …}, key)` and cover both the selected-engine path and the fallback path (a selected non-Prompter engine, with no corrector). Coverage is T's decision; this note only names the seams. |

No block findings. Plan is consistent with existing patterns.

### Sweep (Done when 3), verified now

`grep` for type assertions on `Translator` values in every non-test Go file of the repo, beyond the three packages the brief names:

- `internal/engine/engine.go:31`: `t.(autoSourceSupporter)`. **Forwarded** (`secrets.go:69`).
- `internal/engine/notconfigured.go:49`: `t.(notConfiguredMarker)`. **Forwarded** (`secrets.go:72`).
- `internal/translate/context_translate.go:172` and `:193`: `tr.(engine.Prompter)`. **Hidden**. This is the #220 defect.

`Corrector` (`correct.go:56`) and `OcrEngine` (`engine.go:204`) are separate seams. Production code never asserts them on a `Translator`. `correct_test.go:86` requires that no translator is a `Corrector`, and the wrapper must keep that true (the plan does). `secretRedactor` is the only `Translator` decorator in the repo (`secrets.go:16`; no other struct holds a `Translator` as an inner field). The fix therefore belongs in that decorator and nowhere else.

### Reuse path (the Phase 7 map)

- **Extend** `secretRedactor` / `WithSecrets` in `internal/engine/secrets.go`. A second unexported type adds `Prompt` and nothing else. `WithSecrets` chooses between the two types with `t.(Prompter)`. The `len(distinct) == 0` early return stays first.
- **Reuse** `withText` (`errors.go:75`) for `Prompt`'s redacted error, the same way `Translate` uses it.
- **Do not touch** `engine_wrapper.go` registration, either `Prompter` assertion in `context_translate.go`, or the `Prompter` interface (`prompter.go`). An `Unwrap`-style escape hatch or a new `AsPrompter` helper would be a parallel path that the brief does not justify. It would also skip redaction of `Prompt` errors.
- **Test harnesses**: in `internal/engine`, the `fakeEngine` family in `errors_test.go`. In `internal/translate`, `newContextService` and `fakeLLM` in `context_translate_test.go`.

## Notes for O

None required (PASS). Two warns are worth a sentence to T before RED: warn 5 (cover both `Prompter` call sites, and base the guard on the constructor list in `correct_test.go`) and warn 4 (assemble key-shaped strings at run time).

## Patterns referenced

- `internal/engine/secrets.go` (the decorator and its doc comment rule)
- `internal/engine/engine.go:20-35` and `internal/engine/notconfigured.go:35-53` (the optional interface plus predicate pattern)
- `internal/translate/context_translate.go:168-200` (both `Prompter` call sites)
- `internal/engine/errors_test.go:133-200` and `internal/engine/correct_test.go:75-88` (the existing `WithSecrets` tests, and the list of every translator constructor)
- `internal/translate/context_translate_test.go:21-70` (the context retranslation harness)
