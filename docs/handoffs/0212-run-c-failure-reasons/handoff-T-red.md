# Handoff-T-red: Phase 4 - Run C: failure reasons (#146-#151, #164, #201)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Brief / wireframe reviewed:** docs/handoffs/0212-run-c-failure-reasons/brief.md, handoff-A.md (the reconstructed Reuse map and findings 1-10), the eight story issues (#146-#151, #164, #201, read in full with `gh issue view` for their Goal and Do sections). Wireframe: N/A (no UI change).

## A precondition

Confirmed: A returned PASS on the plan (handoff-A.md, 10 warn findings, no block findings).

## Contract decisions F implements against

Each one follows a handoff-A ruling. Where A left the choice open, the decision is recorded in decisions.md.

1. **Every provider failure is an `*engine.HTTPError` in the chain.** The category is what `translate.ClassifyEngineError` returns, and the frontend already turns that category into the headline key (`translate.failed*`, covered by `resultPane.test.ts`). Some failures classify correctly today only because the text fallback finds something like "401" in the message. Those cases still fail RED, because each story's Do says "classification does not depend on message text" (A findings 2 and 3).
2. **Truncated LLM output is a `too_long` failure:** OpenAI `finish_reason: "length"`, Anthropic `stop_reason: "max_tokens"`, Gemini `finishReason: "MAX_TOKENS"` (A finding 5: `HTTPError{Status 0, Kind too_long}`). A full answer (`stop` / `end_turn` / `STOP` / no reason given) must still succeed. The existing `prompter_test.go` success cases guard that.
3. **Apple pair failures use one new bridge code, `"unsupported_pair"`.** It covers the Translation framework's `TranslationError` cases `.unsupportedLanguagePairing`, `.unsupportedSourceLanguage`, `.unsupportedTargetLanguage` and `.notInstalled` (the missing language pack). The three places are Swift `BRIDGE_ERR_UNSUPPORTED_PAIR`, a Go `BridgeErr*` constant (its name is F's choice; the tests pin only the literal) and the copy key `err.apple_unsupported_pair` in en-US and zh-CN. The code wraps `ErrUnsupportedPair`, keeps the detail, and keeps sending `from` (#80).
4. **`writeCString` returns -1 when the payload does not fit** (A finding 6). The 64 KiB buffer stays.
5. **`bufferBound` counts the engine's buffer error as overflow evidence:** an error whose text is `i18n.T("err.apple_translate_buffer")` in the current locale, under the same projection rule.
6. **Gemini constructor failures classify as `not_configured`** (story #148 Goal; A finding 9: wrap `NewGemini`'s config-error returns with `ErrAPIKey`).
7. **No timeout test for Apple.** A finding 8 calls #201's "a timeout shows as a timeout" superseded by #109/#111. No timer may be added; `swift_source_test.go:TestTranslateWaitHasNoTimer` already guards that.

## Tests authored

All of these are unit tests: an httptest server or a pure function. The exception is the `writeCString` test, which goes through the real dylib that the suite's build step produces, because it is the only way to exercise the Swift helper. Provider tests are in the external package `engine_test`, so they can call the real classifier (`translate` imports `engine`, so an internal test would make an import cycle). The shared assertion lives in `internal/engine/failure_reasons_helpers_test.go` (`assertFailureReason`). It checks four things: an `*engine.HTTPError` is in the chain; `ClassifyEngineError` returns the wanted kind; the shown detail (`translate.SanitizeDetail(err.Error())`, as `failurePayload` builds it) contains no configured key or secret; and the text has no `%!(`. Each test file's comment cites the provider's doc link (Acceptance). Shapes the stories mark "to be verified" are labelled as such in the comments.

| Test (file) | Story / criterion pinned | Cases |
|---|---|---|
| `TestOpenAIFailureReasons` (internal/engine/openai_errors_test.go) | #146 categories, secrets absent | 401 invalid_api_key→auth; 429 insufficient_quota→quota; 429 rate_limit_exceeded→rate_limit; 503 overloaded→unavailable; 200 finish_reason length→too_long |
| `TestAnthropicFailureReasons` (anthropic_errors_test.go) | #147 | 401 authentication_error→auth; 403 permission_error→auth; 402 billing_error→quota; 429 rate_limit_error→rate_limit; 529 overloaded_error→unavailable; 413 request_too_large→too_long; 200 stop_reason max_tokens→too_long |
| `TestGeminiFailureReasons` (gemini_errors_test.go) | #148 | 429 RESOURCE_EXHAUSTED→rate_limit; 403 PERMISSION_DENIED→auth; 400 INVALID_ARGUMENT + ErrorInfo API_KEY_INVALID→auth (the real invalid-key shape); 503 UNAVAILABLE→unavailable; 200 MAX_TOKENS→too_long |
| `TestGeminiConstructorFailureIsNotConfigured` (gemini_errors_test.go) | #148 Goal "report it as not configured" | A `NewGemini` error, through the `NewNotConfigured` stub `registerEngines` uses, classifies as not_configured |
| `TestDeepLFailureReasons` (deepl_errors_test.go) | #149: status checked before decoding | 403 empty body→auth; 456→quota; 429→rate_limit; 503 HTML body→unavailable (and no raw HTML in the shown detail); 413→too_long |
| `TestTencentFailureReasons` (tencent_errors_test.go) | #150 | AuthFailure.SecretIdNotFound / SignatureFailure→auth; RequestLimitExceeded→rate_limit; FailedOperation.NoFreeAmount / ServiceIsolate→quota; UnsupportedOperation.TextTooLong→too_long; InternalError→unavailable |
| `TestYoudaoFailureReasons` (youdao_errors_test.go) | #151 | 108, 202→auth; 401 (account overdue)→quota; 411→rate_limit; 103→too_long |
| `TestBaiduFailureReasons` (baidu_errors_test.go) | #164 | 52003, 54001→auth; 54003→rate_limit; 54004→quota; 52002→unavailable |
| `TestAppleBridgeUnsupportedPairIsLanguageIndependent` (internal/engine/apple_errors_test.go) | #201 "with macOS set to a non-English language, an unsupported pair and a missing language pack still show the language-pair message" | Code `unsupported_pair` with a French detail wraps `ErrUnsupportedPair`, keeps the detail, and keeps the #80 detected source |
| `TestAppleUnsupportedPairHasCopyInBothLocales` (apple_errors_test.go) | #201, three-place contract | `err.apple_unsupported_pair` has copy in en-US and zh-CN and is the copy rendered |
| `TestUnsupportedPairLiteral` (pkg/swiftbridge/apple_translate_error_source_test.go) | #201, Swift half of the literal | `BRIDGE_ERR_UNSUPPORTED_PAIR = "unsupported_pair"` |
| `TestTranslationErrorCasesMapToUnsupportedPair` (same file) | #201: fixed identifier instead of `localizedDescription` | The Swift code (comments stripped) reads `TranslationError`, names the four cases, and reports `BRIDGE_ERR_UNSUPPORTED_PAIR`. This is a source-text check, the repo's established pattern for the Swift half: no unit test can make Translation.framework fail in a chosen language, and the build step compiles the case names. |
| `TestWriteCStringReportsOverflow` (pkg/swiftbridge/write_cstring_darwin_test.go, darwin) | #201 "output over 64 KB is reported, not truncated" | Through the real dylib: `kai_detect_language("")` writes a fixed 26-byte payload. A cap of payload+1 returns 26; a cap of 26 or 8 must return -1. |
| `TestBufferBoundRecognizesReportedOverflow` (internal/engine/enginelimits/plan_test.go) | A finding 6: the probe keeps detecting the buffer | `bufferBound(0, 70000, <buffer error>)` is true and `(0, 40000, …)` is false in both locales; another Apple error is not evidence |

**Regression guards.** These pass at RED by design. They pin "the engine's existing behaviour on success is unchanged" and the #80 `from`, which no new behaviour test can pin:
- `TestDeepLSuccessUnchanged`, `TestTencentSuccessUnchanged`, `TestYoudaoSuccessUnchanged`: these engines had no success test, and DeepL's decode path is being restructured. OpenAI, Anthropic, Gemini and Baidu success is already guarded by `prompter_test.go` and `baidu_test.go`.
- `TestTranslateFailureKeepsDetectedFrom` (apple_translate_error_source_test.go): every `bridgeErrorJSON` payload in kai_translate's catch block keeps `from:`. The framework refuses lang→same-lang with a pair error, and #80 depends on that field.

**Deliberately not pinned** (the stories say "to be verified" or name no category; F may map these and must mark them so):
- Anthropic's "credit balance is too low" 400.
- Gemini's per-day versus per-minute `RESOURCE_EXHAUSTED`.
- Baidu 58002.
- DeepL 529.
- Apple `unableToIdentifyLanguage` / `nothingToTranslate` (they stay `apple_translate`).
- Gemini 401 / 500, OpenAI 500: these take the same status-map path as a pinned case.

**Already done before this run (no new test):** Anthropic's missing-key check exists and is tested (`errors_test.go:TestMissingKeyPathsWrapAPIKeySentinel`).

## RED confirmation

Command: the authoritative suite `bash scripts/test-unit.sh`, run in the worktree. The Swift bridge build succeeded, then `go test -vet=off ./internal/... ./pkg/... -count=1` exited 1. Because of `set -e` the script stopped there, so the frontend and release-script steps did not run. They contain no files this phase touched. Failing packages: `internal/engine`, `internal/engine/enginelimits`, `pkg/swiftbridge`. Every other Go package returned `ok`. No compile error anywhere: the tests use literals rather than not-yet-existing symbols, so nothing else in a package is hidden.

Each failure, verbatim (one line per case, trimmed):

```
openai_errors_test.go:57: errors.As(*engine.HTTPError) = false ... "OpenAI: 接口错误 Incorrect API key provided: sk-test-****cdef. ..."
openai_errors_test.go:57: ClassifyEngineError = "engine", want "auth"
openai_errors_test.go:57: ClassifyEngineError = "engine", want "quota"        (429 insufficient_quota)
openai_errors_test.go:57: ClassifyEngineError = "engine", want "rate_limit"   (429 rate_limit_exceeded)
openai_errors_test.go:57: ClassifyEngineError = "engine", want "unavailable"  (503)
openai_errors_test.go:55: no error; got result &{Engine:openai ... Result:你好，这是一段被截断的 ...}   (finish_reason length)
anthropic_errors_test.go:66: errors.As(*engine.HTTPError) = false ... "anthropic error: POST \"http://127.0.0.1:…/v1/messages\": 401 Unauthorized {...}"   (401, 403: text fallback already says auth; typed error missing)
anthropic_errors_test.go:66: ClassifyEngineError = "engine", want "quota"        (402 billing_error)
anthropic_errors_test.go:66: ClassifyEngineError = "engine", want "rate_limit"   (429)
anthropic_errors_test.go:66: ClassifyEngineError = "engine", want "unavailable"  (529)
anthropic_errors_test.go:66: ClassifyEngineError = "engine", want "too_long"     (413)
anthropic_errors_test.go:64: no error; got result &{Engine:anthropic ... Result:部分译文 ...}   (stop_reason max_tokens)
gemini_errors_test.go:67: ClassifyEngineError = "engine", want "rate_limit"   (429 RESOURCE_EXHAUSTED)
gemini_errors_test.go:67: errors.As(*engine.HTTPError) = false ... "gemini error: Error 403, ... PERMISSION_DENIED ..."   (typed error missing)
gemini_errors_test.go:67: ClassifyEngineError = "engine", want "auth"         (400 API_KEY_INVALID)
gemini_errors_test.go:67: ClassifyEngineError = "engine", want "unavailable"  (503)
gemini_errors_test.go:65: no error; got result &{Engine:gemini ... Result:部分译文 ...}   (MAX_TOKENS)
gemini_errors_test.go:84: ClassifyEngineError = "engine", want "not_configured" (error text "gemini error: 客户端未初始化")
deepl_errors_test.go:50: ClassifyEngineError = "engine", want "auth" (error text "DeepL: 解析响应失败: EOF")   (403 empty body: decoded before the status, status lost)
deepl_errors_test.go:50: ClassifyEngineError = "engine", want "quota"   ("DeepL: 接口错误 Quota Exceeded")
deepl_errors_test.go:50: ClassifyEngineError = "engine", want "rate_limit"
deepl_errors_test.go:50: ClassifyEngineError = "engine", want "unavailable" ("DeepL: 解析响应失败: invalid character '<' ...")
deepl_errors_test.go:50: ClassifyEngineError = "engine", want "too_long"
tencent_errors_test.go:48: ClassifyEngineError = "engine", want "auth" / "auth" / "rate_limit" / "quota" / "quota" / "too_long" / "unavailable"   (one per code; typed error missing in all)
youdao_errors_test.go:43: ClassifyEngineError = "engine", want "auth"   (108, 202)
youdao_errors_test.go:43: ClassifyEngineError = "auth", want "quota" (error text "有道翻译: 接口错误 401")   (text fallback misreads body code 401)
youdao_errors_test.go:43: ClassifyEngineError = "engine", want "rate_limit" / "too_long"   (411, 103)
baidu_errors_test.go:46: errors.As(*engine.HTTPError) = false ... "百度翻译: 接口错误 52003: UNAUTHORIZED USER"
baidu_errors_test.go:46: ClassifyEngineError = "engine", want "auth" / "rate_limit" / "quota" / "unavailable"   (54001, 54003, 54004, 52002)
apple_errors_test.go:64: errors.Is(ErrUnsupportedPair) = false for code unsupported_pair with a non-English detail: [dynamic-bridge] System translation failed: engine returned an error (Impossible de traduire. ...)
apple_errors_test.go:83: en-US: err.apple_unsupported_pair has no copy (i18n.T returned "err.apple_unsupported_pair")
apple_errors_test.go:83: zh-CN: err.apple_unsupported_pair has no copy (i18n.T returned "err.apple_unsupported_pair")
plan_test.go:555: en-US: bufferBound(0, 70000, "[dynamic-bridge] System translation failed: output buffer insufficient") = false, want true
plan_test.go:555: zh-CN: bufferBound(0, 70000, "[动态桥接] 系统翻译失败: 输出缓冲区不足") = false, want true
apple_translate_error_source_test.go:31: bridge_errors.swift declares no BRIDGE_ERR_UNSUPPORTED_PAIR
apple_translate_error_source_test.go:52: no Swift code reads the error as a TranslationError
apple_translate_error_source_test.go:56: TranslationError case unsupportedLanguagePairing / unsupportedSourceLanguage / unsupportedTargetLanguage / notInstalled is not mapped in code
apple_translate_error_source_test.go:60: no Swift code reports BRIDGE_ERR_UNSUPPORTED_PAIR
write_cstring_darwin_test.go:45: cap 26 for a 26-byte payload returned 25 ("{\"confidence\":0,\"lang\":\"\""), want -1: the overflow was truncated instead of reported
write_cstring_darwin_test.go:45: cap 8 for a 26-byte payload returned 7 ("{\"confi"), want -1: the overflow was truncated instead of reported
```

Every failure is the feature's own assertion: the typed error is missing, the category is wrong, a truncated answer is passed off as success, the bridge code or copy is missing, or `writeCString` truncates. `TestWriteCStringReportsOverflow` did not skip: the dylib loaded, and the test reproduced the silent truncation.

Guards confirmed passing: `go test -run 'SuccessUnchanged|TestTranslateFailureKeepsDetectedFrom' ./internal/engine/ ./pkg/swiftbridge/` returns ok for both packages. The RED cases finish in milliseconds (`x-should-retry: false` stops the OpenAI and Anthropic SDK backoff; genai has no retry without RetryOptions).

Environment note: the plugin's PreToolUse hook refused the issue-212 build-env prefix this phase was given. It attributes the session to another run (issue 210, `.worktrees/issue-0210-run-d-release-path`) and offered that run's prefix "or none". I ran with no prefix, so the plugin's own guard applied. I did not use the other run's build environment.

## Notes for F

- The literal `"unsupported_pair"` is pinned on both sides. Add the Go `BridgeErr*` constant, the Swift constant, the copy in both `locales/split/*/errors.json` and the merged `locales/*.json` (the embed reads the merged files), and the logging switch case in `apple_darwin.go` (A finding 7).
- `guard_test.go` requires the `appleOutBufPayloadMax` comment to keep pointing at `apple_darwin.go` and `#106`. When you update the "#106 raises the buffer" comments (A finding 6), keep both references.
- `TestEngineTransportFailureWrapsCauseAndHasNoFormatArtifacts` (existing) still requires transport errors to wrap `net.Error`. Convert only API errors to `HTTPError`.
- Truncation: check inside `Prompt`, so the context retranslation path gets it too (A finding 5). Update `input_budget.go:132-133`, `docs/engine-limits.md:43` and the `ErrorKindTooLong` comment.

## Ready for F

RED is valid. F may implement against these tests.
