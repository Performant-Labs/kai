# Decisions: Run C, failure reasons (#212)

## A (architecture review, Phase 3) — 2026-12-04T14:04:46-0700
- **Decided:** PASS, with 10 warn findings and no block findings (handoff-A.md). The stories extend the #96 seam (`engine.HTTPError`, `translate.ClassifyEngineError`, `model.ErrorKind*`, frontend `failureMessage`) as 96-brief D6 planned. The brief has no Reuse map, so handoff-A.md reconstructs one from 96-brief.md, and the Phase 7 gate checks against it. Recorded these rulings:
  - Each engine sets `HTTPError.Kind` in a helper modelled on `googleHTTPError`.
  - SDK errors are converted inside `Prompt`.
  - No per-category engine copy.
  - Truncated LLM output is signalled as `HTTPError{Status 0, Kind too_long}`.
  - `writeCString` returns -1 on overflow, the 64 KiB buffer stays, and `bufferBound` learns the new signal.
  - New Apple codes follow the three-place contract and pair codes wrap `ErrUnsupportedPair`.
  - No timer in `kai_translate`.
  - Gemini's constructor errors wrap `ErrAPIKey` only if S wants `not_configured`.
- **Assumed:** F and T read handoff-A.md before writing code or tests. The SDK error types (`openai.Error`, `anthropic.Error`, `genai.APIError`) expose the fields the stories name. That was not verified against the vendored SDK versions.
- **Hedged:** Two spec conflicts are left to S/O, not A: truncated output becoming a failure versus "success unchanged", and #201's timeout acceptance line versus #109/#111. The `too_long` signal for Apple overflow is not ruled on: it is text-only (`engine`) unless S asks for `too_long`.
- **Evidence:** Read brief.md, `gh issue view` for #146-#151, #164, #201 and #212, docs/handoffs/96-brief.md, `internal/engine/{errors,apple_errors,google,openai,anthropic,gemini,deepl,tencent,youdao,baidu,secrets,notconfigured,prompter,input_budget,apple_darwin}.go`, `internal/engine/enginelimits/plan.go`, `internal/translate/{errors,service,context_translate}.go`, `internal/model/model.go`, `internal/service/engine_wrapper.go`, `pkg/swiftbridge/bridge_errors.go`, `pkg/swiftbridge/internal/swift/{bridge_errors,bridge_common,apple_translate}.swift`, `frontend/src/utils/resultPane.ts`, docs/engine-limits.md.

