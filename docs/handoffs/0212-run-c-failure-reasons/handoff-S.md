# Handoff-S: Phase 8 - Run C: failure reasons (#146-#151, #164, #201)  (round 2, after the test-only REWORK)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Issue:** #212 (stories #146, #147, #148, #149, #150, #151, #164, #201)
**Handoff-T reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-T-green.md (round 2, "Test-only rework"; and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-A.md (plan, PASS) and handoff-A-dup.md (anti-duplication gate, round 2, PASS)
**Handoff-F reviewed:** docs/handoffs/0212-run-c-failure-reasons/handoff-F.md (and evidence.md, decisions.md)
**Operator-facing report:** N/A (no visual surface; see the visual precondition below)

Round 1 of this gate (commit d2ba92d) returned REWORK, test-only, with four required changes (R1-R4). T made them. This round re-audits the repaired tests and re-confirms that nothing else moved.

## A precondition

Confirmed. handoff-A.md is PASS (no block). handoff-A-dup.md was re-run after the rework and is PASS (4 warn findings, no block; none of the six "parallel path" triggers fired).

## T precondition

Confirmed. handoff-T-green.md reports "Blocking issues: None" for both the original and the rework round, with `bash scripts/test-unit.sh` at EXIT=0.

I checked that the audited tree is the tree T ran. `git diff --stat 3cff672..HEAD -- . ':!docs/handoffs'` is empty (3cff672 is T-green round 2), so only handoff files changed after T. Against round 1, `git diff --stat a532ef9..HEAD -- . ':!docs/handoffs'` lists exactly four files, all `internal/engine/*_test.go`: `deepl_errors_test.go`, `failure_reasons_helpers_test.go`, `gemini_errors_test.go`, `tencent_errors_test.go`. No production file, Swift file, i18n file or doc changed in the rework. `gofmt -l internal pkg` is empty and `git status` is clean.

## Visual-diff-tool precondition (visual / web projects only)

N/A. This change has no visual surface: Go engines, the Swift bridge, i18n data and docs. handoff-A.md says "Wireframe: N/A (no UI change: the frontend already renders every kind these stories produce)", and no `.ts`, `.vue` or CSS file is in the diff. The browser-tool and pixel-diff preconditions and the HTML report apply to visual audits only, so none was produced.

## Visual diff results (visual / web projects only)

N/A (see above).

## Preview / spec sanity check

Unchanged from round 1; the rulings stand. The stories are the source of truth, and two internal tensions in them do not justify an ADVISORY-HOLD because F's code follows the more specific text:

1. **#201 Acceptance "a timeout shows as a timeout"** contradicts the principal's decision note in the same issue ("no fixed time limits ... the wait is removed", see #109) and #111 (no timer in `kai_translate`). The decision note settles it. F added no timer and `TestTranslateWaitHasNoTimer` forbids one. I rule the Acceptance line superseded, as A finding 8 did.
2. **"existing behaviour on success is unchanged" versus "report finish reason length as text too long"** (#146-#148): a cut-off answer was a 200 and is now a failure. I rule for the Goal sentence: a translation cut at the output cap is not a success, and a complete answer is unchanged (guarded by `prompter_test.go`). The PR body must state this behaviour change.

## Re-audit of the four required changes

| Round-1 finding | Required change | Done? | Evidence |
|---|---|---|---|
| R1. `assertFailureReason` secrets check unreachable | Check `secrets` against `err.Error()`, keep the typed-error, kind and `%!(` checks | YES | `failure_reasons_helpers_test.go`: loop is now `strings.Contains(err.Error(), s)`; the other three checks are untouched; the comment says why the sanitized text could never fail |
| R2. DeepL's HTML check cannot fail (M1) | Assert "no raw HTML" on `err.Error()` | YES | `deepl_errors_test.go`: the check reads `err.Error()`; the now-unused `translate` import is removed |
| R3. Gemini's non-canonical-status branch unpinned (M2) | A 503 `text/html` case with a content-type field; want `unavailable`, a typed error, no HTML in `err.Error()` | YES | `gemini_errors_test.go`: table gains `contentType` ("" means JSON); new case "503 with an HTML body is unavailable and shows no HTML"; every case also asserts no HTML in `err.Error()`; the typed error and kind come from the shared helper |
| R4. Tencent's family rule unpinned (M3) | One `RequestLimitExceeded.*` row and one `InternalError.*` row, with a comment citing the table and saying "to be verified" | YES | `tencent_errors_test.go`: rows `RequestLimitExceeded.UinLimitExceeded` (rate_limit) and `InternalError.BackendTimeout` (unavailable); the header comment labels them representative of the family and "to be verified". No rows were added for the other table entries, as I asked |

### Independent mutation check (I re-ran it; I did not rely on T's table)

I copied `go.mod`, `go.sum`, `internal/`, `pkg/` and `docs/` from the worktree into a scratch directory under my session scratchpad, made one fresh copy per mutation, and ran `go test -vet=off ./internal/engine/ -run 'FailureReasons|SuccessUnchanged' -count=1` on each. The worktree was not touched. The baseline (unmutated) is `ok`.

| # | Mutation of the production code | Result | Failing assertion |
|---|---|---|---|
| Baseline | none | `ok` | |
| M1 | `deeplHTTPError` puts the raw non-JSON body into `Message` | RED | `TestDeepLFailureReasons/503_with_an_HTML_body_is_unavailable`, `deepl_errors_test.go:53`: error text `DeepL: API error <html><head><title>503 ...` "carries the raw HTML body" |
| M2 | `geminiHTTPError` loses its `isCanonicalStatus` guard | RED | `TestGeminiFailureReasons/503_with_an_HTML_body_is_unavailable_and_shows_no_HTML`, `gemini_errors_test.go:83`: error text `gemini error: HTTP 503 503 Service Unavailable: <html>...` carries the raw HTML body |
| M3 | `tencentErrorKind` loses its family loop | RED | both new rows: `ClassifyEngineError = "engine", want "rate_limit"` and `"engine", want "unavailable"` (`tencent_errors_test.go:55`) |
| M4 (for R1) | `deeplHTTPError` appends the request's `Authorization` header to its message | RED | every DeepL case, `deepl_errors_test.go:49`: error text `... DeepL-Auth-Key 0123abcd-...:fx` "contains a configured secret" |

All four go red for the right reason, and each failure names the behaviour that was removed. The three round-1 gaps are closed and R1's check is now reachable. M4 matters most: it shows that "nothing in the shown detail contains a key or token" is now enforced by a test that can fail, which is the clause every one of the eight stories lists in its Acceptance section.

I also ran the whole `./internal/engine/...` tree (engine and enginelimits) on the unmutated scratch copy: both `ok`. An earlier run without `docs/` failed three tests that read `docs/engine-limits.md` and `docs/quality-limits.md`; that was my scratch copy missing the directory, not a defect, and it went away once `docs/` was copied. T-green's full `bash scripts/test-unit.sh` (EXIT=0: Go 20 `ok` packages, frontend 82 files / 895 tests, release scripts `ok`) ran on this exact tree, so I did not run it again.

## Spec compliance

Production code is byte-identical to the tree I accepted in round 1 (see the T precondition), so the round-1 compliance table stands. It is repeated here so this handoff is complete.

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
| #148 | (beyond the Goal) invalid key arrives as 400 `INVALID_ARGUMENT` + ErrorInfo `API_KEY_INVALID` | YES | Mapped to auth, labelled "to be verified" |
| #148 | a non-JSON (HTML) 503 | YES, now pinned | Kind from the HTTP status, `Code`/`Message` dropped, no HTML in the text (R3) |
| #149 DeepL | status judged before the body is decoded; 456 quota, 403, 429, 5xx, 413 | YES | `deeplHTTPError`; an empty or HTML error body keeps its status, and the HTML never reaches the text (now pinned by R2); the 200 path is untouched |
| #150 Tencent | `Response.Error.Code` to categories | YES | `tencentErrorKinds` + `tencentErrorKind`; the table and its URL are cited and marked "to be verified"; the family rule is now pinned (R4) |
| #151 Youdao | `errorCode` to categories | YES | `youdaoErrorKinds`; body code 401 is quota, not auth |
| #164 Baidu | in-body `error_code` to categories | YES | `baiduErrorKinds`; 58002 has no category in the story and stays generic |
| #201 Apple | pair detection independent of the macOS language | YES for Go and the Swift source; live behaviour NOT verified | Fixed bridge code `unsupported_pair`, chosen in Swift by `TranslationError` case, wraps `ErrUnsupportedPair`, keeps `from` (#80). The Swift half is a source-text check plus the bridge build. Needs U or a hand check on a non-English macOS |
| #201 | an unsupported pair and a missing language pack show the pair message | YES (same caveat) | `.notInstalled` is the case a missing pack throws, per the bridge's own comment |
| #201 | a timeout shows as a timeout | SUPERSEDED | See the sanity check. Not implemented, by design |
| #201 | output over 64 KB reported, not truncated | YES | `writeCString` returns -1 and leaves an empty string; Go's `n < 0` branch reports `err.apple_translate_buffer`; every other Go caller guards `n < 0` or `n <= 0` (evidence.md). The 64 KiB size is kept |
| #201 | the probe keeps detecting the buffer | YES | `bufferBound` counts the engine's buffer text in either locale |
| All | "nothing in the shown detail contains a key or token" | YES, now with a test that can fail | The product mechanism is `WithSecrets` + `SanitizeDetail`; the new tests additionally pin that no engine puts a secret in its own text (R1, proven by M4) |
| All | each category produced from the provider's real shape, doc link in the test comment | YES | Every provider test file cites its documentation; unconfirmed shapes are labelled |
| All | success unchanged | YES | `TestDeepL/Tencent/YoudaoSuccessUnchanged`, plus the existing `prompter_test.go` and `baidu_test.go` |

## Quality audit

| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | Every engine returns the one `engine.HTTPError` through `withText`; no new field, error type, kind or sentinel. `ClassifyEngineError` is untouched (comment only) |
| Error handling | PASS | Categories are set where the status map is wrong or there is no status. Transport errors keep the SDK error in the chain. The Gemini HTML 503 and the Tencent sub-code family behaviour are now pinned, not only observed |
| UI/UX match to spec | N/A | No UI change; the frontend already maps each kind to its headline |
| Accessibility | N/A | |
| Architecture gate | PASS | A (plan) PASS and A-dup (round 2) PASS. My findings do not conflict with either: none concerns architecture, and the rework added no production line |
| Code organization | PASS | One helper per engine in its own file, as `googleHTTPError` does. No TODO/FIXME in the added lines, `gofmt -l internal pkg` is empty, no new dependency |
| Security | PASS | No key or token is added to any detail. Anthropic and Gemini no longer render the SDK text (URL and raw body); DeepL and Gemini keep raw non-JSON bodies out of `Message`. The tests now prove it (R1, R2, R3; M1, M2 and M4 each go red) |
| Performance | PASS | DeepL reads at most 4 KiB of an error body; nothing is added to the success path |
| Visual regression | N/A | No Playwright suite and no visual surface |
| Naming consistency | PASS | `<engine>_errors_test.go` as A ruled; `BridgeErrUnsupportedPair` / `BRIDGE_ERR_UNSUPPORTED_PAIR` / `err.apple_unsupported_pair` follow the three-place contract in both locales |
| Test quality (`testing/test-quality.md` §7) | PASS | See below |

### Test-quality audit (§7), round 2

- **Per test.** Each test names one behaviour and fails in isolation for the right reason. The four repairs are the proof: M1-M4 each turned a specific named case red with a message that states the removed behaviour (raw HTML in the text, a secret in the text, a family rule that classifies as `engine`). The new Gemini and Tencent cases are table rows over the shared helper, at the cheapest tier that can reach the branch (httptest server or a pure mapping), and none re-proves another case.
- **Per suite.** 19 tests, about 1,000 lines of test for eight stories and about 700 lines of production change: proportionate. The rework added two table rows and one table field, not new test functions. The unpinned table entries (Tencent `InvalidSecretId` / `ResourceInsufficient`, Baidu 54005 / 52001, Gemini `INTERNAL` / `UNAUTHENTICATED`) stay unpinned on purpose: they are data in a lookup that the pinned rows already exercise, and a test per entry is the fan-out §3 forbids.
- **Smells.** The round-1 unreachable-outcome smell (a check on sanitized text that no fixture could trip) is gone: the checks now read `err.Error()`. No assertion-free, tautological, mock-shaped, snapshot or coverage-padding test is in the diff. The regression guards (`*SuccessUnchanged`, `TestTranslateFailureKeepsDetectedFrom`) each pin a stated acceptance clause and can fail for a change in the code they guard.
- **"Delete or merge" findings.** None. The same three-line "no `<html` / `<title`" check appears in `deepl_errors_test.go` and `gemini_errors_test.go`; it is two uses of a tiny predicate over different engines, not a duplicated signal, so I leave it.

## Scope check

F delivered the eight stories' scope, with two documented departures: #201's timeout line (superseded, not implemented) and the "to be verified" residuals (Anthropic's "credit balance too low", Gemini's quota versus rate limit, Baidu 58002, DeepL 529, Youdao 412), which the stories allow to stay open. Over-delivery is small and justified: the Gemini `API_KEY_INVALID` mapping, a few unpinned table rows from the same documented tables (labelled), and the NUL-byte cleanup in `bridge_common.swift`. F proceeded past the scope-cap heuristic (about 23 production files) with a stated reason that A and T did not contest; I agree, since the work is one mechanical pattern per engine and every change has a test. The test-only rework stayed within the four files and four changes I named: no scope growth.

## Verdict

PASS — all acceptance criteria met, spec-compliant, quality acceptable. Ready for O to commit.

All four round-1 test findings are fixed and I re-verified each by mutation. Production code, the Swift bridge, i18n and docs are unchanged since round 1, where I found no defect in them.

## Advisory notes

Non-blocking; for the PR text and follow-ups.

- **PR text.** `Closes #146, #147, #148, #149, #150, #151, #164`; `Refs #201` until U or a hand check confirms an unsupported pair and a missing language pack show the pair message on a non-English macOS. State in the body: (a) a cut-off LLM answer is now a `too_long` failure instead of a silently truncated success (ruling above); (b) #201's timeout line is superseded by #109/#111; (c) Anthropic's 400 "credit balance is too low" and Gemini's quota-versus-rate-limit split are still "to be verified". File follow-ups for (c).
- **CHANGELOG.** `CHANGELOG.md` asks for a line under `[Unreleased]`, but `docs/releasing.md` ("Changelog coverage") says this is a release-time checklist run by `scripts/changelog-check.sh`, not a merge gate, and that gating pipeline PRs on it is a separate decision. So it is not a spec miss. The change is user-visible (clearer failure reasons; a truncated answer now fails; the pair message no longer depends on the macOS language), so add the line in the PR or at release.
- **Stale comment.** `internal/engine/errors.go:17-19` still says `ErrUnsupportedPair` covers "an unsupported target and the Apple bridge's no_source_lang"; it now also covers `unsupported_pair`. `apple_errors.go` is already updated. Comment only, no behaviour: I did not spend an F-A-T-S cycle on it. Fix it in the PR or the next change in that file.
- **Swift source test.** `TestTranslationErrorCasesMapToUnsupportedPair` checks that the four case names and the constant appear in comment-stripped code. It would still pass if a case sat under `default`. It is the repo's accepted pattern for Swift and the bridge build compiles the names, so I accept it; the live check is the real proof.
- **Out of scope (from A, still true).** `WithSecrets` does not forward `Prompter`, so the context retranslation (#48) skips registered LLM engines. File it as its own issue.
- **Tooling.** `golangci-lint` could not run (binary older than go1.27), so CI lint is the only lint signal. The plugin's PreToolUse hook refused this run's build-env prefix for me, as it did for F, T and A: it attributed the session to run 210 (earlier phases saw 214, 211 and 210), and offered that run's prefix "or none". I ran my Go-only checks without the prefix and did not use another run's environment. No Rust, Playwright or screenshot step is involved. This is a tooling fault, not a change defect; it would be worth fixing in the plugin.
- **Scratch.** My mutation copies lived under my session scratchpad, not in the worktree; `git status` is clean.
