# Handoff-S: Phase 8 - Run C: failure reasons (#146-#151, #164, #201)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Issue:** #212 (stories #146, #147, #148, #149, #150, #151, #164, #201)
**Handoff-T reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-A.md (plan, PASS) and handoff-A-dup.md (anti-duplication gate, PASS)
**Handoff-F reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-F.md (and evidence.md)
**Operator-facing report:** N/A (no visual surface; see the visual precondition below)

## A precondition

Confirmed. handoff-A.md is PASS (10 warn findings, no block). handoff-A-dup.md is PASS (3 warn findings, none of the six "parallel path" triggers fired).

## T precondition

Confirmed. handoff-T-green.md reports zero blocking issues. I checked that the audited tree is the tree T ran: `git diff a532ef9..HEAD -- . ':!docs/handoffs'` is empty, so no non-handoff file changed after F's commit.

## Visual-diff-tool precondition (visual / web projects only)

N/A. This change has no visual surface: Go engines, the Swift bridge, i18n data and docs. handoff-A.md says "Wireframe: N/A (no UI change: the frontend already renders every kind these stories produce)", and no `.ts`, `.vue` or CSS file is in the diff. The browser-tool and pixel-diff preconditions and the HTML report apply to visual audits only, so none was produced.

## Visual diff results (visual / web projects only)

N/A (see above).

## Preview / spec sanity check

The stories are the source of truth. Two internal tensions in them, neither a reason to hold the run, because F's code follows the more specific text and no F-A-T-S cycle is being spent against a defective spec:

