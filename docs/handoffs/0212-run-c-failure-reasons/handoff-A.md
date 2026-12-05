# Handoff-A: Phase 3 - Run C: failure reasons (#146-#151, #164, #201)  (up-front plan review)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Brief reviewed:** docs/handoffs/0212-run-c-failure-reasons/brief.md   **Reuse map:** none in the brief (no survey.md); reconstructed below from docs/handoffs/96-brief.md (its "Reuse map" and decisions D1, D2, D5, D6)   **Wireframe:** N/A (no UI change: the frontend already renders every kind these stories produce)
**Verdict:** PASS

## Summary

PASS. Each story's own "Do" section names the right seam: return failures as the #96 typed error (`engine.HTTPError`), wrapped so that `translate.ClassifyEngineError` stays the only classifier, and map to the existing #96 categories. These are the follow-ups #96 deferred in its decision D6, and the plan extends that pipeline rather than building beside it. There are no block findings. The brief leaves several design choices open: who sets `Kind`, how truncated output is signalled, how 64 KB overflow is reported, and the copy layer. Each one has a single answer that matches the existing pattern, and the answers are recorded here for T and F so the Phase 7 gate has a fixed target.

## Reuse map (reconstructed; T, F and the Phase 7 gate use this one)

| Concern | Extend this (existing) | Do NOT build |
|---|---|---|
| Provider failure shape | `engine.HTTPError{Status, Code, Message, Kind}` (`internal/engine/errors.go:20-55`) wrapped with `withText` (`errors.go:67-72`) | a per-provider error struct, a new field on `HTTPError` (Engine/Provider), or a raw body in `Message` |
| Provider code to kind | one helper per engine in that engine's own file, modelled on `googleHTTPError` (`google.go:116-127`), setting `Kind` only where the status map is wrong or `Status` is 0 | a per-provider table in `translate`, or kind logic in the frontend |
| Classification | `translate.ClassifyEngineError` / `httpErrorKind` (`internal/translate/errors.go:62-104`), unchanged | a second classifier anywhere |
| Categories | `model.ErrorKind*` (`internal/model/model.go:256-266`), no new kinds | new kind strings |
| User-facing headline | `failureMessage` + `translate.failed*` keys (`frontend/src/utils/resultPane.ts:99-140`) | per-category engine copy (finding 4) |
| Not configured | `NewNotConfigured` + `ErrAPIKey` (`notconfigured.go`, `service/engine_wrapper.go:107-122`) | a new stub or sentinel |
| Apple bridge codes | `swiftbridge.BridgeErr*` three-place contract (`pkg/swiftbridge/bridge_errors.go:8-17`, `internal/swift/bridge_errors.swift`) + `appleBridgeError` (`internal/engine/apple_errors.go`) | a second Swift-to-Go error channel |
| Bridge output write | `writeCString` (`pkg/swiftbridge/internal/swift/bridge_common.swift:22-33`), the one helper | a translate-only writer beside it |
| Secrets | `WithSecrets` (registration) + `SanitizeDetail` in `failurePayload` (`translate/service.go:478-492`) | a per-engine redaction step |

## Findings

