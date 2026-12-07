# Handoff-S: Phase 8 - Run L: LLM engines with stored keys (#220)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Issue:** #246 (story #220; epic #243; refs #48)
**Handoff-T reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/handoff-A.md (and handoff-A-dup.md)
**Handoff-F reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/handoff-F.md
**Spec:** docs/handoffs/0246-run-l-llm-stored-keys/brief.md ("Done when" 1-6, "Files" In/Out)
**Operator-facing report:** N/A (uiSurface false, no visual surface)

## A precondition
Confirmed: handoff-A.md is PASS (0 blocks, 5 warns), and handoff-A-dup.md is PASS (1 optional warn, no drift).

## T precondition
Confirmed: handoff-T-green.md reports no blocking issues. `bash scripts/test-unit.sh` exit 0.

## Browser-tool and visual-diff-tool preconditions
N/A. The brief sets `uiSurface: false`, and the diff touches only Go code in `internal/engine`, one Go test in `internal/translate`, `CHANGELOG.md` and this run's handoff directory. There is no rendered output, so no pixel diff or HTML report applies.

## Preview / spec sanity check
The brief and issue #220 are consistent with the code. The defect is real and the stated rule matches the existing `WithSecrets` doc comment. The spec asks for the smallest shape and names two wrapper types as an example. Nothing contradicts a convention, so there is no ADVISORY-HOLD.

## Spec compliance

I read the production diff (`internal/engine/secrets.go`), both new test files and the CHANGELOG diff myself. I re-ran the targeted tests (below) and the sweep grep independently of F and T.

| # | Requirement (brief) | Compliant | Evidence |
|---|---|---|---|
| 1 | `Prompter` forwarded, only when the wrapped engine has it | YES | `WithSecrets` builds the `secretRedactor`, then returns `secretPromptRedactor` only when `t.(Prompter)` holds (`secrets.go:72-75`); otherwise the plain type. `TestWithSecretsForwardsPrompterAndRedactsItsError` (Prompter present) and `TestWithSecretsDoesNotAddPrompter` (absent) pass. |
| 2 | `Prompt` errors redacted with the `withText` rule; `Unwrap` keeps the original; answer unchanged | YES | `secretPromptRedactor.Prompt` uses `withText(r.replacer.Replace(err.Error()), err)`, the same line as `Translate`. The first test asserts the redacted text byte for byte, `errors.As(*HTTPError)` with `Status == 401`, and the arguments and context reaching the fake. `TestWithSecretsPassesPromptAnswerThrough` pins the answer, with its whitespace and newline, unchanged. |
| 3 | Sweep: list every optional interface asserted on a `Translator`; forward any still hidden; doc comment names every forwarded interface | YES | My own grep (non-test Go, whole repo): `engine.go:31` autoSourceSupporter, `notconfigured.go:49` notConfiguredMarker, `context_translate.go:172,193` Prompter, plus the new `secrets.go:72`. No other `Translator` assertion and no other `Translator` decorator. Only `Prompter` was hidden, and it is now forwarded. The F handoff lists the result. The doc comment names all three interfaces, their two shapes, and the 2^n point to reconsider. |
| 4 | Guard test: fails when an optional interface of a credentialed engine is not visible through `WithSecrets` | YES | `TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine`: 11 subtests over the real constructors (apple, google, deepl, baidu, tencent, youdao, openai, anthropic, gemini, built with fake config and no network), `NewNotConfigured` (non-default marker) and `noAutoEngine` (non-default auto-source). It compares `Prompter`, `SupportsAutoSource` and `IsNotConfigured` bare vs wrapped. It also asserts the LLM engines are Prompters bare, so it cannot pass by comparing nothing. T's mutation (prompt variant never chosen) makes it fail. |
| 5a | Unit tests: wrapped Prompter fake; wrapped non-Prompter fake | YES | `secrets_test.go`, 3 tests. |
| 5b | End-to-end: fake Prompter through `WithSecrets` with a key, `RetranslateWithContext` reaches it | YES | `context_translate_secrets_test.go`, 2 tests, one per `Prompter` call site: the selected engine (`:172`) and the cloud fallback (`:193`). Both use the existing `newContextService` and `fakeLLM`. They assert `callCount() == 1`, status OK, the answer, the engine name and the `Fallback` flag. |
| 5c | Every existing test stays green | YES | Independent re-run, all PASS: `go test -vet=off -count=1 -run 'TestWithSecrets\|TestContextTranslate\|TestRegister\|TestEngineWrapper\|NotConfigured' ./internal/engine ./internal/translate ./internal/service` (engine, translate, service all `ok`). That includes the 4 existing `TestWithSecrets*`, the 10 existing `TestContextTranslate*` and `TestRegisterEnginesRedactsConfiguredSecret` (the real registration path). T-green and F report the full `scripts/test-unit.sh` at exit 0. |
| 6 | CHANGELOG `[Unreleased]` Bug Fixes line for #220 | YES | Added under `### Bug Fixes`: "Translating again in a context now uses OpenAI, Anthropic and Gemini when their API key is saved. ..." (#220). The symptom text it describes ("add a cloud engine") matches `frontend/src/i18n/en-US.ts:90-98`. |

