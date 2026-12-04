# Handoff-A-dup: Phase 7 - Run C: failure reasons (#146-#151, #164, #201)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Diff base:** 7e3fb5168847318573258e8ca9aff849f280abd9 (the phase 3 commit)   **Diff head:** ceb3d637c3beef7064851e0bc86f35016f01510d
**Reuse map:** handoff-A.md, "Reuse map (reconstructed)". The brief has no survey.
**Verdict:** PASS

## Summary

F extended the analogous objects the reconstructed map named and built no parallel path. Every failure is still an `engine.HTTPError` wrapped with `withText`. `translate.ClassifyEngineError` is unchanged (comment-only edit). No new `ErrorKind`, no new i18n copy layer, no new stub or sentinel, no timer in `kai_translate`. None of the six "parallel path" triggers in handoff-A.md fired.

## Checks against handoff-A's Phase 7 list

| Trigger | Result |
|---|---|
| Second classifier or per-engine kind table outside the engine files | None. The kind tables (`anthropicErrorKinds`, `geminiStatusKinds`, `baiduErrorKinds`, `tencentErrorKinds`, `youdaoErrorKinds`) sit in each engine's own file, as `googleHTTPError` does. `internal/translate` gained only a comment. |
| Per-provider error type instead of `HTTPError` | None. Every helper returns `*HTTPError`. No field was added to it. |
| Per-category engine copy repeating `translate.failed*` | None. Each helper keeps the engine's existing `err.<engine>_api_error` text. The only new key is `err.apple_unsupported_pair`, under the bridge three-place rule and in both locales. |
| Translate-only overflow writer beside `writeCString` | None. `writeCString` itself now returns -1 on overflow, and its callers' existing `n < 0` guards report it. |
| New not-configured stub or sentinel | None. `NewGemini` wraps the existing `ErrAPIKey`. |
| Timer in `kai_translate` | None. |

## Findings

| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/engine/anthropic.go` (`anthropicErrorKinds`), `internal/engine/gemini.go` (`geminiStatusKinds`) | Most entries restate what the status map in `translate/errors.go` already gives for the documented HTTP code. F says so in the comments, and the provider type is the more specific signal. It is a small redundancy and not a second classifier, because it lives inside the engine and only sets `Kind`. | Optional follow-up: keep only entries where the status map is wrong. Not blocking. |
| 2 | warn | `internal/engine/errors.go` (`truncatedOutputError`), `internal/engine/openai.go`, `internal/engine/anthropic.go`, `internal/engine/gemini.go` | The three LLM engines repeat the shape "SDK error to HTTPError, then withText". Each SDK's error type differs, so folding this into one helper would need an adapter and would be over-abstraction. The part that was identical, the truncation failure, is already shared in `truncatedOutputError`. | None. The duplication is justified by the differing SDK types. |
| 3 | warn | `internal/engine/enginelimits/plan.go` | `plan.go` now imports `internal/i18n`, so the "pure, no project import" claim in its header has one exception, which F noted in the header. The coupling is the one handoff-A finding 6 required (teach `bufferBound` the new overflow signal). It does not duplicate anything. | None. |

No block findings. Rework drift: there was no rework cycle, so there is none to re-flag. Dependency direction is unchanged: engines convert SDK errors inside `Prompt`, and `translate` still imports no SDK.

## Notes for F

None (PASS).
