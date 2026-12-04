# Decision journal: Run E, native macOS behaviour (#215: #155, #176)

## A (Phase 3, up-front plan review, 2026-12-04, 4:33 PM MST): BLOCK
- **Decided:** BLOCK, with 1 block and 4 warns. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-A.md.
  - The block is #155 [completeness]. The brief gives #155 no code change, object, layer or acceptance criterion. Its only instruction is the owner's hand reproduction, which the headless pipeline cannot do.
  - The issue's premise (`ActivationPolicyAccessory`, `main.go:329`) is stale: `main.go:373` has been `ActivationPolicyRegular` since #165.
  - Of the two items in the owner's comment, Settings' fixed size is already done (`main.go:528`), and the item about the translate window opening behind other windows after a relaunch is not in the brief.
  - The amendment options are: owner evidence plus one named mechanism; diagnostics only (Refs #155); or #155 dropped from run E.
- **#176 target is right:** the copy-key capture in `internal/execkey` and its outcome mapping in `internal/hotkey`. The four warns settle the following.
  - **Test seam:** nil-means-real func fields on `ExecKeyController`, following the existing `accessibility` field. The Wanted test already exists and passes at the `pollClipboardText` level (`controller_test.go:108`), so the reproduction has to drive `CopySelection`/`copyAndRestore`.
  - **Freshness check:** reuse `doublecopy.Pasteboard.ChangeCount` and the `waitForCopy` shape. Add no second NSPasteboard reader.
  - **Failure path:** reuse `EventCopyKeyFailed` and the existing toast, with an optional sentinel error in the `ErrAccessibilityMissing` shape. No `TranslateWindow.svelte` or translate-window i18n edits (run A's area) and no activity log (#128, run B's area).
  - **Scope:** the guarantee covers the copy-key branch, not the auto-clipboard branch, which reads the clipboard by contract.
- **Assumed:** there is no survey.md or Reuse map, because the brief is the issue copied word for word (`211023c`), so the issues stand in for the survey, as in run 0126. Wave-1 file ownership is taken from the epic #198 area table.
- **Hedged:** this was a read-only review. Nothing was built, run or reproduced. I did not determine the root cause of #176 (which branch ran, or what rewrote the clipboard). The `source` field of kai.log's `[Hotkey] Copy key read clipboard content` line answers which branch ran. I did not read the owner's settings or logs.
- **Evidence:** read brief.md, issues #215, #155 (with the owner's comment), #176 and #198, `main.go` (`:340-420`, `:490-790`), `internal/execkey/*`, `internal/hotkey/manager.go`, `internal/selection/{service,clipboard}.go`, `internal/doublecopy/{source,platform_darwin,service}.go`, `internal/service/window_wrapper.go` and `window_{restoration,background,appearance}*.go`, `internal/service/startup_settings_hidden_test.go`, `logs.json` and the journal entries for #165. I also checked Wails v3.0.0-beta.24's `MacWindow` struct, which has no `hidesOnDeactivate`.
