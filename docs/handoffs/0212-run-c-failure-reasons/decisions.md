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
