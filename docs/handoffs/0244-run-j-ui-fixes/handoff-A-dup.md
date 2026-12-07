# Handoff-A-dup: Phase 7 - Run J UI fixes: History double-click (#240), per-engine status dot (#241)  (anti-duplication gate)

**Date:** 2026-12-06
**Branch:** issue-0244-ui-fixes
**Diff base:** ca701d6   **Diff head:** 827e838
**Reuse map:** reconstructed in `docs/handoffs/0244-run-j-ui-fixes/handoff-A.md` (no survey.md for this run)
**Verdict:** PASS

## Summary
PASS. F extended the objects the reconstructed Reuse map named and built no parallel path. The diff touches five files, all existing: `HistoryList.svelte`, `historyListScreen.test.ts`, `resultPane.ts`, `resultPane.test.ts` and `CHANGELOG.md`. It adds no new module, component, Svelte action or util.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | info | `frontend/src/components/HistoryList.svelte` (`onRowMousedown`, `onRowDblclick`, `pressBeganOnButton`) | #240 extends the existing row mousedown/dblclick seam. The flag is one plain `let`, like `loadToken`, as handoff-A finding 4 asked. Both History surfaces (the window and Settings > History) mount this one component, so the fix covers both with no second copy. | none |
| 2 | info | `HistoryList.svelte` (`rowButton`, `onButton`) | The four inline button closures (Use, Copy, Delete, Show more) are replaced by one private helper, and the two `closest('button')` checks by `onButton`. This reduces duplication. `rowButton` calls `stopPropagation()` before the `detail >= 2` guard, as handoff-A finding 5 asked. | none |
| 3 | info | `frontend/src/utils/resultPane.ts:274` | #241 changes `statusDot` in place to `loading && !results[engine]`, the entry-presence test `paneState` and `allReported` already use, so no third definition of "reported" is added. The signature is unchanged and the state-table prose is updated. | none |
| 4 | info | `TranslateWindow.svelte`, `ScreenshotWindow.svelte` | Not edited. The sweep conclusion for each site (`statusDots` caller, `dotFailure`, `paneState`, the Translate button label, the Screenshot spinner) is in handoff-F. No drive-by edit of run K's files. | none |
| 5 | info | `frontend/src/components/historyListScreen.test.ts`, `frontend/src/utils/resultPane.test.ts` | New tests go into the existing #131 describe block and the existing `statusDot` blocks, as handoff-A finding 6 asked, not into a new file that rebuilds the mocks. | none |
| 6 | info | `CHANGELOG.md` `[Unreleased]` | Uses the existing `### Bug Fixes` heading and adds no new heading. The released `[0.7.0]` section is unchanged. | none |

No parallel path and no architectural drift. Extension is clean. No change to layering or dependency direction: `rowButton` and `onButton` are private to the component, and `statusDot` stays pure and DOM-free.

## Notes for F
None (PASS).
