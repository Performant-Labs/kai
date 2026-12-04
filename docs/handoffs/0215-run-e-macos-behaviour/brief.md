# [Run E: native macOS behaviour (#155, #176)](https://github.com/Performant-Labs/kai/issues/215)

Run E of epic #198 (wave 1). One pipeline run, one PR.

**Area:** `main.go` window options, hotkey capture

**Needs from the owner:** a hand reproduction on the installed app; both stories are linked with Refs and closed after that check.

## Scope and decisions (amended 2026-12-04 after the architecture review BLOCK)

**#155 leaves this run.** The headless pipeline cannot reproduce it, and its premise is stale: the issue cites `ActivationPolicyAccessory`, but `main.go` has used `ActivationPolicyRegular` since #165 (pinned by `TestMacActivationPolicyIsRegularForCmdTabVisibility`, and `LSUIElement` is gone from both plists). Settings' fixed size, from the owner's comment, is already done (`DisableResize: true`). #155 waits for the owner's hand reproduction on the current build and a named wanted behaviour. This run makes no change for it, and the PR does not mention it except as "not in this run". Do not edit window options in `main.go` for #155.

**#176 is this run's whole job.** Aim at the execkey capture and the hotkey outcome mapping:
- **Test seam:** add nil-means-real func fields on `ExecKeyController` for clipboard read, clipboard write and posting the copy key, following the existing accessibility field (`internal/execkey/controller.go` around :122-132). No parallel copy function, interface package or second controller. Keep `MarkOwnCopy` directly before `KeyTap`. The existing `TestPollClipboardText_GivesUpWhenValueNeverChangesFromStale` already covers a clipboard that never changes; the gap is the backup / clear / copy / restore sequence in `copyAndRestore` (controller.go around :186, copy_darwin.go around :124), so the RED tests drive that sequence through the new seams.
- **"Did the copy arrive" check:** use the pasteboard change count, reusing `doublecopy.Pasteboard.ChangeCount` (`internal/doublecopy/source.go` around :21-29) and mirroring `doublecopy.Service.waitForCopy` (`service.go` around :217-226). Read the base after the step-2 clear and right before `MarkOwnCopy`/`KeyTap`. No second Swift export or pasteboard reader.
- **Failure path:** reuse `CopySelection (string, error)` -> `triggerCopyKey`/`copyKeyOutcome` -> `EventCopyKeyFailed` -> the existing `translate.copyKeyFailed` toast. A stale copy is a sentinel error in the `ErrAccessibilityMissing` shape. No new event.
- **Logging:** one new log line for the stale case, with an i18n key in both `logs.json` files (then `scripts/merge-go-i18n.sh`). It records the length only, never the text. No capture record beyond slog (#128 belongs to Run B).
- **Scope of the guarantee:** "Alt-A never translates text that was not the current selection" applies to the copy-key branch only. The auto-clipboard branch of `TriggerInput` (`internal/hotkey/manager.go` around :152-162) reads the clipboard by documented contract and is unchanged.
- **Out of bounds:** no edits to `TranslateWindow.svelte` or translate-window i18n (Run A), `scripts/test-unit.sh` or `.github/workflows/*`.

**PR body:** `Refs #176` (closed after the hand check in WhatsApp on a real Mac), `Closes #215`, `Refs #198`. Say that #155 was taken out of this run and why.

## Stories

- [ ] #155 Settings window disappears on app focus loss (menu-bar/accessory app)
- [ ] #176 Alt-A in WhatsApp translates stale clipboard text instead of the highlighted text

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #155: Settings window disappears on app focus loss (menu-bar/accessory app)

_From the story's **Suggested next step** section:_

Reproduce while watching whether the window still exists (e.g. via Mission Control / `wmctrl`-equivalent, or logging `WindowClosing`/any available focus event) rather than assuming it was destroyed, then check `translateWindow` for the same symptom before concluding this is settings-specific.

## #176: Alt-A in WhatsApp translates stale clipboard text instead of the highlighted text

_From the story's **Wanted** section:_

- Alt-A never translates text that was not the current selection. If the copy did not arrive, show that it failed (as the empty-clipboard case does today) instead of translating old clipboard content.
- A test that reproduces the stale-clipboard case with a fake clipboard that never changes after the simulated copy.
- Checked in WhatsApp on a real Mac.

Refs #198

## Source material read

- main.go
