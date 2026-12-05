# [Run F: Apple engine (#10, #156)](https://github.com/Performant-Labs/kai/issues/216)

Run F of epic #198 (wave 1). One pipeline run, one PR.

**Area:** the Apple engine's opt-in quality probe (`internal/engine/enginelimits`) and its docs. No Swift bridge, engine, translate-service or frontend code changes in this run.

**Needs from the owner:** none (the progress UI is in run A; the measured probe runs on this Mac)

## Baseline (already shipped, PR #66, merge f34cee2)

Shipped and kept as is (do not rebuild, re-signature or move):

- `kai_translate_strategy` / `kai_warm_translate_strategy`, with `kai_translate` / `kai_warm_translate` as strategy-0 wrappers (`pkg/swiftbridge/internal/swift/apple_translate.swift:312-337`, `load.go:232-234`);
- the per-(pair, strategy) session cache, and `low_latency_pack_missing`;
- `fast_system_translate` (`internal/settings/service.go:73`) and its toggle in Settings > Translation Engines, System panel (`frontend/src/components/settings/EnginesTab.svelte:684-700`);
- the fallback with its Notice (`internal/engine/apple_speed.go:175-195`);
- time left, finished parts and the long-text suggestion (`TranslateWindow.svelte`, which run A owns; this run does not edit it).

So in the #10 checklist below, every item except the quality check is shipped.

## This run's deliverables

### #10: the quality check only

Fast against standard on real text, for en>es, es>en and one CJK pair.

- Extend the opt-in quality probe `internal/engine/enginelimits/quality_probe_test.go` with a strategy knob that calls `engine.SetAppleFastTranslate(true)`.
- The probe fails any point whose result carries a Notice (that means the call fell back to standard, so the point did not measure fast mode).
- It checks the `.lowLatency` pack as a prerequisite for each pair.
- Any pure plan helpers go in `plan.go`, with tests in `plan_test.go` that run in the normal suite.
- The results go in a new section of `docs/quality-limits.md`, and the Known Issues sentence is updated in `CHANGELOG.md` `[Unreleased]`.
- The PR says `Closes #10` only if the measured run and its recorded results are in the PR; otherwise `Refs #10`. The traditional packs for the three pairs are expected on this Mac; if the CJK pack (standard or `.lowLatency`) is missing, the CJK pair waits and the PR says `Refs #10`.

### #156: a recorded decision, no dispatch code

The batch API is not adopted.

- Evidence: #10's probe (batch 24.1 s against 23.2 s sequential for four 1,500-character calls; Apple serializes requests).
- The same-source-language requirement is compatible as built (`internal/translate/service_chunk.go:110-140` pins `from` after chunk 1).
- Cancel-drain and quality under batch stay unmeasured because nothing adopts it.
- Record the decision as a section of `docs/engine-limits.md` next to "Probe runs (#119)", and as a comment on #156 (the PR body carries the comment text; O posts it). `Closes #156`.

### Left to others

- The `notInstalled` mapping stays with run C (#212). A follow-up issue only if the quality check sees it.
- The research doc's citation is left to PR #12.

## Files

**In:** `internal/engine/enginelimits/quality_probe_test.go`, and `plan.go` / `plan_test.go` if needed; `docs/quality-limits.md`; `docs/engine-limits.md`; `CHANGELOG.md` `[Unreleased]`; this run's handoff directory.

**Out:** `pkg/swiftbridge/**`; `internal/engine/*.go` outside `enginelimits`; `internal/translate/**`; `frontend/**`.

Run C (#212) also edits `enginelimits/plan.go`, `plan_test.go`, `docs/engine-limits.md` and `CHANGELOG.md`. This branch is rebased on master after run C merges, before F edits those files.

## PR keywords

`Closes #10` (only with measured results, else `Refs #10`), `Closes #156`, `Closes #216`, `Refs #198`.

## Stories

- [ ] #10 System engine speed: a setting for Apple's fast translation mode (about 12x faster, lower quality), and progress with time left
- [ ] #156 Consider Apple's translate(batch:) API for chunk dispatch instead of sequential calls

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #10: System engine speed: a setting for Apple's fast translation mode (about 12x faster, lower quality), and progress with time left

_From the story's **Checklist** section:_

- [x] Probes: parallel calls and batch call give no speedup; strategy switch gives about 12x
- [ ] Bridge: pass the strategy through `kai_translate`, keep one cached session per (pair, strategy); report a missing pack as a fixed, translated error
- [ ] Setting and its UI (Settings, Translation), default off; English and Chinese strings
- [ ] Missing-pack handling: fall back to the slow mode for that call and say how to install the pack
- [ ] Time remaining and finished parts shown while translating
- [ ] Suggest the setting for long text
- [ ] Quality check on real text in a few pairs (English to Spanish, Spanish to English, one CJK pair) before recommending it
- [ ] Tests, changelog

## #156: Consider Apple's translate(batch:) API for chunk dispatch instead of sequential calls

_From the story's **What this issue should determine** section:_

- Whether batching Apple's chunks changes latency, cancel-drain behavior (Performant-Labs/kai-private#157 found a 92s tail at the 18,200-rune ceiling for a single sequential call — batch dispatch might change this, for better or worse), or quality (Performant-Labs/kai-private#151/#152/#153 found no degradation with size for the current sequential/whole-text call shape; batching hasn't been measured at all).
- Whether `translate(batch:)`'s "same source language per batch" requirement (noted during Performant-Labs/kai-private#119's research) is compatible with Performant-Labs/kai-private#84's per-engine chunk loop as built.
- If adopted, this would replace only Apple's per-chunk dispatch inside Performant-Labs/kai-private#84's `callEngineChunked` — not the splitter, reassembly, progress, or cancel logic, which stay engine-agnostic.

Not scoped further here; needs its own measurement/design pass, likely following Performant-Labs/kai-private#119's pattern (a gated probe comparing batch vs. sequential dispatch on real Apple calls).

Refs #198

## Source material read
- none named
