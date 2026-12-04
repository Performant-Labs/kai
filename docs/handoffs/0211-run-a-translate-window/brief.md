# [Run A: translate window (#129, #132, #133, #170, #168, ADR #163)](https://github.com/Performant-Labs/kai/issues/211)

Run A of epic #198 (wave 1). One pipeline run, one PR.

**Area:** `TranslateWindow.svelte`, its key handler, translate-window i18n

**Needs from the owner:** none. #163 is the ADR (progress and cancel) this run records and follows.

## Stories

- [ ] #129 The user cannot stop a running translation
- [ ] #132 Cmd+A in the source or translation field should select all of its text and highlight it
- [ ] #133 Back-translation: a button that puts the back-translation into the From field
- [ ] #170 Text areas: select all on focus, character and word counts, cancel shows a toast and keeps the previous result, undo after swap restores the languages
- [ ] #168 Pane toolbars: clear / copy / character count
- [ ] #163 ADR-0001: No fixed translation time limits; progress and cancel instead (with what we measured on Apple)

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #129: The user cannot stop a running translation

_From the story's **Wanted** section:_

- Every running translation, whatever started it, can be stopped by the user: a visible Stop control while it runs, and Esc as the keyboard way.
- Stopping takes effect right away in the window (the wait ends, no spinner left behind), and the engine call is cancelled rather than just ignored.
- A cancelled translation writes no History row (current behaviour for #109 requests; keep it).
- Screenshot capture and OCR can also be cancelled while waiting.

## #132: Cmd+A in the source or translation field should select all of its text and highlight it

_From the story's **Acceptance** section:_

- Tests for both fields: Cmd+A selects the full value and leaves the value, the Undo history and the pending auto-translate untouched.
- Checked in the installed app, with the highlight visible.

## #133: Back-translation: a button that puts the back-translation into the From field

_From the story's **Acceptance** section:_

- With a back-translation on screen, the button is present beside Copy-back; clicking it makes the From field contain exactly the back-translation text.
- The clipboard is unchanged; the languages in both dropdowns are unchanged.
- Undo restores the previous From text; Redo brings the back-translation back.
- With auto-translate on, the new source text is translated as a pasted one would be; with it off, no request starts.
- With the toggle off, or while the back-translation is working, failed, empty or stale, there is no button.
- Tests: the pure part (what text moves, when the button shows), the wiring (the click calls `setSource` with kind `program`, undo step, no clipboard write, dropdowns unchanged), and a component test that the button is absent whenever the block is.

## #170: Text areas: select all on focus, character and word counts, cancel shows a toast and keeps the previous result, undo after swap restores the languages

_From the story's **Acceptance** section:_

Each of the four behaviours pinned by a pure-helper test where there is logic (count function, focus-selection decision, previous-result snapshot/restore, swap step carrying the language pair) and by source-contract tests for the wiring.

## #168: Pane toolbars: clear / copy / character count

_From the story's **Tests (t-red first — no mocks)** section:_

- (a) character-count logic (CJK, emoji/astral, combining marks) — vitest
- (b) toolbar wiring verified in ui-walkthrough

## #163: ADR-0001: No fixed translation time limits; progress and cancel instead (with what we measured on Apple)

_From the story's **body** section:_

> Copied from Performant-Labs/kai-private#120 (opened 2026-09-26). References like `Performant-Labs/kai-private#N` point to the private repository's numbering.

**Status:** Accepted (2026-09-26, principal). Implementation: Performant-Labs/kai-private#109 Part A (merged as Performant-Labs/kai-private#115), Performant-Labs/kai-private#111 Apple bridge (merged as Performant-Labs/kai-private#142), Performant-Labs/kai-private#119 re-measurement (merged as Performant-Labs/kai-private#148/#150), Performant-Labs/kai-private#151 quality-vs-size epic (merged as Performant-Labs/kai-private#155/#156).

**Index:** Performant-Labs/kai-private#141

### Context
Translation had fixed time limits at every layer: the Apple bridge's 20 s semaphore wait, a 30 s per-engine deadline in the service, HTTP client timeouts of 15/30/60 s, an LLM per-request timeout setting, and a 15 s fallback in the window that marked still-running engines failed. They failed slow-but-working requests and gave the user no way to stop a request. A hand test (2026-09-26) showed the cost: 1,913 bytes of Spanish sent to Apple at 12:07:12; Kai's bridge gave up at exactly 20 s ("System translation returned empty") while the Swift task finished a complete 1,888-byte result at 12:07:42, which was discarded. The size probe in Performant-Labs/kai-private#83 had also recorded a "limit" for Apple (about 2,250 Latin / 650 CJK characters) that only measured that timer.

### Decision
1. **No fixed total time limit on a translation request**, in the frontend, the service, the engines' HTTP clients or the Apple bridge. The principal's rule: no time limit as long as the user knows what is being worked on and can quit the task.
2. **What replaces timers:** visible progress (which engine is working, chunk progress, elapsed time, a "Still waiting on <engine>" line after 30 s) and a **Cancel** control that really stops the work (request context cancelled, HTTP calls aborted, the Apple task cancelled through a token). A cancelled request is not a failure and never shows "Translation failed".
3. **Only connect-level limits stay** for HTTP engines (dial 10 s, TLS handshake 30 s, DNS 5 s): they bound "cannot reach the host", not a working request.
4. **A new request in the same window silently replaces a running one** (for example a hotkey fill during a translation).
5. **The LLM per-request timeout setting is removed**; a stored `timeout_sec` is ignored.

### What we measured on Apple (the Translation framework)
- Not an LLM: on-device neural machine translation (a Transformer model on the Apple Neural Engine) per language pair, no prompt, mostly sentence-level context.

**Input limit, measured (Performant-Labs/kai-private#119, two sessions, 2026-09-26/27, idle Apple M1 Max, macOS 27.0):**
- English to Chinese never failed at any size tried, up to the sessions' own 20,000-rune time cap — Apple itself is not the limit for Latin-source text at this size.
- Chinese to English passed at 18,200 runes and failed at 19,100. The failure is Kai's own **64 KiB output buffer** (`apple_darwin.go`), not the translator: the failing call needed about 67,187 output bytes against the 65,535-byte buffer. Tracked separately as Performant-Labs/kai-private#106.
- English to Spanish and Japanese to English never failed at any size tried, up to 6,400 runes (the largest size Performant-Labs/kai-private#119 gave them).
- Time is roughly linear in size, about 8–9 ms/rune for Latin-source pairs and 22–31 ms/rune for CJK/Japanese-source pairs. CJK's real ceiling: 454.4 s median at 18,200 runes.
- Kai's enforced budget (`internal/engine/input_budget.go`) is now **measured, not provisional**: `Limit: 18200` runes, the smaller of the two searches, since the output buffer binds CJK first. It will rise once Performant-Labs/kai-private#106 raises the buffer.
- No silent truncation: every paragraph marker came back in order at every passing size, in all four pairs tried.
- **Cancel frees the caller at once, not the framework**: Apple keeps working on the abandoned translation after a cancel, and the next Apple request queues behind it. This scales with size, measured (Performant-Labs/kai-private#157): at Performant-Labs/kai-private#111's original 3,200-rune test size the drain tail was 8-42 s; at Kai's real 18,200-rune CJK ceiling it was 91.9 s -- far more than the small size suggested, though still well short of the abandoned call's own ~454 s duration.
- Log byte counts (`text_len`) are UTF-8 bytes, not characters.

**Quality vs. input size, measured (Performant-Labs/kai-private#151 epic, Performant-Labs/kai-private#152/#153, two sessions, 2026-09-27, same machine):**
- **No evidence Apple's translation quality degrades as input grows**, at any size from 400 up to the 18,200-rune ceiling above, on any of four pairs (`en>zh-Hans`, `zh-Hans>en`, `en>es`, `ja>en`). Checked two ways: a structural check (dropped paragraphs, reordered content, repeated sentences/paragraphs) found **zero defects in 48 real translations**; a round-trip drift score and a second translator's (DeepL) divergence score both stayed flat to slightly improving with size on every pair.
- **DeepL, used as a reference translator, cannot take as much CJK source text as Apple can**: it rejected `zh-Hans>en` and `ja>en` at 16,400 and 18,200 runes ("Payload too large" — its own 128 KiB request-body limit, hit near the same point Apple's own output-buffer limit binds, since a CJK character costs about 9 bytes once query-escaped). This is a DeepL constraint, not an Apple one, and not evidence about Apple's own quality.
- **Not settled:** whether `en>zh-Hans` or `en>es` degrade somewhere past 18,200 runes. Neither Performant-Labs/kai-private#119 nor Performant-Labs/kai-private#152/#153 measured past Kai's own usable ceiling, on purpose — testing further would measure something the app cannot send until Performant-Labs/kai-private#106 lands.

### Consequences
- The Apple input budget in `internal/engine/input_budget.go` is measured (`SourceMeasured`, `Limit: 18200`, no follow-up), replacing the old provisional 3,200/520-character figures. Performant-Labs/kai-private#106 remains the reason it is not higher for CJK, and the row should be re-measured once Performant-Labs/kai-private#106 raises the buffer.
- The chunker (Performant-Labs/kai-private#84) must not size Apple chunks from `Max()`: a chunk of many thousands of characters is minutes of silence. Performant-Labs/kai-private#119's measured latency gives a working figure: roughly 3,500 Latin runes or 1,200 CJK/Japanese-source runes per 30 s of work (`docs/engine-limits.md`, "Probe runs (Performant-Labs/kai-private#119)"). Performant-Labs/kai-private#84 should also consider chunking via Apple's `translate(batch:)` API rather than one large call, both to sidestep the untested-at-scale single-call path and to give progressive results (open question raised during Performant-Labs/kai-private#119, not yet its own issue).
- Cancelling Apple work leaves a real, measured queue behind it (Performant-Labs/kai-private#157: 91.9 s at the 18,200-rune ceiling) -- long enough that the UI should say so, or the bridge should drain it (open question, unresolved: which of the two).
- Quality does not need to gate chunk size the way input limits do: Performant-Labs/kai-private#151/#152/#153 found no size-related quality cost within the range Kai can use, so the chunker's sizing can be driven by latency/progress alone, not a quality safety margin.
- A reference-translator comparison (DeepL, or any other engine) for chunking or fallback purposes must itself chunk CJK source text well below 16,400 runes, independent of what Apple can accept.
- Every long-running path needs progress and cancel before it can be unbounded.
- CI cannot run the macOS-only checks (no Swift toolchain, no framework on the Linux runner): they are opt-in, tagged `enginelimits`.

### Alternatives considered
- Keep timers but raise them: still fails slow machines and long documents, still gives no cancel.
- Idle (no-progress) timeout instead of a total one: Apple reports no progress inside a call, so it would be the same 20 s wait under another name.
- No timeouts of any kind, including connect: rejected: an unreachable host would spin silently until cancelled.

### Related
Performant-Labs/kai-private#83, Performant-Labs/kai-private#84, Performant-Labs/kai-private#85, Performant-Labs/kai-private#86 (epic), Performant-Labs/kai-private#106, Performant-Labs/kai-private#109, Performant-Labs/kai-private#111, Performant-Labs/kai-private#115 (PR), Performant-Labs/kai-private#119, Performant-Labs/kai-private#142 (PR), Performant-Labs/kai-private#148 (PR), Performant-Labs/kai-private#150 (PR), Performant-Labs/kai-private#151 (epic), Performant-Labs/kai-private#152, Performant-Labs/kai-private#153, Performant-Labs/kai-private#155 (PR), Performant-Labs/kai-private#156 (PR), Performant-Labs/kai-private#157.

Refs #198

## Source material read
- frontend/src/components/TranslateWindow.svelte
- internal/engine/apple_darwin.go
- internal/engine/input_budget.go
- docs/engine-limits.md