## T (RED, Phase 4) — 2026-12-04T14:19:47-0700
- **Decided:** RED is valid. 14 behaviour tests (59 failing cases) across `internal/engine`, `internal/engine/enginelimits` and `pkg/swiftbridge`, plus 4 regression guards that pass at RED by design (DeepL, Tencent and Youdao success unchanged; the #80 `from` kept in kai_translate's catch payloads). Rulings:
  - The provider tests sit in the external package `engine_test` so they assert the real `translate.ClassifyEngineError` category. They also require an `*engine.HTTPError` in the chain, so a category reached only through the text fallback still fails.
  - Truncated LLM output (finish_reason length / stop_reason max_tokens / MAX_TOKENS) is a `too_long` failure. That settles A's open conflict with "success unchanged" in favour of the stories' Goal: a cut-off answer is not a success, and a complete answer is still guarded by `prompter_test.go`.
  - Apple uses ONE new bridge code, the literal `"unsupported_pair"`, for TranslationError `.unsupportedLanguagePairing` / `.unsupportedSourceLanguage` / `.unsupportedTargetLanguage` / `.notInstalled`, with the copy key `err.apple_unsupported_pair`.
  - `writeCString` must return -1 on overflow. This is proven through the real dylib via `kai_detect_language("")`, whose payload is a fixed 26 bytes.
  - `bufferBound` recognizes the engine's `err.apple_translate_buffer` text in either locale.
  - Gemini constructor errors classify as `not_configured`.
  - There is no Apple timeout test (A finding 8: superseded by #109/#111).
- **Assumed:** The provider error bodies are the documented or widely observed shapes cited in each test comment. Those the stories mark "to be verified" are labelled so, and the ambiguous ones are left unpinned (Anthropic "credit balance too low", Gemini daily vs per-minute RESOURCE_EXHAUSTED, Baidu 58002, DeepL 529, Apple unableToIdentifyLanguage / nothingToTranslate). Gemini's invalid key comes back as 400 INVALID_ARGUMENT + ErrorInfo API_KEY_INVALID, not as the PERMISSION_DENIED/UNAUTHENTICATED the story lists, so that shape is pinned as auth. Tencent `InternalError` and Baidu `52002` read as unavailable.
- **Hedged:** The Swift half of #201 is a source-text check (the repo's pattern for Swift). The real non-English-macOS behaviour needs U or a hand check: the PR should say `Refs #201` until that check is done. The plugin hook refused the issue-212 build-env prefix because it attributes the session to run 210. The suite ran with no prefix, under the plugin's own guard, and the other run's environment was not used.
- **Evidence:** `bash scripts/test-unit.sh` exited 1 at its go test step. `internal/engine`, `internal/engine/enginelimits` and `pkg/swiftbridge` FAIL with the assertion messages quoted in handoff-T-red.md, and every other Go package is ok. The guards pass in a `go test -run` rerun. Sources read: the story issues via `gh issue view`; `internal/engine/{errors,google,deepl,baidu,tencent,youdao,openai,anthropic,gemini,apple_errors,apple_darwin,notconfigured,detected_source}.go`; `internal/translate/{errors,sanitize,service}.go`; `pkg/swiftbridge/{bridge_errors.go,internal/swift/*.swift}`; `internal/engine/enginelimits/plan.go`; the SDK retry code (openai-go v3.66.0, anthropic-sdk-go v1.75.0 x-should-retry; genai v1.71.0 no retry without RetryOptions).

## F (implementation, Phase 5) — 2026-12-04T14:49:35-0700
- **Decided:** I implemented against T's RED. The whole authoritative suite is GREEN (`bash scripts/test-unit.sh` exit 0) and all 19 of T's tests pass, none skipped. Rulings:
  - One helper per engine builds `engine.HTTPError` and sets `Kind` where the status map is wrong or there is no status. Anthropic and Gemini also take `Kind` from the provider's error type or canonical status, which agrees with the status map on every documented pair.
  - A shared `truncatedOutputError` makes a cut-off LLM answer a `too_long` failure. It adds no i18n key: the detail is the existing API-error text.
  - Every existing message stays byte for byte, except Anthropic and Gemini API errors. Those now render the typed error instead of the SDK text, which carried the URL and raw body.
  - DeepL judges the status before decoding.
  - Gemini constructor errors wrap `ErrAPIKey`.
  - Apple gets the `unsupported_pair` code for TranslationError's four pair cases, chosen in Swift by case through `~=`.
  - `writeCString` returns -1 on overflow and keeps the 64 KiB buffer.
  - `bufferBound` counts `err.apple_translate_buffer`.
  - I proceeded past the scope-cap file heuristic, about 23 files. O planned one run and one PR, A passed it, and T's tests pin every change, so splitting would have added cost without reducing risk.
- **Assumed:** The provider shapes and codes are those T cited. I added a few unpinned codes from the same documented tables (Tencent InvalidSecretId and ResourceInsufficient, Baidu 54005 and 52001, Gemini INTERNAL and UNAUTHENTICATED) and marked them in comments. `notInstalled` needs macOS 26 and the bridge's minimum is 27.0, so no availability guard is needed.
- **Hedged:** The non-English-macOS behaviour of #201 is verified only as Swift source plus compilation, so the PR should say `Refs #201` until U or a hand check confirms it. golangci-lint could not run: the installed binary predates go1.27's export data. The plugin hook refused this run's build-env prefix (it attributes the session to run 211), so I ran with no prefix under the plugin's own guard, as T did.
- **Evidence:** handoff-F.md (Tier 1 output) and evidence.md (9 source facts with file:line). Read: the brief, handoff-A, handoff-T-red, the eight story issues, the engine and bridge sources named in handoff-F, the SDK error types (openai-go v3.66.0, anthropic-sdk-go v1.75.0, genai v1.71.0) and the Translation.framework swiftinterface.

## T (verify GREEN + Tier 2, Phase 7) — 2026-12-04
- **Decided:** PASS. `bash scripts/test-unit.sh` exits 0 (82 frontend files, 895 tests, 20 Go packages ok) and all 19 Phase-4 tests pass, none skipped. I mutated three production files (DeepL 456, OpenAI insufficient_quota, Baidu 54004) and each test failed with the expected assertion, so the tests pin behavior. I restored the files afterward. F flagged no wrong tests, so I changed none. No blocking Tier 2 issue.
- **Assumed:** F's evidence.md covers the unchanged-code facts the tests rely on, and my spot-checks relied only on code in the diff, so I added no entries.
- **Hedged:** #201's live behavior on a non-English macOS is unverified (source text plus compilation only), so the PR should say `Refs #201`. golangci-lint could not run because the installed binary is older than go1.27. The plugin hook again refused the issue-212 build-env prefix (it named run 214), so I ran with no prefix under the plugin's own guard and did not use another run's environment.
- **Evidence:** `bash scripts/test-unit.sh` EXIT=0. The verbose run of the 19 tests is all PASS. The mutation runs failed with `ClassifyEngineError = "engine"/"rate_limit", want "quota"`. `gofmt -l` is clean and `bridge_common.swift` has no NUL bytes.

## A (anti-duplication gate, Phase 7) — 2026-12-04
- **Decided:** PASS. Diff 7e3fb51..ceb3d63 extends `engine.HTTPError`/`withText`, the per-engine helper pattern of `googleHTTPError`, the `BridgeErr*` three-place contract and `writeCString`. `ClassifyEngineError` is untouched, and none of handoff-A's six parallel-path triggers fired.
- **Assumed:** The map reconstructed in handoff-A.md is the Reuse map, since the brief has no survey.
- **Hedged:** Three warns, none blocking: the Anthropic and Gemini kind tables partly restate the status map; the three LLM SDK conversions repeat a shape that the differing SDK types justify; `enginelimits/plan.go` now imports `internal/i18n`.
- **Evidence:** read the diff of every non-test file in full, plus handoff-A.md and handoff-F.md. I did not run the suite; T-green did.

## S (spec audit, Phase 8) — 2026-12-04T15:25:00-0700
- **Decided:** REWORK, test-only (handoff-S.md). The production code, Swift bridge, i18n and docs are accepted: all eight stories' categories are produced from the provider shapes and every acceptance line is met or superseded. Four test findings must be fixed by T: the secrets check in `assertFailureReason` runs on sanitized text and cannot fail (R1); DeepL's "no raw HTML" check has the same flaw (R2); Gemini's non-canonical-status branch has no test (R3); Tencent's `RequestLimitExceeded.*` / `InternalError.*` family rule has no test (R4). Rulings recorded:
  - A truncated LLM answer becoming a `too_long` failure beats "success unchanged": the Goal sentence is the more specific text. The PR body must say so.
  - #201's "a timeout shows as a timeout" is superseded by the principal's decision note, #109 and #111.
  - The Apple 64 KiB overflow stays an `engine` kind with `err.apple_translate_buffer`; the story asks only that it be reported, not truncated.
  - PR text: `Closes` #146-#151 and #164, `Refs #201`.
  - No ADVISORY-HOLD: the two spec tensions are settled by the issues' own text, and F followed it.
- **Assumed:** Provider shapes are those the test comments cite; nothing was checked against a live provider. `.notInstalled` is what a missing pack throws on macOS 27, taken from the bridge's own comment at the low-latency check, not run. The sub-code names in R4 are representative of the family, not confirmed against Tencent's current table.
- **Hedged:** #201's live behaviour on a non-English macOS is unverified (Swift source text plus compilation). Anthropic's 400 "credit balance is too low" and Gemini's quota versus rate-limit split stay "to be verified", as the stories allow. I did not re-run the full suite: T-green ran it on a tree identical to the audited one. The plugin hook refused the issue-212 build-env prefix for me too (it named run 214), so my scratch probe ran without it and used no other run's environment.
- **Evidence:** Read the brief, handoff-A, handoff-A-dup, handoff-T-red, handoff-T-green, handoff-F, evidence.md and the eight story issues (`gh issue view`); the full non-test diff 129acb3..HEAD and every new test file; `apple_darwin.go`, `apple_cancel.go`, `correct_apple_darwin.go`, `ocr_vision_darwin.go`, `platform_darwin.go`, `translate/errors.go`, `sanitize.go`, `secrets.go`, `service.go`. `git diff a532ef9..HEAD` outside docs/handoffs is empty; `gofmt -l` is clean; no TODO in the diff. Scratch-copy mutations: M1 (DeepL raw body into Message), M2 (Gemini guard removed) and M3 (Tencent family loop removed) all left their tests GREEN; an unmutated probe gave `unavailable` for a Gemini HTML 503 and `rate_limit` / `unavailable` for the Tencent sub-codes. The worktree was not touched.

## T (green, round 2: test-only rework) — 2026-12-04
- **Decided:** Made S's four test changes (R1-R4) in `internal/engine/*_test.go` only: secrets and HTML are now checked against `err.Error()`, Gemini gains a `text/html` 503 case through a `contentType` table field, and Tencent gains one `RequestLimitExceeded.<sub>` and one `InternalError.<sub>` row. M1-M3 (and an extra M4 that echoes the DeepL auth header into the message) each go RED on a scratch copy; `bash scripts/test-unit.sh` is EXIT=0. Verdict PASS.
- **Assumed:** The Tencent sub-codes (`UinLimitExceeded`, `BackendTimeout`) are representative of their families, not confirmed against Tencent's current table; the comment says "to be verified". The Gemini HTML-503 behaviour is what S's unmutated probe reported (`unavailable`, `gemini error: HTTP 503`), and the new test now pins it.
- **Hedged:** Mutations ran on a scratch copy, not the worktree, so production code stayed untouched. golangci-lint still cannot run here. The hook refused the issue-212 build-env prefix (named run 214), so I ran with no prefix and used no other run's environment.
- **Evidence:** Mutation outputs: M1 `carries the raw HTML body` (DeepL 503 HTML case); M2 `carries the raw HTML body` (Gemini 503 HTML case); M3 `ClassifyEngineError = "engine", want "rate_limit"/"unavailable"`; M4 `contains a configured secret`. Restored copy `ok`. Full suite: Go 20 ok packages, frontend 895/895, release scripts ok.


## A (anti-duplication gate, round 2) — 2026-12-04
- **Decided:** PASS. The S rework changed four test files only; the production diff is the one cleared at ceb3d63. Re-read it against master: every failure stays an `engine.HTTPError` under `withText` (the `googleHTTPError` shape), `truncatedOutputError` is the one shared seam for the three LLM engines, kind tables live in each engine's file, and `translate` gained a comment only.
- **Assumed:** The test-only claim rests on `git diff ceb3d63 HEAD` outside docs/handoffs touching only `*_test.go`.
- **Hedged:** Provider mappings marked "to be verified" in comments are content questions, not structure; not judged here.
- **Evidence:** `git diff master...HEAD` over the engine, enginelimits, translate, model and swiftbridge production files; grep for other `HTTPError{`/`withText(` users and for an existing canonical-status helper.
