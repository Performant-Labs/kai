# [Run L: LLM engines with stored keys (#220)](https://github.com/Performant-Labs/kai/issues/246)

Run L of epic #243 (wave 1). One pipeline run, one PR. Runs M (#249), J (#250) and K (#251) are merged.

**Area:** `internal/engine/secrets.go` (`WithSecrets`, `secretRedactor`) and its tests. Add a test in `internal/translate` only if needed to prove the end-to-end path.

**Needs from the owner:** none. No real API keys are needed: the tests use a fake LLM engine.

**uiSurface:** false. There is no UI change.

## The defect (#220)

`internal/service/engine_wrapper.go` about 122 registers every credentialed engine as `engine.WithSecrets(tr, e.APIKey, e.Secret)`. `WithSecrets` (`internal/engine/secrets.go`) returns a `*secretRedactor`, and that type forwards only `Name`, `Translate`, `SupportsAutoSource` and the not-configured marker.

The context retranslation (#48) looks for `engine.Prompter` with a type assertion on the registered translator (`internal/translate/context_translate.go` about 172 and 193). The decorator hides `Prompter`, so once an LLM engine (OpenAI, Anthropic, Gemini) has a stored key, the retranslation skips it. With no non-empty secret, `WithSecrets` returns the engine as it is, which is why the bug only shows with a key set.

The doc comment on `WithSecrets` already states the rule: every optional interface must be forwarded.

## Done when

1. **`Prompter` is forwarded, and only when the wrapped engine has it.**
   - A wrapped engine that implements `Prompter` gives a wrapper that implements `Prompter`. A wrapped engine that does not (Google, DeepL, Apple, and so on) gives a wrapper that does not, so `tr.(engine.Prompter)` stays false for it.
   - Go cannot add a method to one type conditionally, so this needs two wrapper types, for example `secretRedactor` and a `secretPromptRedactor` that embeds it and adds `Prompt`. `WithSecrets` picks one by asserting on `t`. Choose the smallest shape that holds.
2. **`Prompt` errors are redacted too.** A `Prompt` error goes through the same replacer as `Translate`'s, with the same `withText(...)` chain rule: `Error()` is redacted, and `Unwrap` still gives the original, so `errors.Is` and `errors.As` still see `*HTTPError`, the sentinels and `net.Error`. The answer text itself is returned unchanged.
3. **Sweep.**
   - List every optional interface that code asserts on a registered `Translator` (`grep` for type assertions on `engine.Translator` values in `internal/translate`, `internal/service` and `internal/engine`). Today that is `autoSourceSupporter` (`engine.go` about 31), `notConfiguredMarker` (`notconfigured.go` about 49) and `Prompter` (`context_translate.go`).
   - Forward any that the wrapper still hides, with tests. List the result in the handoff.
   - Update the `WithSecrets` doc comment to name every forwarded interface.
4. **A guard against the next one.** Add a test that fails when an optional interface implemented by a credentialed engine is not visible through `WithSecrets`. For example, wrap each of the real LLM engine constructors (OpenAI, Anthropic, Gemini, built with fake config and no network) and assert `Prompter`, `SupportsAutoSource` and the not-configured marker answer the same through the wrapper as on the bare engine.
5. **Tests.**
   - Unit tests in `internal/engine`:
     - a fake engine with `Prompter`, wrapped with a secret: the wrapper implements `Prompter`, `Prompt` reaches the fake with the same arguments, and an error containing the secret comes back with `***` while `errors.As` still finds the original type;
     - a fake engine without `Prompter`, wrapped: the wrapper does not implement `Prompter`.
   - An end-to-end test showing that the context retranslation (#48) reaches a secrets-wrapped LLM engine. Register a fake `Prompter` engine through `WithSecrets` with a non-empty key, call `RetranslateWithContext`, and assert that the fake's `Prompt` ran and its answer is the result. Use the same harness as the existing `context_translate` tests.
   - Keep every existing test green.
6. **Changelog.** `CHANGELOG.md` `[Unreleased]` gets a Bug Fixes line for #220: translating again in a context now uses OpenAI, Anthropic and Gemini when their API key is saved.

## Files

**In:**
- `internal/engine/secrets.go` and its tests (`secrets_test.go` or a new test file in `internal/engine`);
- a test in `internal/translate` for the end-to-end path;
- `CHANGELOG.md` `[Unreleased]`;
- this run's handoff directory.

**Out:**
- `frontend/package.json` and any lockfile. A change there stops the runner with `deps-install-failed`: the Aftersight runner installs with npm only, and Kai uses pnpm.
- The frontend.
- `internal/service/engine_wrapper.go`: registration stays as it is, and the fix lives in the wrapper.

## PR keywords

The PR body must carry each of these on its own line: `Closes #220`, `Closes #246`, `Refs #243`, `Refs #48`.

## Stories
- [ ] #220 WithSecrets drops Prompter, so context retranslation skips LLM engines

Each story's own issue is the authority; its criteria are copied above.
