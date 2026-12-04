# [Run F: Apple engine (#10, #156)](https://github.com/Performant-Labs/kai/issues/216)

Run F of epic #198 (wave 1). One pipeline run, one PR.

**Area:** Swift bridge Translation code, System engine settings

**Needs from the owner:** none (the progress UI is in run A)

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
