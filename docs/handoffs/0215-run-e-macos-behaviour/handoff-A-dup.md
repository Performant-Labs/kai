# Handoff-A-dup: Phase 7 - Run E: native macOS behaviour (#176)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0215-run-e-macos-behaviour
**Diff base:** 8e1027fedd1f8736af03f6ad843ae983cefcff66   **Diff head:** 4a4b614c257470a5b5437b222c40ffcd71f27dfa (round 2, re-checked after the S REWORK)
**Reuse map:** none (the brief's "Scope and decisions" section names the reuse targets; handoff-A.md round 2 refines them)
**Verdict:** PASS

## Summary
F extended the analogous objects the brief named and built no parallel path. The seams are four nil-means-real func fields on `ExecKeyController`, next to the existing `accessibility` field. The change-count reader is `doublecopy.Pasteboard.ChangeCount`, reached through `doublecopy.NewPlatformSource(nil)`. The failure path is `CopySelection (string, error)` returning a sentinel in the `ErrAccessibilityMissing` shape, which reaches the existing `triggerCopyKey` -> `EventCopyKeyFailed` -> `translate.copyKeyFailed` toast. There is no new package, controller, event, Swift export or pasteboard reader. `main.go`, `internal/doublecopy`, `TranslateWindow.svelte`, `scripts/test-unit.sh` and `.github/workflows` are untouched, which matches the out-of-bounds list and "no #155 edits".

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | warn | `internal/execkey/controller.go:121-148` | `pollCopiedText` is a second loop beside `pollClipboardText` (:108). The two share the same timeout and interval constants, and `pollCopiedText` delegates to `pollClipboardText` when the base is unknown (`<= 0`), so `pollClipboardText` is not dead. This is what A's round-2 warn 3 recommended ("one poll loop, or a single successor"), and the two loops differ in one condition. Not a parallel path to a different object, but it is one more poller in the package. | Follow-up only: fold `pollClipboardText` into `pollCopiedText` (a nil count meaning "text check only") when its pinned tests are next touched. |
| 2 | warn | `internal/execkey/controller.go:201-207` | The default `pasteboardChangeCount` calls `doublecopy.NewPlatformSource(nil)` on every read. This reuses the existing reader and adds no second Swift export, but `NewPlatformSource` is a constructor, and the poll loop calls it each tick. Cheap today (`darwinPasteboard` carries no state in the darwin file), but it is not a cached reader. | Optional: build the pasteboard once, on the first read or in `NewExecKeyController`, if `NewPlatformSource` ever gains setup cost. |
| 3 | warn | `internal/execkey/copy_darwin.go:96-107` | `defaultPostKey` moves the real `MarkOwnCopy` + `KeyTap` into one function behind the `postKey` seam. `TestEveryOwnKeyTapIsMarkedFirst` is retargeted (`own_copy_darwin_test.go`) rather than deleted, as A's warn 2 asked. Noted so S can confirm every post still goes through `defaultPostKey`. | None. |

Reuse checks:
- **Seams:** `readClipboard`, `writeClipboard`, `postKey`, `changeCount` are fields on the existing `ExecKeyController`, with nil defaulting to `selection.Service.ReadClipboardText`/`WriteToClipboard`, `defaultPostKey` and `doublecopy`'s pasteboard. No interface, package or second controller.
- **Change-count check:** `doublecopy.Pasteboard.ChangeCount` is reused. The base is read once per round, right before the post. An unknown base keeps today's text-only behaviour, as A's round-2 warn 3 asked.
- **Failure path:** `ErrStaleClipboard` returns by value through `copyWithHotkey`/`copyDefaultKey` -> `copySelection` (darwin and `copy_other.go` stub, changed together) -> `copyAndRestore` -> `guardedCopy`. Step 4 (clear and restore) still runs on the stale path. `internal/hotkey/manager.go` is unchanged, and a new test pins that the error falls into the existing `EventCopyKeyFailed` call.
- **Logging and i18n:** one new key, `log.copykey_stale_clipboard`, in both split `logs.json` files and both merged files. It logs the length only.
- **Drift beyond the map:** none. The dependency direction `execkey` -> `doublecopy` already existed (`copy_darwin.go` imported it before), and `controller.go` now imports it too, with no cycle.

No duplication; extension is clean.

## Round 2 re-check (after the S REWORK, test-only rework)
Since the round-1 head (`4b1b87e`) the only change under `internal` is `internal/execkey/capture_sequence_darwin_test.go` (62 insertions, 56 deletions). T flattened T2 to its one scenario and added `TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection`, which pins the `current != stale` guard. It reuses the existing `fakePasteboard`, `newSequenceController` and the `onPost` hook, and adds no helper, fixture file or second fake. No production file changed, so every round-1 reuse check still stands, and no new object, package, event or seam was introduced. Verdict stays PASS.

## Notes for F
None (PASS).
