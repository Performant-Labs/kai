# Handoff-D: Phase 2 - Design (Run J: History double-click #240, status dots #241)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Mode:** (a) generated low-fi
**Wireframe:** docs/handoffs/0244-run-j-ui-fixes/wireframe.html

## Screens & states covered
This change adds no screen, control or string. The wireframe records the target behaviour of existing surfaces.

- **History row, Delete double-click (A1).** Before / between presses / after, with rows `long, E, D, C, B, A`. P1 deletes C; P2 (`detail: 2`) lands on B's Delete and is ignored. Required result `long, E, D, B, A`. No confirmation dialog is added.
- **History row, Show more double-click (A2).** P1 expands the row; P2 lands on the row text; the row does not use itself because the double-click began on a button. The row stays expanded and no `Use` event is emitted.
- **Rule table (A3).** Single click, keyboard (`detail: 0`), second press (`detail >= 2`) on any button, a double-click that began on Use, Copy, Delete or Show more, and a double-click on text or time. Unchanged: the text/time double-click uses the row, a single click only selects, and Copy's double-click never uses the row.
- **Translate window dots (B1, B2).** With two engines and the request open, a failed engine reads `Google · <failure headline>` (or `Google · Failed` when no payload came), and a still-running engine reads `DeepL · Translating…`. The state table keeps the existing order (cancelled, done, pending, failed, idle) and adds one rule: an entry with `error` and no `result` is failed even while the request is open.
- **Empty / one / many / error for History (C).** Unchanged. The double-click rules apply the same way to every row.

## Existing components/patterns reused
- `HistoryList.svelte` row layout, `u-btn--ghost` row buttons, the "Show more" link, and the shared i18n keys (`history.use`, `history.copy`, `common.delete`, `history.showMore`, `history.showLess`).
- The `TranslateWindow.svelte` dot strip and `dotLabel`, with `translate.enginePending`, `engineDone`, `engineFailed` and `engineCancelled`.
- `failureMessage` for the failure headline in the dot tooltip.
- No survey.md exists for this run. I read the components and `resultPane.ts` directly.

## Open questions for approval
None. Two decisions are recorded in the wireframe, so the approver can see them:
1. Delete gets **no** confirmation dialog. The brief asks for exactly one delete, not a confirm.
2. In the #241 sweep, `paneState` already decides per engine from entry presence, so only the dot changes. The screenshot window's "Translating" spinner is request-wide by design: it shows before any engine has reported. It is not the same defect.

Verification limit: the wireframe is plain HTML/CSS, with Unicode glyphs (`▲`, `→`, `·`, `…`) and no hand-authored SVG. I did **not** render or screenshot it, because the operator's standing instruction is to work headlessly and show nothing on the desktop. It was checked by reading only, so treat the layout as unverified visually. The content is structural, so this does not affect sign-off.

## Approval
[To be filled by O: "Approved by operator <ISO timestamp>"]
