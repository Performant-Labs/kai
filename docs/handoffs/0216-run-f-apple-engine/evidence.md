# Evidence: 0216-run-f-apple-engine (#216)

Source facts the diff relies on that live in unchanged code.

## F (Phase 6)

- **Fact:** the engine's fast mode is one process-wide atomic flag, so the probe must restore it (it would otherwise leak into the other probe and cancel tests in the same binary).
  **Source:** `internal/engine/apple_speed.go:25-32`
  **Verbatim excerpt:**
  > var appleFastTranslate atomic.Bool
  >
  > // SetAppleFastTranslate syncs the "faster System translation" setting into the engine (issue
  > // #10). main.go calls it at startup and from the settings OnChange callback; false keeps the
  > // default high-fidelity path.
  > func SetAppleFastTranslate(on bool) {
  > 	appleFastTranslate.Store(on)
  > }

- **Fact:** with a dylib that lacks `kai_translate_strategy`, the engine drops the strategy and runs the default path with no Notice; only the `degraded` flag marks it. That is why the probe requires `swiftbridge.KaiTranslateStrategy != nil` before a fast session.
  **Source:** `internal/engine/apple_speed.go:137-144`
  **Verbatim excerpt:**
  > func translateEntryFor(strategyEntry appleTranslateEntry, plainEntry appleTranslatePlain) (entry appleTranslateEntry, degraded bool) {
  > 	if strategyEntry != nil {
  > 		return strategyEntry, false
  > 	}
  > 	return func(src, dst, text string, token int64, _ int32, out unsafe.Pointer, outCap int32) int32 {
  > 		return plainEntry(src, dst, text, token, out, outCap)
  > 	}, true
  > }

- **Fact:** an older dylib leaves `swiftbridge.KaiTranslateStrategy` nil, while translation keeps working through `KaiTranslate`.
  **Source:** `pkg/swiftbridge/load.go:66-71`
  **Verbatim excerpt:**
  > 	// KaiTranslateStrategy is kai_translate's strategy-taking form (issue #10): strategy 0 is
  > 	// exactly KaiTranslate (the default high-fidelity path), 1 is Apple's low-latency fast mode.
  > 	// A separate symbol, not a wider kai_translate, so an older dylib (nil here) still serves the
  > 	// old entry point and translation keeps working — only the fast mode is unavailable until the
  > 	// bridge is rebuilt.
  > 	KaiTranslateStrategy func(src string, dst string, text string, token int64, strategy int32, out unsafe.Pointer, outCap int32) int32

- **Fact:** the missing-pack fallback re-runs a fast call at strategy 0 and marks a successful retry only through the returned notice, which becomes the result's `Notice`. The probe reads `Notice` to tell a fallen-back call apart.
  **Source:** `internal/engine/apple_speed.go:179-194`
  **Verbatim excerpt:**
  > 	strategy := appleStrategyInt32()
  > 	res, err = call(strategy)
  > 	if err != nil {
  > 		return nil, "", err
  > 	}
  > 	if strategy != 0 && res.Code == swiftbridge.BridgeErrLowLatencyPackMissing && canRetry() {
  > 		res, err = call(0)
  > 		if err != nil {
  > 			return nil, "", err
  > 		}
  > 		if res.Code == "" {
  > 			return res, i18n.T("err.apple_low_latency_pack_missing"), nil
  > 		}
  > 		return res, "", nil
  > 	}
  > 	return res, "", nil

- **Fact:** `Notice` is the `TranslateResult` field that the fallback sets.
  **Source:** `internal/model/model.go:298`
  **Verbatim excerpt:**
  > 	Notice string `json:"notice,omitempty"`

- **Fact:** `p.ready`'s precheck accepts any non-empty result, so with fast mode on, a pair whose `.lowLatency` pack is missing passes it (the fallback succeeds). The quality probe therefore runs its own fast precheck (`fastReady`) that reads the Notice.
  **Source:** `internal/engine/enginelimits/probe_test.go:424-430`
  **Verbatim excerpt:**
  > 		res, d, err := p.call(s, s.warm, precheckCeiling)
  > 		if err != nil || res.Result == "" {
  > 			if !isOptional {
  > 				t.Fatalf("probe prerequisite failed: a one-sentence %s translation failed after %s (error: %v). %s", s.pair(), d, err, prereqHelp)
  > 			}
  > 			t.Logf("PROBE precheck pair=%s first_call_ms=%d ok=false skipped=true error=%q", s.pair(), d.Milliseconds(), errText(err))
  > 			continue

- **Fact:** `qualitySession.run` stops the session on a planned pair with no ready script, so a pair that `fastReady` drops must also be removed from the plan (`TestProbeQuality` filters it).
  **Source:** `internal/engine/enginelimits/quality_probe_test.go:274`
  **Verbatim excerpt:**
  > 			qs.p.t.Fatalf("probe bug: the quality plan has pair %s, which has no ready script", pt.pair)

- **Fact (#156):** the chunk loop pins the source language after chunk 1, so every later chunk of a request has one source language (the batch API's requirement).
  **Source:** `internal/translate/service_chunk.go:132-141`
  **Verbatim excerpt:**
  > 		record(0, a.res)
  > 		if l, ok := model.ParseLanguage(string(a.res.From)); ok {
  > 			if pinFallback != "" && l.SameAs(pinFallback) {
  > 				from = pinFallback // the pin was right: keep its dialect (es-MX), not the bare match (es)
  > 			} else {
  > 				from = l
  > 			}
  > 		} else if pinFallback != "" {
  > 			from = pinFallback // no usable detection for a checked pin: the pin, not auto again
  > 		}

- **Fact (#156):** at most two chunks of one request run at once.
  **Source:** `internal/translate/service_chunk.go:22`
  **Verbatim excerpt:**
  > const maxChunksInFlight = 2
