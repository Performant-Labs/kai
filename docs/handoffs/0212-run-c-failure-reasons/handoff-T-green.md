# Handoff-T-green: Phase 7 - Run C: failure reasons (#146-#151, #164, #201)

> Round 2 (TEST-ONLY REWORK from S, #678): see "Test-only rework (round 2)" below. Only test files changed; no production code.

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Issue:** #212 (stories #146, #147, #148, #149, #150, #151, #164, #201)
**Handoff-F reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-F.md
**Handoff-T-red:** docs/handoffs/0212-run-c-failure-reasons/handoff-T-red.md

## GREEN confirmation

Command: `bash scripts/test-unit.sh` in the worktree. **EXIT=0.** The Swift bridge built, then the Go, frontend and release-script steps all passed.

- Go: `go test -vet=off ./internal/... ./pkg/... -count=1` has 20 `ok` packages and no FAIL or panic line.
- Frontend (`pnpm --dir frontend test`): 82 test files passed (82), 895 tests passed (895).
- Release scripts: all `ok`.

All 19 tests from Phase 4 pass, run verbose (`go test -vet=off -count=1 -v -run '...' ./internal/engine/ ./internal/engine/enginelimits/ ./pkg/swiftbridge/`). None skipped. `TestWriteCStringReportsOverflow` ran through the rebuilt dylib.

This matches F's reported result (same pass counts, same package list). No discrepancy.

**Spot-check that the tests pin behavior.** I temporarily mutated three production files and ran their tests:
- DeepL: 456 no longer recognised. `TestDeepLFailureReasons` failed with `ClassifyEngineError = "engine", want "quota"`.
- OpenAI: `insufficient_quota` check disabled. `TestOpenAIFailureReasons` failed with `"rate_limit", want "quota"`.
- Baidu: 54004 mapped to rate_limit. `TestBaiduFailureReasons` failed with `"rate_limit", want "quota"`.

I restored all three files from copies. `git status` shows no uncommitted change, and `go test ./internal/engine/` is ok again. Each test fails when its behavior is removed.

## Tier 1 results

| Check | Command | Result |
|---|---|---|
| Suite | `bash scripts/test-unit.sh` | PASS (EXIT=0) |
| Go build, changed packages | `go build ./internal/... ./pkg/...` (covered by the suite's build/test step) | PASS |
| gofmt | `gofmt -l internal pkg` | PASS (empty) |
| go vet, touched packages | `go vet` on each touched package | PASS: only the existing `non-constant format string in call to fmt.Errorf` pattern, which the suite's `-vet=off` already accounts for. No new vet finding. |
| Swift source | `bridge_common.swift` has 0 NUL bytes, so git diffs it as text | PASS |
| golangci-lint | Not run. F reported that the installed binary cannot read go1.27 export data. I did not retry. | N/A (toolchain mismatch in the environment) |
| Server start / API smoke | N/A: this change is engine-internal and has no new endpoint. The httptest-server tests exercise each provider path. | N/A |

Environment note: the PreToolUse hook refused the issue-212 build-env prefix this phase was given. It attributes the session to run 214 (`.worktrees/issue-0214-run-b-history`) and offered that run's prefix "or none". I ran with no prefix, the same as F and T-red. I did not use the other run's build environment. The Playwright suite is not part of this project's suite, so none was run.

## Tier 2 results

- **Coverage per criterion:** PASS. Each of the eight stories has a provider-shape test with a doc-link comment. #146, #147 and #148 also cover the truncated-answer case.
- **Test quality (§7):** PASS. Each test names one behavior. Provider tests are table cases sharing one assertion helper, `assertFailureReason`, which checks the typed error, the classified kind, and that the engine's own error text (`err.Error()`, not the sanitized text, see the rework below) has no configured secret and no `%!(`. They sit at unit tier (httptest server or pure function). The one dylib test is the only way to exercise the Swift helper. The suite is proportionate: about 1,000 lines of tests for about 700 lines of production change across eight engines. I found no duplicates. The three `*SuccessUnchanged` tests and `TestTranslateFailureKeepsDetectedFrom` are regression guards that pass by design, and each pins an acceptance clause ("existing behaviour on success is unchanged", #80 `from`) that no new-behavior test can pin.
- **Type safety:** PASS. No `any` or untyped casts added. Errors use `errors.AsType`/`errors.As` with typed targets (`*openai.Error`, `*anthropic.Error`, `genai.APIError`).
- **Error handling:** PASS. Every provider's error categories (auth, quota, rate_limit, unavailable, too_long) are tested. DeepL checks the status before decoding and reads at most 4 KiB of the error body. Transport errors still wrap the cause, so `TestEngineTransportFailureWrapsCauseAndHasNoFormatArtifacts` still holds.
- **Security (no key or token in the shown detail):** PASS. After the test-only rework below, the shared assertion checks it against `err.Error()` in every provider test (before the rework it ran on sanitized text and could not fail). Anthropic and Gemini no longer render the SDK text (it held the request URL and raw body) and use `HTTPError.Message` instead. Gemini drops the message when the status is not canonical, because genai puts the raw body there. DeepL never shows an HTML body.
- **Data integrity / contract:** PASS. Bridge code `unsupported_pair` is present in the three places (Go constant, Swift constant, i18n copy in en-US and zh-CN, with the merged locale files regenerated). `writeCString` now returns -1 and leaves an empty string on overflow, and F's evidence shows every Go caller guards `n < 0` or `n <= 0`. `bufferBound` still detects the old JSON-truncation form for a bridge built before this change.
- **Migration safety:** N/A (no schema change).
- **Evidence appendix:** PASS. `evidence.md` (9 entries) covers the unchanged-code facts the tests rely on: the classifier's Kind-first status map, the constructor stub path, the Apple `n < 0` branch and the other bridge callers' guards, genai's raw-body behaviour, and the Anthropic SDK error text. I added no entries: my spot-checks relied only on code in the diff.
- **Playwright / e2e:** N/A (no UI surface, no Playwright in the suite).

## Acceptance criteria status

| Story | Criterion | Status | Backing test(s) |
|---|---|---|---|
| #146 OpenAI | each category from the real error shape; no key in the detail; success unchanged | PASS | `TestOpenAIFailureReasons`; success by `prompter_test.go` |
| #147 Anthropic | same | PASS | `TestAnthropicFailureReasons`; success by `prompter_test.go` |
| #148 Gemini | same, plus constructor failure is not_configured | PASS | `TestGeminiFailureReasons`, `TestGeminiConstructorFailureIsNotConfigured` |
| #149 DeepL | status checked before the body; 456, 403, 429, 5xx | PASS | `TestDeepLFailureReasons`, `TestDeepLSuccessUnchanged` |
| #150 Tencent | each code to a category | PASS | `TestTencentFailureReasons`, `TestTencentSuccessUnchanged` |
| #151 Youdao | each errorCode to a category | PASS | `TestYoudaoFailureReasons`, `TestYoudaoSuccessUnchanged` |
| #164 Baidu | in-body codes to a category | PASS | `TestBaiduFailureReasons`; success by `baidu_test.go` |
| #201 Apple | non-English macOS still shows the pair message (fixed code, not localizedDescription) | PASS for the Go half and the Swift source text; the live behavior is not verified | `TestAppleBridgeUnsupportedPairIsLanguageIndependent`, `TestAppleUnsupportedPairHasCopyInBothLocales`, `TestUnsupportedPairLiteral`, `TestTranslationErrorCasesMapToUnsupportedPair`, `TestTranslateFailureKeepsDetectedFrom` |
| #201 Apple | output over 64 KB is reported, not truncated | PASS | `TestWriteCStringReportsOverflow` (real dylib), `TestBufferBoundRecognizesReportedOverflow` |
| #201 Apple | "a timeout shows as a timeout" | Not implemented, by design: superseded by #109/#111 (A finding 8), and `TestTranslateWaitHasNoTimer` forbids a timer | none |

## Blocking issues

None.

## Advisory notes

- The Swift half of #201 on a non-English macOS is verified only as source text plus compilation. The PR should say `Refs #201`, not `Closes #201`, until U or a hand check confirms an unsupported pair and a missing language pack show the pair message. The other seven stories can say `Closes`.
- Provider shapes the stories mark "to be verified" stay unverified against live providers. The code comments label them.
- golangci-lint could not run in this environment (binary older than go1.27). A CI lint run is the only lint signal.
- The plugin hook's run attribution is wrong for this session (it names run 214 now, 210 and 211 earlier). Every phase had to run without the build-env prefix. This affects the pipeline's tooling, not this change.

## Test-only rework (round 2)

S (handoff-S.md) failed the gate on test quality (testing/test-quality.md section 7): three mutations of the production code left their tests GREEN. I changed four test files and nothing else (`git diff --name-only` lists only `internal/engine/*_test.go`).

| # | File | Change |
|---|---|---|
| R1 | `internal/engine/failure_reasons_helpers_test.go` | `assertFailureReason` checks the configured secrets against `err.Error()`, no longer `translate.SanitizeDetail(err.Error())`. The typed-error, kind and `%!(` checks are unchanged. The comment says why the sanitized text could never fail. |
| R2 | `internal/engine/deepl_errors_test.go` | `TestDeepLFailureReasons` asserts no `<html` / `<title` on `err.Error()`. The now-unused `translate` import is removed. |
| R3 | `internal/engine/gemini_errors_test.go` | The table gains a `contentType` field ("" means application/json, passed to `providerServer`) and a case "503 with an HTML body is unavailable and shows no HTML" (`text/html` body, want `unavailable`). The test asserts the typed `*HTTPError` through the shared helper, plus no HTML in `err.Error()` for every case. |
| R4 | `internal/engine/tencent_errors_test.go` | Two rows: `RequestLimitExceeded.UinLimitExceeded` (want rate_limit) and `InternalError.BackendTimeout` (want unavailable). The comment cites the Tencent tables and labels the sub-codes representative of the family and "to be verified". No rows were added for the other table entries. |

### Mutation results (scratch copy of the sources under the session scratchpad; the worktree was not touched)

| Mutation | Result |
|---|---|
| Baseline (unmutated) | `ok` |
| M1: DeepL puts the raw non-JSON body into Message | RED: `TestDeepLFailureReasons/503_with_an_HTML_body_is_unavailable`: the error text `DeepL: API error <html><head><title>...` carries the raw HTML body |
| M2: Gemini non-canonical-status guard removed | RED: `TestGeminiFailureReasons/503_with_an_HTML_body_is_unavailable_and_shows_no_HTML`: the error text `gemini error: HTTP 503 503 Service Unavailable: <html>...` carries the raw HTML body |
| M3: Tencent `RequestLimitExceeded.*` / `InternalError.*` family loop removed | RED: both new rows: `ClassifyEngineError = "engine", want "rate_limit"` and `"engine", want "unavailable"` |
| M4 (extra, for R1): DeepL appends the request's Authorization header to its message | RED in every `TestDeepLFailureReasons` case: the error text `... DeepL-Auth-Key 0123abcd-...:fx` contains a configured secret |
| Sources restored from the pristine copy | `ok` |

### Re-run

- `gofmt -l internal/engine`: empty. `go vet ./internal/engine/`: no finding in a test file (only the existing `non-constant format string` lines in production files, which the suite's `-vet=off` already accounts for).
- `go test -vet=off ./internal/engine/ -run 'FailureReasons|SuccessUnchanged' -count=1 -v`: all PASS, including the new Gemini and Tencent cases.
- `bash scripts/test-unit.sh`: **EXIT=0**. Go: 20 `ok` packages, no FAIL. Frontend: 82 files and 895 tests passed. Release scripts: all `ok`.

Verdict for the round: GREEN, no blocking issue; production code needs no change.

Build-environment note: the PreToolUse hook again refused the issue-212 build-env prefix (it attributes the session to run 214 and offers that run's prefix). I ran the Go and suite commands with no prefix and did not use run 214's environment. No Rust or Playwright step is involved.
