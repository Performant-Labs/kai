# Handoff-D: Phase 2 - Design (Run K: Stop everywhere, #232 / #129)

**Date:** 2026-12-07
**Branch:** issue-0245-stop-everywhere
**Mode:** (a) generated low-fi
**Wireframe:** docs/handoffs/0245-run-k-stop-everywhere/wireframe.html

## Screens & states covered
Two existing windows change. No new screen.

**Screenshot window (`ScreenshotWindow.svelte`)**
- **A1 Recognizing (OCR running).** Spinner and "Recognizing text…" as today, plus a ghost "✕ Cancel" under the text (`translate.cancel`, always enabled while OCR runs). Esc does the same. Esc does nothing while nothing runs. A phase table lists which Stop control each phase has.
- **A2 After Stop, with an earlier result.** The earlier result (image, text, cards) is put back and the toast "Cancelled" (`translate.cancelled`) shows. Nothing is written to History.
- **A2 After Stop, first capture (no earlier result).** The captured image stays. The right pane reads "Cancelled" / "Please retry the screenshot translation" (existing `screenshot.cancelled`, `screenshot.retryHint`), plus the toast. It is not worded or styled as an error, so "Recognition failed" is not used.
- **A3 Capture (region choice).** No Kai window exists yet, so there is no new control to draw. The native picker's Esc is the stop. The change is behind it: a request id, a cancellable context and no 30 s limit.
- **A4 Translating phase.** Existing per-engine Cancel and "Cancel all" are unchanged. New: Esc triggers Cancel all.
- Error and idle states are unchanged and have no Stop.

**Translate window (`TranslateWindow.svelte`)**
- **B1 Correcting.** The footer's request-level "✕ Cancel" now also shows while `correcting` is true (its condition widens from `awaiting` to `awaiting || correcting`). Esc does the same through `stopRequest`. Translate stays disabled with its existing "Translating" label. A muted status line "Correcting grammar and wording…" is new.
- **B2 After Stop.** Toast "Cancelled". The source is exactly as typed and the correction is dropped. No translation starts, so there is no engine request, no History row and no dot change. Translate is enabled again and the previous result pane is untouched.
- **B3 State table** for the correction control: off or unavailable, correcting from typing, correcting from a hotkey or auto arrival, finished and translating, cancelled, and failed (not a cancel: the flow goes on with the text as it came).

**Behind the screens (section C):** the removed 30 s timers, the cancel by request id, no History row, and the `cancelled` log line, so T and U read the same target.

## Existing components/patterns reused
- The ghost `✕ Cancel` button (`u-btn--ghost`, the `✕` Unicode glyph): the translate window footer Cancel and the screenshot window's per-engine Cancel. No new icon geometry.
- The bottom-centre toast in both windows and the existing `translate.cancelled` string.
- The spinner block, the cancelled and retry strings of the screenshot window, and the `isStopShortcut` predicate (`utils/stopShortcut.ts`) for Esc.
- The `requestId` pattern of issue #109 and `CancelTranslate(requestId, '')`. Whether the registry also serves capture, OCR and correction is the backend's call (the brief says to explain it if a new entry point is needed). The wireframe is the same either way.
- No survey.md exists for this run. I read the two components, the i18n files, `docs/ui-walkthrough.md` and run J's wireframe for conventions.

## Open questions for approval
These are decided in the wireframe so they can be seen. None blocks it.
1. **Previous result after a cancelled OCR.** The window keeps the prior result and restores it on Stop, because the new capture's image replaces the displayed result as soon as the run starts. With no prior result it shows the cancelled pane. The alternative is to always show the cancelled pane.
2. **Esc during the translating phase** of the screenshot window triggers Cancel all, so one key stops whatever the window is doing. The brief names Esc only for OCR.
3. **No Stop for the native region picker.** No Kai window exists then, and the picker's own Esc is the stop.
4. **New string `translate.correcting`** ("Correcting grammar and wording…") in `en-US.ts` and `zh-CN.ts`, so the Cancel has a named subject. If an approver wants no new string, drop the line. The Cancel still works.

## Verification
The HTML was rendered with headless Chromium (`chrome-headless-shell`, no window on the desktop), and I looked at the screenshot. I fixed two things after the first render: the Cancel label wrapped, and the toast covered the Translate button. The screenshot was a scratch file in a temp dir, removed afterwards. All icons are Unicode glyphs (`✕ ↶ ↷ ⌘ ⏎ 📌`). No SVG geometry was hand-authored. The `translate.correcting` Chinese text is left to F.

## Approval
[To be filled by O: "Approved by operator <ISO timestamp>"]
