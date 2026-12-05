# Handoff-F: Phase 5 - Run C: failure reasons (#146-#151, #164, #201)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Issue:** #212 (stories #146, #147, #148, #149, #150, #151, #164, #201)

## What was done

- `internal/engine/errors.go`: added `truncatedOutputError(format, field, reason)`, the one shared helper for an LLM answer cut at its output cap. It keeps the engine's existing API-error text over `*HTTPError{Status 0, Code: reason, Kind: too_long}`. The `Kind` doc comment now names the in-body case.
- `internal/engine/openai.go` (#146): added `openaiHTTPError`. SDK `*openai.Error` becomes `HTTPError{StatusCode, Code (or Type), Message}`. 429 with `insufficient_quota` as code or type is `Kind: quota`, and everything else uses the status map. The 410 text and the generic API-error text are unchanged byte for byte, now built with `withText`. `finish_reason "length"` is a `too_long` failure.
- `internal/engine/anthropic.go` (#147): added `anthropicHTTPError`. SDK `*anthropic.Error` becomes `HTTPError{StatusCode, Code: Type(), Message}`. The message is read from the `{"error":{"message"}}` envelope, never the raw body. `Kind` comes from `anthropicErrorKinds` (authentication_error and permission_error map to auth, billing_error to quota, rate_limit_error to rate_limit, overloaded_error to unavailable, request_too_large to too_long). Transport errors keep the SDK error in the chain as before. `stop_reason "max_tokens"` is a `too_long` failure.
- `internal/engine/gemini.go` (#148): added `geminiHTTPError`. `genai.APIError` becomes `HTTPError{Code, Status as Code, Message}`, with `Kind` from `geminiStatusKinds` (PERMISSION_DENIED and UNAUTHENTICATED map to auth, RESOURCE_EXHAUSTED to rate_limit, UNAVAILABLE and INTERNAL to unavailable). An ErrorInfo reason of `API_KEY_INVALID` maps to auth. When the status is not canonical (a non-JSON body), the message is dropped, because genai puts the raw body there. `finishReason MAX_TOKENS` is a `too_long` failure. NewGemini's two config-error returns now wrap `ErrAPIKey`, with their text unchanged, so the not-configured stub classifies as `not_configured`.
- `internal/engine/deepl.go` (#149): a non-200 answer now goes to `deeplHTTPError` before any decode. That function reads at most 4 KiB for a `{"message"}` and otherwise sets no message, so HTML never reaches the user. 456 is `Kind: quota`, and the rest use the status map. The 200 path (decode, empty translations, success) is unchanged.
- `internal/engine/tencent.go` (#150): added `tencentAPIError` and `tencentErrorKind`. An exact table plus the `RequestLimitExceeded.*` and `InternalError.*` families give `HTTPError{Status 0, Code, Message, Kind}` under the existing text.
- `internal/engine/youdao.go` (#151): added `youdaoAPIError`, which maps codes 108 and 202 to auth, 401 to quota, 411 to rate_limit and 103 to too_long, under the existing text.
- `internal/engine/baidu.go` (#164): added `baiduAPIError`, which maps 52003 and 54001 to auth, 54003 and 54005 to rate_limit, 54004 to quota, and 52001 and 52002 to unavailable, under the existing text.
- `internal/engine/apple_errors.go` (#201): added the `unsupported_pair` code, which renders `err.apple_unsupported_pair` and wraps `ErrUnsupportedPair`. The detail and `from` (#80) are kept. The doc comment is updated.
- `internal/engine/apple_darwin.go`: added the logging-switch case for the new code and updated the buffer comment (keep 64 KiB; overflow is reported as -1, which becomes `err.apple_translate_buffer`).
- `pkg/swiftbridge/bridge_errors.go`: added the Go `BridgeErrUnsupportedPair = "unsupported_pair"` constant, its Swift mirror line, and a three-place-contract note.
- `pkg/swiftbridge/internal/swift/bridge_errors.swift`: added the Swift `BRIDGE_ERR_UNSUPPORTED_PAIR` constant and its note.
- `pkg/swiftbridge/internal/swift/apple_translate.swift`: the `kai_translate` catch block now picks its code with the new `translateErrorCode(_:)`, which sends `TranslationError` `.unsupportedLanguagePairing`, `.unsupportedSourceLanguage`, `.unsupportedTargetLanguage` and `.notInstalled` to `BRIDGE_ERR_UNSUPPORTED_PAIR` and everything else to `BRIDGE_ERR_APPLE_TRANSLATE`. The payload still carries `from: detectedFrom`.
- `pkg/swiftbridge/internal/swift/bridge_common.swift`: `writeCString` returns -1 and leaves an empty string in the buffer when the payload plus NUL does not fit. It no longer truncates at cap-1. The comment's two literal NUL bytes are now the text `\0`, so git sees the file as text again.
- `internal/engine/enginelimits/plan.go`: added `overflowEvidence`. `bufferBound` now counts the engine's `err.apple_translate_buffer` text (current locale) as well as the old JSON truncation, under the same projection rule. It imports `internal/i18n`, which has no project dependencies.
- `internal/i18n/locales/split/{en-US,zh-CN}/errors.json`: added `err.apple_unsupported_pair`. The merged `internal/i18n/locales/{en-US,zh-CN}.json` were regenerated with `scripts/merge-go-i18n.sh`, which added one line each.
- Comments and docs (A findings 5, 6 and 7): `internal/engine/input_budget.go` (Apple limit note; LLM engines now check the stop reason), `internal/model/model.go` (`ErrorKindTooLong` comment), `internal/translate/errors.go` (text-fallback comment, comment only), `docs/engine-limits.md` (rows 20 and 33, and the openai/anthropic/gemini note).

## Design decisions

- **Scope cap: proceeded instead of splitting.** The change touches about 23 files across two surfaces (Go engines and the Swift bridge), which is over the cap's heuristic. I proceeded for three reasons. O planned the issue as "one pipeline run, one PR" and A passed it as one unit. T's suite already pins every change. The work is mechanical per engine with no open design, so it cannot grow the way polish batches do. A split now would have thrown away the A and T phases for no reduction in risk.
- **Who sets `Kind`.** I followed A finding 2: one helper per engine, in that engine's file, modelled on `googleHTTPError`. HTTP engines set `Kind` only where the status map is wrong (OpenAI insufficient_quota, DeepL 456). Anthropic and Gemini also set it from the provider's typed error type or status, which is the more specific signal and the thing the stories ask to map, and it agrees with the status map for every documented pair. In-body engines (Status 0) must set it, because Status 0 maps to engine.
- **Message text.** OpenAI, DeepL, Tencent, Youdao, Baidu and Google keep their existing text exactly. Anthropic and Gemini API errors now render `he.Error()` (for example `anthropic error: HTTP 401 authentication_error: invalid x-api-key`) inside their existing format, where they used to render the SDK's text. That old text held the request URL and the raw body (evidence.md), which the `HTTPError.Message` contract forbids. Transport errors keep the old text and chain, so `TestEngineTransportFailureWrapsCauseAndHasNoFormatArtifacts` still holds.
- **Truncation detail.** No new i18n key (A finding 4). The detail is the engine's existing API-error format with `finish_reason length`, `stop_reason max_tokens` or `finishReason MAX_TOKENS`. The headline comes from `translate.failedTooLong`.
- **Gemini raw bodies.** I keep `Message` only when `Status` is a canonical `UPPER_CASE` status. genai fills `Status` with the HTTP status line and `Message` with the raw body when the body is not its error object (evidence.md).
- **Unpinned codes I mapped.** These come from the same documented tables T cited and are marked in the code comments. Tencent `AuthFailure.InvalidSecretId` maps to auth and `ResourceInsufficient` to quota (named by the story, to be verified). Baidu 54005 (long queries too frequent) maps to rate_limit and 52001 (timeout) to unavailable. Gemini INTERNAL and UNAUTHENTICATED are named in the story. Not mapped, as T left them: Anthropic's "credit balance too low" 400, Gemini daily vs per-minute quota, Baidu 58002, DeepL 529, Youdao 412.
- **`bufferBound` match.** `strings.Contains` on the localized buffer text, rather than equality, so a wrap on the way up cannot hide it. The text is specific enough that a false match is not a practical risk.
- **`writeCString` on overflow.** Writes an empty string (`buf[0] = 0`) and returns -1, so a caller that ignores the return still reads no half payload.

## Reuse / extend-vs-new

All of this extends the reconstructed Reuse map in handoff-A.md. It uses `engine.HTTPError` and `withText`. There is no new error type and no new field. `translate.ClassifyEngineError` is untouched; the only edit in that package is a comment. It uses the existing `model.ErrorKind*` values with no new kind, and the existing `translate.failed*` headlines with no per-category engine copy. `ErrAPIKey` and `NewNotConfigured` are reused with no new stub or sentinel. The bridge code follows the three-place `BridgeErr*` contract. `writeCString` itself was changed, with no second writer. No timer was added to `kai_translate`. Nothing on handoff-A's "Phase 7: what counts as a parallel path" list was added.

## Architecture notes for A

- Layers: engine (seven provider files, errors.go, the Apple mapping), the Swift bridge (one shared helper, one new code), enginelimits (pure helper), i18n data. No new module. Dependency direction is unchanged: engines convert SDK errors inside `Prompt`/`Translate`, so `translate` still imports no SDK.
- Contract changes: a new bridge error code `unsupported_pair` (Go, Swift and i18n). `writeCString` now returns -1 on overflow, which is what its comment already promised. Every Go caller already guards `n < 0` or `n <= 0` (evidence.md). `enginelimits/plan.go` now imports `internal/i18n`.
- Behaviour change on a 200: a cut-off LLM answer is now a `too_long` failure (T contract 2; A finding 5's open conflict, settled by T in decisions.md).

## Deviations from spec / wireframe

- #201 "a timeout shows as a timeout": not implemented. It is superseded by #109/#111 (A finding 8), and no timer was added.
- No wireframe (no UI change).

## Tier 1 self-check (incl. tests now GREEN)

Run without the build-env prefix. The plugin's PreToolUse hook refused this run's (issue 212) prefix because it attributes the session to run 211 (`.worktrees/issue-0211-run-a-translate-window`), and it offered that run's prefix or none. T hit the same refusal. I used none, so the plugin's own guard applied. The other run's environment was not used.

Authoritative suite, `bash scripts/test-unit.sh`: **EXIT=0**. The Swift bridge rebuilt, then:

```
ok  	cnb.cool/dtapp/kai/internal/engine	2.581s
ok  	cnb.cool/dtapp/kai/internal/engine/enginelimits	0.029s
ok  	cnb.cool/dtapp/kai/internal/i18n	0.044s
ok  	cnb.cool/dtapp/kai/internal/service	1.378s
ok  	cnb.cool/dtapp/kai/internal/translate	13.887s
ok  	cnb.cool/dtapp/kai/pkg/swiftbridge	0.140s
(every other Go package ok)
 Test Files  82 passed (82)
      Tests  895 passed (895)
(release.test.sh / release-ask-ai.test.sh: all ok)
```

T's tests, verbose (`go test -vet=off -count=1 -v`). None skipped, and `TestWriteCStringReportsOverflow` ran through the rebuilt dylib:

```
--- PASS: TestAppleBridgeUnsupportedPairIsLanguageIndependent
--- PASS: TestAppleUnsupportedPairHasCopyInBothLocales
--- PASS: TestAnthropicFailureReasons
--- PASS: TestBaiduFailureReasons
--- PASS: TestDeepLFailureReasons
--- PASS: TestDeepLSuccessUnchanged
--- PASS: TestGeminiFailureReasons
--- PASS: TestGeminiConstructorFailureIsNotConfigured
--- PASS: TestOpenAIFailureReasons
--- PASS: TestTencentFailureReasons
--- PASS: TestTencentSuccessUnchanged
--- PASS: TestYoudaoFailureReasons
--- PASS: TestYoudaoSuccessUnchanged
--- PASS: TestBufferBound
--- PASS: TestBufferBoundRecognizesReportedOverflow
--- PASS: TestUnsupportedPairLiteral
--- PASS: TestTranslationErrorCasesMapToUnsupportedPair
--- PASS: TestTranslateFailureKeepsDetectedFrom
--- PASS: TestWriteCStringReportsOverflow (0.15s)
```

Static checks:
- `gofmt -l internal pkg`: clean.
- `go build ./internal/... ./pkg/...`: OK. A root `go build ./...` fails only on `main.go`'s `//go:embed all:frontend/dist` (no built frontend in the worktree), which is unrelated.
- `go vet` on the touched packages: only the existing `non-constant format string in call to fmt.Errorf` pattern at lines this change did not add. The suite runs `-vet=off` for this reason. There are no other vet findings.
- `golangci-lint run --new-from-rev=master`: could not run. The installed binary cannot read go1.27's export data (`typecheck: ... export data version 5 is greater than maximum supported version 2`), and it fails on `import "strings"` in an untouched file. This is a tool/toolchain version mismatch in the environment, not a finding.

## Evidence appendix

`docs/handoffs/0212-run-c-failure-reasons/evidence.md` (9 entries): the classifier's Kind-first status map, the constructor-failure stub path, the Apple `n < 0` branch and every other bridge caller's guard, the probe's unwrapped error, genai's raw-body behaviour, the Anthropic SDK's error text, and `TranslationError`'s `~=` and availability.

## Tests that look wrong (for T)

None.

## Known issues

- #201's Swift half is verified only as source text plus compilation. The case names compile against the macOS 27 SDK in the suite's bridge build. Real behaviour on a non-English macOS (an unsupported pair and a missing pack showing the pair message) needs U or a hand check, so the PR should say `Refs #201` until that is done (T's decisions entry).
- Provider error shapes the stories mark "to be verified" stay that way. They are labelled in the code comments.
- Out of scope and unchanged: A's note that `WithSecrets` does not forward `Prompter` (follow-up).

## Files changed

- docs/engine-limits.md
- internal/engine/anthropic.go
- internal/engine/apple_darwin.go
- internal/engine/apple_errors.go
- internal/engine/baidu.go
- internal/engine/deepl.go
- internal/engine/enginelimits/plan.go
- internal/engine/errors.go
- internal/engine/gemini.go
- internal/engine/input_budget.go
- internal/engine/openai.go
- internal/engine/tencent.go
- internal/engine/youdao.go
- internal/i18n/locales/en-US.json
- internal/i18n/locales/split/en-US/errors.json
- internal/i18n/locales/split/zh-CN/errors.json
- internal/i18n/locales/zh-CN.json
- internal/model/model.go
- internal/translate/errors.go
- pkg/swiftbridge/bridge_errors.go
- pkg/swiftbridge/internal/swift/apple_translate.swift
- pkg/swiftbridge/internal/swift/bridge_common.swift
- pkg/swiftbridge/internal/swift/bridge_errors.swift
