# Handoff-F: Phase 5 - Run L: LLM engines with stored keys (#220)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Issue:** #246 (story #220; epic #243)

## What was done
- `internal/engine/secrets.go`: a new unexported type, `secretPromptRedactor`, embeds `*secretRedactor` and declares only `Prompt`. `WithSecrets` builds the `secretRedactor` once, as before. If `t.(Prompter)` holds, it returns the prompt variant, and otherwise the plain type. `Prompt` redacts its error by the same `withText(r.replacer.Replace(err.Error()), err)` rule as `Translate` and returns the answer unchanged. The `WithSecrets` doc comment now names all three forwarded interfaces and both forwarding shapes (A warn 1).
- `CHANGELOG.md` `[Unreleased]` > Bug Fixes: a line for #220 (AC6).
- `docs/handoffs/0246-run-l-llm-stored-keys/evidence.md`: the unchanged-code facts the fix relies on.

## Design decisions
- **Two types, with the second embedding the first** (brief AC1, A warn 2). Go cannot add a method to only some values of a type, and `Prompter` is presence-signalled: callers assert it, and no predicate answers it. Embedding `*secretRedactor` promotes `Name`, `Translate`, `SupportsAutoSource` and the unexported `notConfigured`. The marker interface is unexported, but promotion satisfies it because everything is in package `engine`. So none of these methods is re-declared, and the replacer is built only once. Alternatives I rejected: (a) adding `Prompt` to `secretRedactor` itself would make Google, DeepL and Apple look like `Prompter`s, which breaks `TestWithSecretsDoesNotAddPrompter` and the fallback order; (b) an `Unwrap`/`AsPrompter` escape hatch would be a parallel path that skips redaction (ruled out in A's Reuse path).
- **The asserted `Prompter` is stored in its own field** (`prompter`). `Prompt` does not re-assert `r.inner.(Prompter)` on each call, so `Prompt` cannot panic and the variant needs no invariant comment.
- **`Prompt` returns `out` alongside the error**, the same way `Translate` returns `res` with its error. The redaction changes only the error. Every current caller ignores the answer when the error is non-nil.
- **The `len(distinct) == 0` early return stays first.** With no secret, the engine is still returned bare, so it keeps every interface it has.
- **CHANGELOG wording** follows the user-visible symptom. With the selected engine, the UI said "No engine can follow a context... add an OpenAI, Anthropic or Gemini engine" (`frontend/src/i18n/en-US.ts:95-96`). With the fallback, it said "...add a cloud engine". So the line says the retranslation "asked you to add a cloud engine that was already set up".

## Reuse / extend-vs-new
This extends `secretRedactor` / `WithSecrets` in `internal/engine/secrets.go`, as A's Reuse path says. The new type is the second unexported wrapper that both the brief (AC1, "a `secretPromptRedactor` that embeds it and adds `Prompt`") and A's plan call for. It reuses `withText` (`errors.go:75`). Registration (`engine_wrapper.go:122`), both `Prompter` call sites (`context_translate.go:172,193`) and `prompter.go` are not touched. `WithSecrets` still returns `Translator`, and no exported symbol was added.

## Sweep (AC3)
These are the type assertions on a registered `Translator` in non-test code (A verified them; I re-checked the three sites):
- `autoSourceSupporter`: `engine.go:31`. It was already forwarded (`secretRedactor.SupportsAutoSource`) and is unchanged.
- `notConfiguredMarker`: `notconfigured.go:49`. It was already forwarded (`secretRedactor.notConfigured`) and is unchanged. The prompt variant gets it by promotion.
- `Prompter`: `context_translate.go:172` and `:193`. It was hidden (#220) and **is now forwarded** by `secretPromptRedactor`, only for engines that implement it.
No other optional interface was hidden. `Corrector` and `OcrEngine` are never asserted on a `Translator`.

## Architecture notes for A
- Layer: `internal/engine` only. There is no new package, no new dependency and no exported API change. One unexported type was added, and the selection is done inside `WithSecrets`.
- The doc comment states the rule for the next interface. A default-valued interface gets a delegating method on `secretRedactor`. A presence-signalled one gets a variant type chosen in `WithSecrets`. A second presence-signalled interface is where to reconsider the shape (2^n).
- `archChanged` is reported as false. No module boundary, public interface or dependency direction changed. The new type is a private implementation detail behind the same `WithSecrets(Translator, ...string) Translator` signature.

## Deviations from spec / wireframe
None. (There is no wireframe: uiSurface is false.)

## Tier 1 self-check (incl. tests now GREEN)
Every command ran under the build-env process guard.

T's new tests and the neighbouring ones (`go test -vet=off -count=1 -v -run "TestWithSecrets|TestContextTranslate" ./internal/engine/ ./internal/translate/`):
```
--- PASS: TestWithSecretsRedactsAndKeepsChain
--- PASS: TestWithSecretsEmptySecretDoesNotMangleText
--- PASS: TestWithSecretsPassesSuccessThrough
--- PASS: TestWithSecretsForwardsAutoSourceSupport
--- PASS: TestWithSecretsForwardsPrompterAndRedactsItsError
--- PASS: TestWithSecretsPassesPromptAnswerThrough
--- PASS: TestWithSecretsDoesNotAddPrompter
--- PASS: TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine
    (all 11 subtests PASS: apple google deepl baidu tencent youdao openai anthropic gemini notconfigured noauto)
ok  	cnb.cool/dtapp/kai/internal/engine	0.044s
--- PASS: TestContextTranslateReachesTheSelectedEngineWithAStoredKey
--- PASS: TestContextTranslateFallsBackToACloudEngineWithAStoredKey
(and all 10 existing TestContextTranslate* PASS)
ok  	cnb.cool/dtapp/kai/internal/translate	1.322s
```

Full authoritative suite (`bash scripts/test-unit.sh`: Swift bridge build, Go, frontend, release scripts): **exit 0**. Every Go package is `ok` (engine, translate and service included). Frontend: `Test Files 91 passed (91)`, `Tests 1000 passed (1000)`. The release-script tests are all `ok`. The only other output is `ld: warning: ... built for newer 'macOS' version` linker noise, which was there before this change.

- `gofmt -l internal/engine internal/translate`: clean.
- `go vet ./internal/engine/`: nothing in `secrets.go`. It does report "non-constant format string" findings in other files (anthropic.go, gemini.go, service.go, ...), and those were there before this change; that is why the suite runs with `-vet=off`.
- `golangci-lint run ./internal/engine/`: it cannot type-check. The local golangci-lint 2.5.0 was built with go1.27.1, and under go1.27.4 it fails with "export data version 5 is greater than maximum supported version 2" for every standard-library import. This is the same environment problem T reported, it affects every package, and CI lints with a matching toolchain.
- There is no server or API surface to start for this change.

## Evidence appendix
`docs/handoffs/0246-run-l-llm-stored-keys/evidence.md`. It covers registration through `WithSecrets` (`engine_wrapper.go:122`), both `Prompter` assertions (`context_translate.go:171-175`, `:188-195`), the `withText` chain (`errors.go:69-77`) and the two default-valued predicates (`engine.go:30-35`, `notconfigured.go:40-53`).

## Tests that look wrong (for T)
None.

## Known issues
None. One effect of the fix: a failed context retranslation through a wrapped LLM now returns the redacted error text. Before, the engine was never reached. That is the intended #96 behaviour.

## Files changed
- `internal/engine/secrets.go`
- `CHANGELOG.md`
