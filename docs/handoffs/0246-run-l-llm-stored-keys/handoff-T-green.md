# Handoff-T-green: Phase 7 - Run L: LLM engines with stored keys (#220)

**Date:** 2026-12-07
**Branch:** issue-0246-llm-stored-keys
**Issue:** #246 (story #220; epic #243)
**Handoff-F reviewed:** docs/handoffs/0246-run-l-llm-stored-keys/handoff-F.md
**Handoff-T-red:** docs/handoffs/0246-run-l-llm-stored-keys/handoff-T-red.md

## GREEN confirmation
`bash scripts/test-unit.sh` (Swift bridge build, Go, frontend, release scripts), under the build-env process guard: **exit 0**, ends in `PASSED`, no `FAIL` lines. F's reported results reproduce; no discrepancy.

Mutation spot-checks on `internal/engine/secrets.go` (each reverted; `git status` clean afterwards, only F's files differ from the commit):
- `Prompt` returns `err` unredacted: `TestWithSecretsForwardsPrompterAndRedactsItsError` FAILS.
- `WithSecrets` never returns the prompt variant: `TestWithSecretsForwardsPrompterAndRedactsItsError`, `TestWithSecretsPassesPromptAnswerThrough`, `TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine`, and both `TestContextTranslate...WithAStoredKey` tests FAIL.
So the tests pin behavior and not the implementation shape.

## Tier 1 results
- Full suite: PASS (above).
- `gofmt -l internal/engine internal/translate`: clean. PASS.
- `go vet ./internal/engine/`: nothing reported in `secrets.go` (pre-existing findings elsewhere, which is why the suite uses `-vet=off`). PASS.
- golangci-lint: not runnable locally (built with go1.27.1, fails to load go1.27.4 export data, every package). Environment issue, same as in T-red and F; CI lints with a matching toolchain. Not a finding against this change.
- Server / API smoke: N/A, no server or API surface changed.

## Tier 2 results
- Coverage per criterion: PASS (table below).
- Test quality: PASS. Six tests across two files (`secrets_test.go` about 4 tests, `context_translate_secrets_test.go` 2 tests), each names one behavior; the Prompter-forwarding, redaction, answer pass-through, no-Prompter-added constraint, and the all-engines guard are distinct. The two end-to-end tests cover distinct call sites (`context_translate.go:172` selected, `:193` fallback). `TestWithSecretsDoesNotAddPrompter` is green-before-fix by design (constraint pin; the guard's non-LLM rows also catch the same wrong shape, but this one names it directly; kept). No redundant test to delete.
- Type safety: PASS. No `any` casts; Go, compiles clean. `Prompt` holds the asserted `Prompter` in a field, so no panicking re-assertion.
- Error handling / data integrity: PASS. Redacted `Error()` with `Unwrap` to the original (`withText`); `errors.As` to `*HTTPError` is asserted. Empty-secret path returns the bare engine and is unchanged.
- API contract: PASS. `WithSecrets(Translator, ...string) Translator` signature unchanged; no exported symbol added.
- Security: PASS. Secrets are redacted from `Prompt` errors by the same replacer as `Translate`; test key strings are assembled at run time (no key-shaped literals; grep finds none).
- Migration safety: N/A. No schema change.
- Playwright / UI: N/A (uiSurface false). No U phase.
- Evidence appendix: `evidence.md` checked: facts (registration `engine_wrapper.go:122`, both Prompter assertions, `withText`, the two default-valued predicates) match the sources the tests rely on. No gaps for the diff gate.

## Acceptance criteria status
1. Prompter forwarded only when the engine has it: PASS (`TestWithSecretsForwardsPrompterAndRedactsItsError`, `TestWithSecretsDoesNotAddPrompter`).
2. Prompt errors redacted, chain kept, answer unchanged: PASS (same first test, `TestWithSecretsPassesPromptAnswerThrough`).
3. Sweep and doc comment: PASS by inspection. Three assertions on a Translator (`autoSourceSupporter`, `notConfiguredMarker`, `Prompter`), all forwarded; the `WithSecrets` doc comment names all three and both shapes.
4. Guard: PASS (`TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine`, 11 subtests over real constructors plus two non-default rows).
5. Tests incl. end-to-end: PASS (`TestContextTranslateReachesTheSelectedEngineWithAStoredKey`, `TestContextTranslateFallsBackToACloudEngineWithAStoredKey`); existing tests all green.
6. CHANGELOG Bug Fixes line for #220 under `[Unreleased]`: PASS.

## Blocking issues
None. F reported no wrong tests; no test repair was needed.

## Advisory notes
- `Prompt` returns the engine's answer alongside the error (as `Translate` does); callers ignore it on error. Harmless.
- Files out of scope (`engine_wrapper.go`, frontend, lockfiles) are untouched.

T-green complete, no blocking issues. No UI surface: U is N/A, ready for S.
