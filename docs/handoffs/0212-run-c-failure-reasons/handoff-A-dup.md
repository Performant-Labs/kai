# Handoff-A-dup: Phase 7 - Run C: failure reasons (#146-#151, #164, #201)  (anti-duplication gate, round 2)

**Date:** 2026-12-04
**Branch:** issue-0212-run-c-failure-reasons
**Diff base:** 8e1027fedd1f8736af03f6ad843ae983cefcff66 (master)   **Diff head:** 3cff672d056cadce198e598aee17f6c0f5c92e92
**Reuse map:** handoff-A.md, "Reuse map (reconstructed)". The brief has no survey.
**Verdict:** PASS

## Summary

Re-run after the S REWORK round. That round was test-only: `git diff ceb3d63 HEAD -- . ':!docs/handoffs'` touches four `*_test.go` files and no production file, so the production diff my first pass cleared (ceb3d63) is the one now on the branch. I re-read it against master. F extended the analogous objects and built no parallel path. Every failure is an `engine.HTTPError` wrapped with `withText`, the same shape `google.go` (`googleHTTPError`) already used. `translate.ClassifyEngineError` gained a comment only. No new `ErrorKind`, no second classifier, no new i18n copy layer beyond `err.apple_unsupported_pair`, no stub or sentinel, no timer.

## Checks

| Trigger from handoff-A | Result |
|---|---|
| Second classifier or kind table outside the engine files | None. Kind tables (`anthropicErrorKinds`, `geminiStatusKinds`, `baiduErrorKinds`, `tencentErrorKinds`, `youdaoErrorKinds`) sit in each engine's file, like `googleHTTPError`. |
| Per-provider error type instead of `HTTPError` | None. All helpers return or wrap `*HTTPError`; no field added. |
| Per-category copy repeating `translate.failed*` | None. Each engine keeps its existing `err.<engine>_api_error` text. |
| Overflow writer beside `writeCString` | None. `writeCString` itself returns -1 on overflow; existing callers' guards report it. |
| New not-configured stub or sentinel | None. `NewGemini` wraps the existing `ErrAPIKey`. |
| Timer in `kai_translate` | None. |

## Findings

| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/engine/errors.go` (`truncatedOutputError`) | One shared helper serves OpenAI, Anthropic and Gemini for the cut-off answer. This is the shared seam, not a duplicate; the three call sites pass only their own format and field names. | None. |
| 2 | warn | `internal/engine/gemini.go` (`isCanonicalStatus`) | Small local predicate; grep finds no existing equivalent in `internal/`. | None. |
| 3 | warn | `internal/engine/enginelimits/plan.go` | Now imports `internal/i18n` (header notes the exception). Needed so `bufferBound` recognises the new overflow signal; it duplicates nothing. | None. |
| 4 | warn | `internal/engine/{anthropic,gemini,tencent,baidu,youdao}.go` | Doc-link comments say "to be verified" for several mappings. Content, not structure. | Track in the PR text. |

No block findings. Rework drift: the rework changed tests only, so no architecture drift was introduced. Dependency direction is unchanged: engines convert SDK errors inside `Prompt`, and `translate` imports no SDK.

## Notes for F

None (PASS).