### Files scope
- In: `internal/engine/secrets.go`, `internal/engine/secrets_test.go`, `internal/translate/context_translate_secrets_test.go`, `CHANGELOG.md`, and the handoff directory. `git diff --name-only 3acdd09 HEAD` has nothing outside this list.
- Out, untouched: `frontend/package.json` and lockfiles, the frontend, `internal/service/engine_wrapper.go`, `prompter.go`, and both `Prompter` assertions in `context_translate.go`. No exported symbol was added, and `WithSecrets(Translator, ...string) Translator` is unchanged.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | N/A | No API surface. The `WithSecrets` signature is unchanged. |
| Error handling | PASS | `Prompt`'s error has its secrets replaced, and `Unwrap` still reaches the original, so `errors.Is` and `errors.As` see `*HTTPError`, the sentinels and `net.Error`. The success path is untouched. The `len(distinct) == 0` early return stays first, so an engine with no secret is returned bare. |
| UI/UX match to spec | N/A | uiSurface false. |
| Accessibility | N/A | |
| Architecture gate | PASS | A: PASS (0 blocks). A-dup: PASS. Extends the one existing decorator, with one unexported type, no new layer, package or dependency. No conflict between my findings and A's verdict. |
| Code organization | PASS | `secretPromptRedactor` embeds `*secretRedactor` and declares only `Prompt`; nothing is re-declared and the replacer is built once. The asserted `Prompter` is stored in a field, so `Prompt` never re-asserts and cannot panic. |
| Security | PASS | Secrets are redacted from `Prompt` errors by the same replacer as `Translate`. The new tests assemble key-shaped strings at run time; my grep finds no key-shaped literal in either file. No secret is logged or hardcoded. |
| Performance | PASS | One type assertion at wrap time. Nothing on a hot path. |
| Visual regression | N/A | |
| Naming consistency | PASS | `secretPromptRedactor` follows `secretRedactor`, as the brief names it. Test names follow the `TestWithSecrets...` and `TestContextTranslate...` families. The doc comment uses the repo's issue-number convention. |
| Test quality (`testing/test-quality.md` §7) | PASS | See below. |

### Test-quality audit (§7), per test and per suite
- `TestWithSecretsForwardsPrompterAndRedactsItsError`: one flow (a wrapped Prompter is reachable, args and context pass, the error is redacted and its chain kept). It goes red if the wrapper hides `Prompt`, leaves the error unredacted, or drops `Unwrap`. T's mutation confirms the first two. Behavioural. OK.
- `TestWithSecretsPassesPromptAnswerThrough`: the success path (answer unchanged), a distinct branch from the error path. OK.
- `TestWithSecretsDoesNotAddPrompter`: the brief names it (AC1 and AC5). It passes before the fix on purpose, as a constraint pin. The guard's non-LLM rows also catch the same wrong shape (Prompt added to every wrapper), so the signal overlaps. I leave it in because the brief lists it as a required unit test and it names the constraint directly. It is not a "delete" finding.
- `TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine`: one table-driven test. The premise check (the LLM engines are Prompters bare) and the `wrapped == bare` check stop it from passing vacuously. Behavioural: it compares the answers, not the wrapper type.
- The two end-to-end tests: each is the cheapest tier that proves one call site, and neither re-proves the other. Each goes red before the fix for the right reason (the wrapped engine is not found as a Prompter, so `Prompt` is never called).
- Suite proportionality: 6 new tests for 1 fix with two call sites and three interfaces. That is proportionate. There are no assertion-free, tautological, unreachable-outcome, mock-shaped or snapshot tests, and no coverage padding.

## Scope check
Delivered exactly the brief: the wrapper fix, the doc comment, the sweep, the guard, the tests and the CHANGELOG line. There is no over-delivery and no under-delivery. `evidence.md` and `decisions.md` are run-handoff documents and are within the "handoff directory" scope.

## Verdict

PASS: all six acceptance criteria are met, the implementation is spec-compliant, scoped to the brief's "In" list, and the quality gates are acceptable. Ready for O to commit and open the PR.

For O: the PR body must carry each of these on its own line, per the brief: `Closes #220`, `Closes #246`, `Refs #243`, `Refs #48`.

## Advisory notes (non-blocking)
1. **The guard's probes are a hand-kept list.** A new optional interface is caught only once it is added to `probes` in the guard test. The `WithSecrets` doc comment says so ("add the interface to its probes"), and the brief's own example works the same way. It does not catch an interface nobody has listed. The existing `correct_test.go` check that no translator is a `Corrector` is a separate seam and stays valid.
2. **F's handoff slightly overstates what the guard proves for the prompt variant.** It says the guard's `notconfigured` row confirms the promoted marker at run time. That row wraps `NewNotConfigured`, which is not a Prompter, so it exercises the plain `secretRedactor`. The LLM rows exercise `secretPromptRedactor` but only see the default answers (not-configured false). No engine is both a Prompter and a non-default marker or auto-source, so there is no real gap, and Go guarantees that the embedded pointer promotes the methods, unexported ones included, within the package. This is a note about the claim, not a defect.
3. **A-dup's optional warn stands.** The line `withText(r.replacer.Replace(err.Error()), err)` is now in `Translate` and `Prompt`. If a third method is ever added, extract a small `redact(err)` method on `secretRedactor`.
4. **golangci-lint was not run locally.** The binary was built with go1.27.1 and cannot read go1.27.4 export data (an environment problem for every package, reported by T-red, F and T-green). gofmt is clean and vet reports nothing in `secrets.go`. CI lints with a matching toolchain.
5. **Behaviour change to expect.** A failed context retranslation through a wrapped LLM engine now reaches the engine and returns its redacted error. Before this fix the engine was never called. That is the intended behaviour.
