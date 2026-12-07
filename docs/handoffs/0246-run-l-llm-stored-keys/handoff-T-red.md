# Handoff-T-red: Phase 4 - Run L: LLM engines with stored keys (#220)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Brief / wireframe reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/brief.md; handoff-A.md. Wireframe: N/A (uiSurface: false)

## A precondition

Confirmed: A returned PASS on the plan (Phase 3), with 0 blocks and 5 warns. This suite follows warns 3, 4 and 5. Warn 3: the Prompter fake embeds the existing `fakeEngine`, and `noAutoEngine` is reused. Warn 4: every key-shaped string is assembled at run time. Warn 5: the guard is based on the constructor list in `correct_test.go`, and the end-to-end tests cover both `Prompter` call sites.

## Tests authored

Staged test files (explicit paths):
- `internal/engine/secrets_test.go` (new; package `engine`)
- `internal/translate/context_translate_secrets_test.go` (new; package `translate`)

| Test | Pins | Tier | Why this tier |
|---|---|---|---|
| `TestWithSecretsForwardsPrompterAndRedactsItsError` | AC1 + AC2. A wrapped Prompter engine is a `Prompter`. `Prompt` reaches the engine once with the same ctx (checked by a context value), system and user. The error text equals the original with each secret replaced by `***` (exact comparison, so nothing else changes), and `errors.As` still finds `*HTTPError{Status:401}`. | unit | The decorator alone is the behavior; a fake engine is enough. |
| `TestWithSecretsPassesPromptAnswerThrough` | AC2. A successful answer is returned byte for byte. The answer has leading and trailing whitespace, so the wrapper must not trim it. | unit | Same. |
| `TestWithSecretsDoesNotAddPrompter` | AC1. A wrapped engine that has no `Prompter` must not implement `Prompter`. | unit | Same. **Constraint pin, green before the fix by design.** It goes red only if the fix adds `Prompt` to every wrapper, which is the wrong shape the brief rules out. The other tests carry the RED. |
| `TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine` | AC4, the guard. Each real translator constructor (apple, google, deepl, baidu, tencent, youdao, openai, anthropic, gemini) is built with a fake config and a non-empty key, and no network. Two extra rows: `NewNotConfigured`, the only engine whose marker is true, and `noAutoEngine`, the only one whose `SupportsAutoSource` is false on every platform. These rows mean the default-valued forwards are really compared, not just default to the same answer. For each engine, `Prompter`, `SupportsAutoSource` and `IsNotConfigured` must answer the same bare and wrapped. Two premise checks: the three LLM engines must be `Prompter`s when bare, and `WithSecrets` must really wrap. Adding a new optional interface is a one-line entry in `probes`. | unit | Real constructors, but no I/O. |
| `TestContextTranslateReachesTheSelectedEngineWithAStoredKey` | AC5, end to end, first `Prompter` call site (`context_translate.go:172`). The selected `openai` is `WithSecrets(fakeLLM, key)`. Its `Prompt` runs once, and the result is OK from openai with no fallback. | integration (service) | It proves the registry → `RetranslateWithContext` → wrapped engine path. It reuses the `newContextService` / `fakeLLM` / `ctxReq` harness. |
| `TestContextTranslateFallsBackToACloudEngineWithAStoredKey` | AC5, end to end, second call site (`context_translate.go:193`, the cloud fallback loop). Apple is selected, the device model is off, and anthropic is `WithSecrets(fakeLLM, key)`. Its `Prompt` runs once, and the result is OK from anthropic as a fallback. | integration (service) | Same harness. This path asserts `Prompter` separately, so it gets its own proof. |

Not authored here: AC3 (the sweep list and the doc comment) and AC6 (the CHANGELOG line). They are documentation, and S/A check them. The sweep's result is already pinned by the guard's `probes` (A verified the list: `autoSourceSupporter`, `notConfiguredMarker`, `Prompter`).

## RED confirmation

The Swift bridge was built first (`pkg/swiftbridge/scripts/build.sh`, exit 0), as `scripts/test-unit.sh` does. Run under the build-env process guard:

```
go test -vet=off -count=1 -v -run "TestWithSecrets|TestContextTranslate" ./internal/engine/ ./internal/translate/
```

Failing output (assertion failures only; both packages compile, and `go vet` reports nothing in the new files):

```
--- FAIL: TestWithSecretsForwardsPrompterAndRedactsItsError
    secrets_test.go:53: WithSecrets(Prompter engine) = *engine.secretRedactor, which does not implement Prompter: the context retranslation cannot reach it
--- FAIL: TestWithSecretsPassesPromptAnswerThrough
    secrets_test.go:89: WithSecrets(Prompter engine) does not implement Prompter
--- PASS: TestWithSecretsDoesNotAddPrompter            (constraint pin, green by design)
--- FAIL: TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine
    --- FAIL: .../openai     secrets_test.go:159: Prompter: bare engine says true, wrapped engine says false
    --- FAIL: .../anthropic  secrets_test.go:159: Prompter: bare engine says true, wrapped engine says false
    --- FAIL: .../gemini     secrets_test.go:159: Prompter: bare engine says true, wrapped engine says false
    --- PASS: apple, baidu, google, deepl, tencent, youdao, notconfigured, noauto
--- FAIL: TestContextTranslateReachesTheSelectedEngineWithAStoredKey
    context_translate_secrets_test.go:25: the wrapped engine's Prompt ran 0 times, want 1 (got {Status:unavailable ... Reason:none_available ...})
--- FAIL: TestContextTranslateFallsBackToACloudEngineWithAStoredKey
    context_translate_secrets_test.go:40: the wrapped cloud engine's Prompt ran 0 times, want 1 (got {Status:unavailable ... Reason:apple_intelligence_off ...})
```

Each failure is the #220 defect itself: the wrapper is a `*secretRedactor` with no `Prompt`. In the end-to-end tests, the retranslation finds no `Prompter` and reports "unavailable".

Whole Go suite (`go test -vet=off -count=1 ./internal/... ./pkg/...`): only the five tests above fail. Every existing test in every package passes.

Lint: `gofmt -l` is clean on both files. The local `golangci-lint` cannot type-check the packages: it was built for an older Go and cannot load the Go 1.27.4 standard library ("could not import regexp/errors/..."). This is an environment issue that affects every package, not these files, so the files were not linted. Phase 6 should lint with a matching toolchain, or CI will.

## Ready for F

The RED is valid. F may implement against these tests. Notes for F:
- The tests use the existing API only (`WithSecrets`, `Prompter`, `SupportsAutoSource`, `IsNotConfigured`), so any shape that passes the guard is accepted. A's reuse path still applies: one extra unexported type that embeds `secretRedactor` and adds only `Prompt`, chosen in `WithSecrets` by `t.(Prompter)`.
- `TestWithSecretsDoesNotAddPrompter` and the non-LLM rows of the guard fail if `Prompt` is added to `secretRedactor` itself.
- The redaction assertion compares the whole text exactly: the original error text with only the two secrets replaced by `***`. Use the same `withText(r.replacer.Replace(err.Error()), err)` rule as `Translate`.