| # | Severity | Plan element | Drift dimension | Finding | Suggested fix |
|---|---|---|---|---|---|
| 1 | warn | Brief: no survey, no Reuse map, no extend-vs-new line | pattern consistency | The brief is the issue copied verbatim ("1 source file(s) read"). The extension target can still be determined, because the stories name `engine.HTTPError` and the #96 categories and `docs/handoffs/96-brief.md` defines the seam. | Use the reconstructed map above as this run's Reuse map. |
| 2 | warn | "map its error codes" (#146-#151, #164) | layering | The stories don't say who turns a provider code into a kind. `errors.go:9-12` says engines only attach facts. `errors.go:27-31` and 96-brief D1 let an engine set `Kind` when it knows its provider better than the status map, and google is the only precedent. Baidu, Tencent and Youdao report failures inside a 200 body (`Status` 0), so without `Kind` the status map can only return `engine`. OpenAI `insufficient_quota` arrives as 429 and would read as `rate_limit`. DeepL 456 is unknown to the map. | Use a per-engine helper (e.g. `deeplHTTPError(status, msg)`, `baiduAPIError(code, msg)`) that returns `withText(<the engine's existing localized text>, &HTTPError{...})`. Set `Code` to the provider code and `Message` to the provider's message, never a raw body. Set `Kind` only where needed (DeepL 456 to quota, OpenAI 429 + insufficient_quota to quota, every in-body code you map). Classifier unchanged. |
| 3 | warn | SDK errors (#146 OpenAI, #147 Anthropic, #148 Gemini) | dependency direction | `openai.Error`, `anthropic.Error` and `genai.APIError` must not reach `translate`, which does not import the SDKs today. | Convert to `HTTPError` inside each engine's `Prompt` (OpenAI `StatusCode`/`Code`/`Type`; Anthropic `StatusCode`/`Type()`; genai `Code`/`Status`). Keep the existing texts (`err.openai_model_gone`, `err.openai_api_error`, `err.anthropic_api_error`, `err.gemini_api_error`). Transport errors stay as they are, so `net.Error` classification is untouched. |
| 4 | warn | "to clear messages"; Area "engine i18n" | duplication (copy layer) | The clear message for each category already exists. The frontend picks `translate.failedAuth/Quota/RateLimit/Unavailable/TooLong` from `error_kind`, and the engine's text is the muted detail line. Per-category engine copy (e.g. `err.openai_quota`, `err.deepl_rate_limit`) would add a second copy layer repeating the headline, across 7 engines, 5 categories and 2 locales. | Add no per-category engine i18n keys for the HTTP and SDK engines (google reuses its single `err.google_http`). New engine keys are only for new Apple bridge codes, under the three-place rule, in both `locales/split/en-US` and `zh-CN` (the parity test enforces both). |
| 5 | warn | "finish reason length / stop_reason max_tokens / MAX_TOKENS is text too long" (#146-#148 Goal) | contract shape | No existing signal covers a 200 response whose output was cut at the cap: `input_budget.go:128-134` and `docs/engine-limits.md:43` both say no LLM engine checks it. The brief picks no shape. Separately, Acceptance says "existing behaviour on success is unchanged", but this turns a truncated 200 into a failure. That conflict is for S/O, not A. | Use `HTTPError{Code: <provider reason, e.g. "length", "max_tokens", "MAX_TOKENS">, Kind: model.ErrorKindTooLong}` with `Status` 0, which `errors.go:20-22` already defines as "reported inside a 200 body". No classifier change is needed. Check inside `Prompt`, where the reason is visible. Update `input_budget.go:132-133`, `docs/engine-limits.md:43` and the `ErrorKindTooLong` comment (`model.go:264`) in the same change. |
| 6 | warn | Apple: "output over 64 KB is reported, not truncated" (#201) | cross-cutting / hidden coupling | `writeCString` is shared by 21 bridge call sites and truncates silently. Reporting overflow changes what the limits probe sees: `enginelimits.bufferBound` (`plan.go:370-385`) recognizes an overflow only by json's `unexpected end of JSON input`. The probe is build-tagged `enginelimits && darwin`, so the unit suite stays green while the detector stops working. The comments in `apple_darwin.go:168-170`, `input_budget.go:96` and `docs/engine-limits.md:20,33` still expect "#106" (the private number of this story) to raise the buffer. | Keep the 64 KiB buffer: the Apple budget (`input_budget.go:99`) is measured and must not move without a probe run. Make `writeCString` return -1 when the payload does not fit, matching its existing -1 guards, so Go's `n < 0` branch reports `err.apple_translate_buffer`. Confirm each Go caller's `n < 0` / `n <= 0` branch. Teach `bufferBound` the new overflow signal and update its `plan_test.go` cases. Update the "#106 raises the buffer" comments. |
| 7 | warn | Apple: fixed `TranslationError` case (#201) | pattern consistency | A new bridge code must follow the three-place contract (`bridge_errors.go:8-17`). | Add new codes to Go `BridgeErr*`, Swift `BRIDGE_ERR_*` and `err.apple_<code>` together. Pair cases wrap `ErrUnsupportedPair` as `no_source_lang` does (`apple_errors.go:36-38`). Keep `localizedDescription` as the detail and keep sending `from` (#80). Add the codes to the logging switch in `apple_darwin.go:197-217`. Update the comments that justify the text fallback by `apple_translate` (`translate/errors.go:59-60`, `apple_errors.go:18-21`, `bridge_errors.go:12-13`). Keep `classifyText`'s list unless nothing else needs it. |
| 8 | warn | Apple: "a timeout shows as a timeout" (#201 Acceptance) | contradicts settled architecture | `kai_translate` has had no timer since #111 (`apple_translate.swift:521-522`), and the principal's 2026-09-26 note on the story removed the wait. Adding a timeout code with a new wait would undo that design. | Add no timer and no translate-timeout bridge code. In the PR, call that Acceptance line superseded by #109/#111. A ctx deadline still classifies as `network` (`translate/errors.go:77-79`). |
| 9 | warn | Gemini "bad config is silently never loaded; report as not configured" (#148 Goal) | reuse | #96 already registers a stub when the constructor fails (`engine_wrapper.go:107-120`). But `NewGemini`'s errors (`gemini.go:30,48`) are not `ErrAPIKey`, so the stub classifies as `engine`, not `not_configured`. Separately, Anthropic's missing-key check (#147 Goal) already exists (`anthropic.go:68-70,106-108`). | If S wants `not_configured`, wrap NewGemini's config-error returns with `withText(msg, ErrAPIKey)` (96-brief D2: in-engine checks wrap the same sentinel). Add no new stub, sentinel or kind. |
| 10 | warn | Test file placement | naming / file structure | Not stated in the brief. | Name new tests `<engine>_errors_test.go` in `internal/engine`, as `google_errors_test.go` is. LLM fixtures inject the httptest URL through the SDK base URL, as `prompter_test.go` does. Classifier cases go in `translate/errors_test.go` only if the classifier changes. Bridge-code parity follows `pkg/swiftbridge`'s source tests. |

## Phase 7 gate: what counts as a parallel path

A BLOCK at Phase 7 is due if F adds any of the following, since the brief justifies none of them in writing:

- a second classifier, or a kind table keyed by engine name outside the engine files
- a per-provider error type instead of `HTTPError`
- per-category engine copy that repeats `translate.failed*` headlines
- a translate-only overflow writer beside `writeCString`
- a new not-configured stub or sentinel
- a timer in `kai_translate`

## Notes for O

No amendment needed (PASS). Two spec points belong to S, not to A, and should be recorded before T-red:

1. Truncated LLM output becoming a `too_long` failure conflicts with "existing behaviour on success is unchanged" (finding 5).
2. #201's "a timeout shows as a timeout" is superseded by #109/#111 (finding 8).

Out of scope but noticed (file as a follow-up, do not fix here): `WithSecrets` does not forward `Prompter`. `secretRedactor` (`secrets.go:56-72`) forwards only `SupportsAutoSource` and the not-configured marker. `registerEngines` wraps every credentialed engine (`engine_wrapper.go:122`). So `context_translate.go:172,193`'s `tr.(engine.Prompter)` never matches a registered LLM engine, and the context retranslation (#48) silently skips to its fallbacks. `secrets.go:29-32` names this exact hazard.

## Patterns referenced

- `internal/engine/errors.go` and `internal/engine/google.go:116-127` (`googleHTTPError`): the typed error and the only `Kind` precedent
- `internal/translate/errors.go:46-104`: the only classifier and its status map
- `docs/handoffs/96-brief.md` (Reuse map, D1, D2, D5, D6): the design these stories extend
- `pkg/swiftbridge/bridge_errors.go` + `internal/engine/apple_errors.go`: the bridge code contract
- `internal/engine/enginelimits/plan.go:358-385` + `internal/engine/input_budget.go:86-136`: the buffer and output-cap couplings