1. **#201 Acceptance "a timeout shows as a timeout"** contradicts the principal's own decision note in the same issue ("no fixed time limits ... the 20-second-wait item is handled by #109 (the wait is removed)") and #111 (no timer in `kai_translate`). The decision note settles it. F did not add a timer and `TestTranslateWaitHasNoTimer` forbids one. I rule the Acceptance line superseded, as A finding 8 did.
2. **"existing behaviour on success is unchanged" versus "report finish reason length as text too long"** (#146-#148): a cut-off answer is a 200 today and becomes a failure. A left this to S. I rule for the Goal sentence, as T did: a translation cut at the output cap is not a success, and a complete answer is unchanged (guarded by `prompter_test.go`). The PR body must state this behaviour change.

## Spec compliance

| Story | Requirement | Compliant | Notes |
|---|---|---|---|
| #146 OpenAI | 401 invalid key to auth, 429 `insufficient_quota` to quota, 429 rate limit to rate_limit, 5xx to unavailable | YES | `openaiHTTPError` (openai.go); `TestOpenAIFailureReasons` pins all four from the documented body shapes |
| #146 | `finish_reason "length"` reported as text too long | YES | `truncatedOutputError`, `HTTPError{Status 0, Kind too_long}`, checked inside `Prompt` so the context-retranslation path gets it |
| #147 Anthropic | `billing_error`, `rate_limit_error`, `overloaded_error`, `authentication_error`, `permission_error` | YES | `anthropicErrorKinds`; the message is read from the `{"error":{"message"}}` envelope, never the SDK text (which held the URL and raw body) |
| #147 | `stop_reason "max_tokens"` to text too long | YES | |
| #147 | missing-key check | YES (already present) | `TestMissingKeyPathsWrapAPIKeySentinel` existed before this run |
| #147 | the 400 "credit balance is too low" message | NOT MAPPED, as the story allows | The story marks it "to be verified" and tells the engineer to mark unconfirmed shapes rather than guess. It is labelled in `anthropicErrorKinds`' comment. It is the commonest real Anthropic out-of-credit failure, so verify and map it in a follow-up |
| #148 Gemini | `RESOURCE_EXHAUSTED`, `PERMISSION_DENIED`/`UNAUTHENTICATED`, `UNAVAILABLE`/`INTERNAL`, `MAX_TOKENS` | YES | `geminiStatusKinds`; `INTERNAL` and `UNAUTHENTICATED` are unpinned table rows, labelled |
| #148 | "distinguish quota from rate limit (to be verified)" | PARTIAL, as the story allows | Every `RESOURCE_EXHAUSTED` is `rate_limit`; the distinction stays "to be verified" in the code comment. Say so in the PR |
| #148 | constructor failure reported as not configured | YES | `NewGemini`'s two config errors wrap `ErrAPIKey`; `TestGeminiConstructorFailureIsNotConfigured` |
| #148 | (beyond the Goal) invalid key arrives as 400 `INVALID_ARGUMENT` + ErrorInfo `API_KEY_INVALID` | YES | Mapped to auth, labelled "to be verified"; sound, since the status map would have called it a generic engine error |
| #149 DeepL | status judged before the body is decoded; 456 quota, 403, 429, 5xx, 413 | YES | `deeplHTTPError`; an empty or HTML error body keeps its status; the 200 path is untouched |
| #150 Tencent | `Response.Error.Code` to categories | YES | `tencentErrorKinds` + `tencentErrorKind`; the table and its URL are cited and marked "to be verified" |
| #151 Youdao | `errorCode` to categories | YES | `youdaoErrorKinds`; body code 401 is quota, not auth (the text fallback would have misread it) |
| #164 Baidu | in-body `error_code` to categories | YES | `baiduErrorKinds`; 58002 has no category in the story and stays generic |
| #201 Apple | pair detection independent of the macOS language | YES for Go and the Swift source; live behaviour NOT verified | Fixed bridge code `unsupported_pair`, chosen in Swift by `TranslationError` case (`translateErrorCode`), wraps `ErrUnsupportedPair`, keeps `from` (#80). The Swift half is a source-text check plus the bridge build. Needs U or a hand check on a non-English macOS |
| #201 | an unsupported pair and a missing language pack show the pair message | YES (same caveat) | `.notInstalled` is the case a missing pack throws; the bridge's own comment at the low-latency check says so |
| #201 | a timeout shows as a timeout | SUPERSEDED | See the sanity check. Not implemented, by design |
| #201 | output over 64 KB reported, not truncated | YES | `writeCString` returns -1 and leaves an empty string; Go's existing `n < 0` branch reports `err.apple_translate_buffer`. Every other Go caller guards `n < 0` or `n <= 0` (evidence.md; I re-read `correct_apple_darwin.go`, `ocr_vision_darwin.go`, `platform_darwin.go`, `apple_darwin.go`). The 64 KiB size is kept, so the measured Apple budget is unmoved |
| #201 | the probe keeps detecting the buffer | YES | `bufferBound` counts the engine's buffer text in either locale; the comments that expected "#106 raises the buffer" are updated |
| All | "nothing in the shown detail contains a key or token" | YES in the product, WEAKLY evidenced by the new tests | See finding R1: the assertion can only pass for these fixtures. The mechanism is `WithSecrets` + `SanitizeDetail`, both tested elsewhere (`TestWithSecretsRedactsAndKeepsChain`, `TestRegisterEnginesRedactsConfiguredSecret`, `TestSanitizeDetail`) |
| All | each category produced from the provider's real shape, doc link in the test comment | YES | Every provider test file cites its documentation; unconfirmed shapes are labelled |
| All | success unchanged | YES | `TestDeepL/Tencent/YoudaoSuccessUnchanged`, plus the existing `prompter_test.go` and `baidu_test.go` |
| #146-#151, #164 | "Coordinate with #83/#87-#94 so 'text too long' uses the engine's budget" | YES, as far as it is a code instruction | No behaviour follows from it: the chunker already sizes input by `engine.InputBudget`. F updated the budget comments and `docs/engine-limits.md` so the LLM engines' stop-reason check is recorded next to #92-#94, which re-measure the output cap |

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | Every engine returns the one `engine.HTTPError` through `withText`; no new field, error type, kind or sentinel. `ClassifyEngineError` is untouched (comment only) |
| Error handling | PASS | Categories are set where the status map is wrong or there is no status. Transport errors keep the SDK error in the chain, so `net.Error` still classifies as network. I ran the unmutated engine on a Gemini 503 with an HTML body and a Tencent sub-code: `kind=unavailable`, text `gemini error: HTTP 503` with no HTML; `RequestLimitExceeded.UinLimitExceeded` is `rate_limit`, `InternalError.Foo` is `unavailable` |
| UI/UX match to spec | N/A | No UI change; the frontend already maps each kind to its headline |
| Accessibility | N/A | |
| Architecture gate | PASS | A (plan) PASS and A-dup PASS. My quality findings do not conflict with either: none concerns architecture |
| Code organization | PASS | One helper per engine in its own file, as `googleHTTPError` does. No TODO/FIXME in the diff, `gofmt -l internal pkg` is empty, no new dependency. `bridge_common.swift` lost two literal NUL bytes in a comment (now the text `\0`), so git sees it as text again; benign |
| Security | PASS | No key or token is added to any detail. Anthropic and Gemini no longer render the SDK text (URL and raw body); DeepL and Gemini keep raw non-JSON bodies out of `Message`. Whether the tests prove it is a test finding (R1-R3), not a product one |
| Performance | PASS | DeepL reads at most 4 KiB of an error body; nothing is added to the success path |
| Visual regression | N/A | No Playwright suite and no visual surface |
| Naming consistency | PASS | `<engine>_errors_test.go` as A ruled; `BridgeErrUnsupportedPair` / `BRIDGE_ERR_UNSUPPORTED_PAIR` / `err.apple_unsupported_pair` follow the three-place contract in both locales |
| Test quality (`testing/test-quality.md` §7) | FAIL (test-only, three findings) | See below |

### Test-quality audit (§7)

19 tests, about 1,000 lines of test for the eight stories: proportionate. The provider tests are table cases over one shared assertion, so the count follows the behaviours, not the files. The regression guards (`*SuccessUnchanged`, `TestTranslateFailureKeepsDetectedFrom`) each pin a stated acceptance clause that no new-behaviour test can pin, and each can fail for a change in the code it guards, so I keep them. `TestWriteCStringReportsOverflow` is the one dylib test and the only way to reach the Swift helper. `TestBufferBoundRecognizesReportedOverflow` and the two Apple Go tests each name one behaviour. The mapping tests fail for the right reason: T mutated three production files and each went red with the expected assertion.

I ran three further mutations on a scratch copy of the sources (the worktree was not touched), plus one probe. Baseline was green.

| # | Mutation of the production code | Result | Meaning |
|---|---|---|---|
| M1 | `deeplHTTPError` puts the raw non-JSON body into `Message` | `TestDeepLFailureReasons` stays GREEN | The "no raw HTML" assertion cannot fail for the engine defect it names |
| M2 | `geminiHTTPError` drops its non-canonical-status guard (keeps genai's raw-body message) | `TestGeminiFailureReasons` stays GREEN | A branch F added on purpose (evidence.md, genai `api_client.go:566-578`) has no test |
| M3 | `tencentErrorKind` loses its `RequestLimitExceeded.*` / `InternalError.*` family rule | `TestTencentFailureReasons` stays GREEN | A branch F added has no test |

Findings (all test-only; no production change is required):

- **R1. `assertFailureReason` secrets check is unreachable.** `failure_reasons_helpers_test.go` checks the configured secrets against `translate.SanitizeDetail(err.Error())`. The sanitizer redacts `sk-` keys, strips URL queries and `key=` pairs, masks Bearer tokens and replaces HTML, for any engine. No fixture puts a credential in a provider body, so on the sanitized text the assertion cannot fail. Check the engine's own text (`err.Error()`) instead, which is strictly stronger and reachable if an engine ever puts a request URL or header in its message. handoff-T-green.md's "the shared assertion checks it in every provider test" is overstated until this is done.
- **R2. DeepL's HTML check cannot fail (M1).** `deepl_errors_test.go` asserts "no `<html` / `<title`" on the sanitized text, and `SanitizeDetail` replaces HTML for any engine. Assert on `err.Error()`. This pins `deeplHTTPError`'s promise that an HTML page never reaches the user. The status-first behaviour of #149 is already pinned by the 503 case, so this is the secondary property only.
- **R3. Gemini's non-canonical-status branch is unpinned (M2).** Add one `TestGeminiFailureReasons` case: a 503 with a `text/html` body (the table hard-codes `application/json`, so give it a content-type field). Want `unavailable` from the status map, a typed `*HTTPError`, and no `<html` / `<title` in `err.Error()`. On the unmutated engine this gives `unavailable` and `gemini error: HTTP 503`; under M2 the HTML reaches the text, so the case would fail for the right reason.
- **R4. Tencent's family rule is unpinned (M3).** Add two rows to `TestTencentFailureReasons`: one `RequestLimitExceeded.<sub-code>` to `rate_limit` and one `InternalError.<sub-code>` to `unavailable`, with a comment that cites the same Tencent table and says the sub-codes are representative of the family and "to be verified". On the unmutated engine they give `rate_limit` and `unavailable`; with the loop removed they give `engine`.

Everything else in the suite stays as it is. Do not add rows for the unpinned table entries (Tencent `InvalidSecretId` / `ResourceInsufficient`, Baidu 54005 / 52001, Gemini `INTERNAL` / `UNAUTHENTICATED`): they are data in a lookup that the pinned rows already exercise, so one test per entry is the fan-out §3 forbids.

## Scope check

F delivered the eight stories' scope, with two documented departures: #201's timeout line (superseded, not implemented) and the "to be verified" residuals above (Anthropic's "credit balance too low", Gemini's quota versus rate limit, Baidu 58002, DeepL 529, Youdao 412), which the stories allow to stay open. Over-delivery is small and justified: the Gemini `API_KEY_INVALID` mapping, a few unpinned table rows from the same documented tables (labelled), and the NUL-byte cleanup in `bridge_common.swift`. F proceeded past the scope-cap heuristic (about 23 production files) with a stated reason that A and T did not contest; I agree, since the work is one mechanical pattern per engine and every change has a test.

## Verdict

REWORK — TEST-ONLY: no `src/` change is required. Route to T. Required changes:

1. `internal/engine/failure_reasons_helpers_test.go`, `assertFailureReason`: check `secrets` against `err.Error()` (R1). Keep the typed-error, kind and `%!(` checks.
2. `internal/engine/deepl_errors_test.go`, `TestDeepLFailureReasons`: assert "no raw HTML" on `err.Error()` (R2).
3. `internal/engine/gemini_errors_test.go`, `TestGeminiFailureReasons`: add the non-JSON 503 HTML case with a content-type field in the table, asserting `unavailable`, a typed error, and no HTML in `err.Error()` (R3).
4. `internal/engine/tencent_errors_test.go`, `TestTencentFailureReasons`: add one `RequestLimitExceeded.*` row and one `InternalError.*` row (R4).

After the change, T should rerun M1, M2 and M3 (or equivalent) and report that each now goes red, then `bash scripts/test-unit.sh`. Production code, the Swift bridge, i18n and docs are accepted as they stand; I found no defect in them.

## Advisory notes

Non-blocking; for the PR text and follow-ups.

- **PR text.** `Closes #146, #147, #148, #149, #150, #151, #164`; `Refs #201` until U or a hand check confirms an unsupported pair and a missing language pack show the pair message on a non-English macOS. State in the body: (a) a cut-off LLM answer is now a `too_long` failure instead of a silently truncated success (ruling above); (b) #201's timeout line is superseded by #109/#111; (c) Anthropic's 400 "credit balance is too low" and Gemini's quota-versus-rate-limit split are still "to be verified". File follow-ups for (c).
- **CHANGELOG.** `CHANGELOG.md` says to add a line under `[Unreleased]` when a change merges, and `scripts/changelog-check.sh` lists PRs it does not cover. This change is user-visible (clearer failure reasons; a truncated answer now fails; the pair message no longer depends on the macOS language). I did not make it a rework item, to keep the round test-only; add the line in the PR or at release.
- **Stale comment.** `internal/engine/errors.go:17-19` still says `ErrUnsupportedPair` covers "an unsupported target and the Apple bridge's no_source_lang"; it now also covers `unsupported_pair`. `apple_errors.go` is already updated.
- **Swift source test.** `TestTranslationErrorCasesMapToUnsupportedPair` checks that the four case names and the constant appear in comment-stripped code. It would still pass if a case sat under `default`. It is the repo's accepted pattern for Swift and the bridge build compiles the names, so I accept it; the live check is the real proof.
- **Out of scope (from A, still true).** `WithSecrets` does not forward `Prompter`, so the context retranslation (#48) skips registered LLM engines. File it as its own issue.
- **Tooling.** `golangci-lint` could not run (binary older than go1.27), so CI lint is the only lint signal. The plugin's PreToolUse hook refused this run's build-env prefix for me too (it named run 214). I ran my scratch probe without the prefix and used no other run's environment. I did not re-run the full suite: T-green ran it on an identical tree. The scratch copy and probe script were removed, and `git status` is clean.
