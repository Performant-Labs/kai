# Handoff-T-red: Phase 4 - Run E: native macOS behaviour (#176 only; #155 out of this run)

**Date:** 2026-12-04
**Branch:** issue-0215-run-e-macos-behaviour
**Brief / wireframe reviewed:** docs/handoffs/0215-run-e-macos-behaviour/brief.md (amended, `5f91184`); handoff-A.md (round 2); no wireframe (no UI surface)

## A precondition
Confirmed: A returned **PASS** on the amended plan (round 2, 0 blocks, 6 warns). Warns 1-4 are the binding details these tests pin. Warn 5 sets what the RED can be on. Warn 6: the brief's "Scope and decisions" section governs, so there are no #155 tests and no `main.go` tests.

## Summary verdict
**RED is valid.** The new and changed tests sit in 4 files. `internal/execkey` and `internal/hotkey` fail to build, and every build error names a contract symbol this run adds: the 4 seams, `ErrStaleClipboard`, and the error-returning `guardedCopy` run. That is the repo's accepted RED for brand-new symbols (runs 96 and 0112). Every other Go package passes. The build failure hides the per-test reasons, so I exercised them in a throwaway copy outside the worktree, since removed (see "RED confirmation").

As A's warn 5 says, the RED is on **the sentinel, the log line and the change-count gate**, not on "stale text translated". On a real pasteboard, today's code already returns `""` when a copy does not arrive. The one assertion-level "old or foreign text returned" failure is the change-count test (T3), which models text changing with no pasteboard write. That cannot happen on a real NSPasteboard, but it is the test that makes the count, not the text, decide whether the copy arrived.

## Contract fixed by these tests (F implements exactly these names)
All of these are in `package execkey`, `internal/execkey/controller.go`, unless a line says otherwise.
- Four nil-means-real func fields on `ExecKeyController`, in the style of `accessibility`:
  - `readClipboard func() string`. Nil means `e.selection.ReadClipboardText`.
  - `writeClipboard func(string) error`. Nil means `e.selection.WriteToClipboard`.
  - `postKey func(key string, modifiers []string) error`. Nil means the real default: build `[]any` mods, then `doublecopy.MarkOwnCopy()`, then `application.InvokeSyncWithError(func() error { return robotgo.KeyTap(key, mods...) })`. The default lives in `copy_darwin.go`. **The mark lives in this default**, directly before the dispatch (A warn 2, option 2), and the retargeted pin requires that shape. The custom-key round and the fallback both post through the seam: `postKey(key, modifiers)` and `postKey("c", []string{"cmd"})`.
  - `changeCount func() int64`. Nil means the pasteboard of `doublecopy.NewPlatformSource(nil)` (A warn 1).
- `var ErrStaleClipboard = errors.New(...)`, distinct from `ErrAccessibilityMissing`.
- `guardedCopy(granted func() bool, run func() (string, error)) (string, error)` passes `run`'s error through. `copyAndRestore`, `copySelection` (both platform files), `copyWithHotkey` and `copyDefaultKey` return `(string, error)` (A warn 4).
- The i18n key `log.copykey_stale_clipboard` goes in both `internal/i18n/locales/split/{en-US,zh-CN}/logs.json`, then `scripts/merge-go-i18n.sh`. The line is logged at Info or above, with `i18n.T("log.field_length")` = the byte length of the clipboard text as an int, and never the text itself.
- Outcomes (A warn 3/4):
  - **Arrived:** the count moved past the base, and the text is returned.
  - **Stale:** the count did not move and the clipboard text is non-empty. Return `("", ErrStaleClipboard)` and log the stale line.
  - **Empty:** the count did not move and the clipboard is `""`. Return `("", nil)` as today and log `log.copykey_send_combo_empty`.
  - **Unknown base (`<= 0`):** today's text-only check.
  - The base is read after the step-2 clear and right before the key post, once per round. Use one poll loop on `pollClipboardInterval`/`pollClipboardTimeout`.

## Tests authored

| # | Test | File | Pins (criterion / A warn) | Tier, why | Pre-feature status |
|---|---|---|---|---|---|
| T1 | `TestCopySelection_CopyArrives_ReturnsTheSelectionAndRestoresTheUsersClipboard` | `internal/execkey/capture_sequence_darwin_test.go` (new) | The backup/clear/copy/restore sequence through the seams. The exact op order is `write ""`, `post c [cmd]`, `write ""`, `write <backup>`. The selection is returned and the clipboard ends as the user's own (brief "Test seam") | Unit: the real `CopySelection` with fakes only at the 4 edges. No Wails app or keyboard is needed | Guard (passes once the seams exist) |
| T2 | `TestCopySelection_ClipboardNeverChanges_ReportsAStaleCopyNotTheOldText` (2 parallel subtests: "writes do not land"; "a clipboard manager restores the old text after each write") | same | **The issue's Wanted test** ("fake clipboard that never changes after the simulated copy"). Checks `("", ErrStaleClipboard)`. The fallback still runs after a stale custom round (`post c [ctrl shift]` then `post c [cmd]`), and the restore still runs. The stale log key exists, at Info or above, with length = `len(stale)`. The text appears in no log message or attribute (#11) (Wanted 1-2; A warn 3, 4) | Unit, as above | **RED** |
| T3 | `TestCopySelection_TextChangesWithoutTheChangeCountMoving_IsNotTakenAsTheSelection` | same | The change count, not the text, decides whether the copy arrived. Text that changes with no count bump is not the selection: `("", ErrStaleClipboard)` (brief "Did the copy arrive check") | Unit | **RED** |
| T4 | `TestCopySelection_CopyKeyGetsNothing_IsAnEmptySelectionNotAStaleCopy` | same | Empty stays empty: `("", nil)`, no stale line, `copykey_send_combo_empty` is still logged, and the clipboard is restored (A warn 4, "Empty") | Unit | Guard |
| T5 | `TestCopySelection_ChangeCountUnknown_StillReturnsTheCopiedSelection` | same | When the bridge is down (count 0) the capture must not fail closed (A warn 3b, `main.go:157-161`) | Unit | Guard |
| T6 | `TestGuardedCopy_PermissionPresent_PassesTheCapturesStaleErrorThrough` | `internal/execkey/controller_test.go` | The sentinel travels up by return value through `guardedCopy` and is not `ErrAccessibilityMissing` (A warn 4) | Unit, pure func | **RED** (compile) |
| T7 | three existing `TestGuardedCopy_*` tests | same | Moved to `run func() (string, error)`. Their assertions are unchanged (A warn 4: "change signature together, along with their tests") | Unit | Compile-level until F changes the signature |
| T8 | `TestTriggerCopyKey_StaleCopy_EmitsCopyKeyFailedNotTheOldTextOrThePermissionMessage` | `internal/hotkey/manager_test.go` | A stale copy ends in exactly one `EventCopyKeyFailed` with no payload: no fill, no Accessibility event, and the window is shown and focused (brief "Failure path", no new event) | Unit, through the injected `triggerCopyKey` | Guard (today's fall-through already does this. It fails to build only because the sentinel is new) |
| T9 | `TestEveryOwnKeyTapIsMarkedFirst` (**retargeted**, not loosened) | `internal/execkey/own_copy_darwin_test.go` | Every `robotgo.KeyTap(` in **every** non-test file of the package is directly preceded by `doublecopy.MarkOwnCopy()` (within 4 lines). At least one tap must exist. This replaces the old "copy_darwin.go has ≥2 taps", which a single marked seam default would fail even with correct ordering (A warn 2) | Source pin, the only automatable tier for an order that needs a live main thread | Guard (passes today and after) |

T1-T5 are in a `_darwin_test.go` file because the real `copySelection` body is darwin-only (`copy_other.go` is a stub), as A warn 1 says. CI runs on ubuntu, so these run on macOS only, like `own_copy_darwin_test.go` today.

Deliberately not pinned, so F keeps room: the number of stale lines per press (one per round, or one in total), whether an Arrived round also requires `text != before`, the result of a stale custom round followed by an empty default round, and the outcome when the count is unknown and the clipboard holds unchanged old text (today this gives `("", nil)`, and both outcomes end in the same toast). A warn 5's optional extra log fields (elapsed ms, count delta) are not pinned: O has not amended the brief, which says "length only". Extra non-content fields would not fail T2.

Not covered by an automated test: #176's "Checked in WhatsApp on a real Mac", which is the owner's hand check. The PR says `Refs #176`.

## RED confirmation
Authoritative command (CLAUDE.md), run under the build-env and process guard: `bash scripts/test-unit.sh`

```
# cnb.cool/dtapp/kai/internal/execkey [cnb.cool/dtapp/kai/internal/execkey.test]
internal/execkey/capture_sequence_darwin_test.go:153:3: unknown field readClipboard in struct literal of type ExecKeyController
internal/execkey/capture_sequence_darwin_test.go:154:3: unknown field writeClipboard in struct literal of type ExecKeyController
internal/execkey/capture_sequence_darwin_test.go:155:3: unknown field postKey in struct literal of type ExecKeyController
internal/execkey/capture_sequence_darwin_test.go:156:3: unknown field changeCount in struct literal of type ExecKeyController
internal/execkey/capture_sequence_darwin_test.go:207:23: undefined: ErrStaleClipboard
internal/execkey/capture_sequence_darwin_test.go:262:21: undefined: ErrStaleClipboard
internal/execkey/controller_test.go:156:57: cannot use func() (string, error) {…} (value of type func() (string, error)) as func() string value in argument to guardedCopy
... (same for :170, :177, :188; "too many errors")
# cnb.cool/dtapp/kai/internal/hotkey [cnb.cool/dtapp/kai/internal/hotkey.test]
internal/hotkey/manager_test.go:152:69: undefined: execkey.ErrStaleClipboard
FAIL	cnb.cool/dtapp/kai/internal/execkey [build failed]
FAIL	cnb.cool/dtapp/kai/internal/hotkey [build failed]
ok   buildinfo, configstore, doublecopy, engine, enginelimits, events, historystore, httplogstore,
     i18n, langpref, model, network, selection, service, settings, translate, pkg/swiftbridge,
     pkg/wails-updater-providers
exit=1
```
Baseline before authoring: `go test ./internal/execkey/ ./internal/hotkey/ ./internal/i18n/` were all `ok`. The script stops at the Go stage, so `pnpm --dir frontend test` and the release-script tests did not run. This run changed none of their files.

**Per-test reasons, from a throwaway copy of the tree outside the worktree (removed afterwards).**

1. **Plumbing-only shim.** This added the 4 seams with today's defaults, the `ErrStaleClipboard` var and the `(string, error)` signatures, and changed no logic: still the text-only check, no count gate, no log key. Result:
   ```
   --- FAIL: TestCopySelection_ClipboardNeverChanges_ReportsAStaleCopyNotTheOldText/writes_do_not_land
       capture_sequence_darwin_test.go:208: err = <nil>, want ErrStaleClipboard (the copy did not arrive and old text is on the clipboard)
   --- FAIL: .../a_clipboard_manager_restores_the_old_text_after_each_write
       capture_sequence_darwin_test.go:208: err = <nil>, want ErrStaleClipboard (...)
   --- FAIL: TestCopySelection_TextChangesWithoutTheChangeCountMoving_IsNotTakenAsTheSelection
       capture_sequence_darwin_test.go:260: CopySelection returned "text the user did not select" although the change count never moved after the key
   ```
   T1, T4, T5, T6, T7, T8, T9 and all the existing execkey and hotkey tests PASS. The three failures are the feature assertions, not setup errors.
2. **Full sketch.** This added the count-gated poll, the stale sentinel and the stale log key in both split files plus the merge. Result: execkey, hotkey and i18n are all `ok`, so the contract can be met.
3. **Mutations of the sketch, each caught:**
   - Stale line at Debug: `logged at DEBUG, want Info or above`.
   - Stale line carrying the text: `log attribute "t" ... carries the clipboard text (issue #11)`.
   - Unknown count failing closed: T5 `text="" err=execkey: stale clipboard with an unknown change count`.

Timing: T2's subtests run in parallel, at about 2.5 s each (two 1200 ms rounds). T3 and T4 take about 1.2 s each, so the package gains about 5 s.

## Notes for F
- The default for `changeCount` comes from `doublecopy.NewPlatformSource(nil)` (`ChangeCount` ignores `readText`). It returns 0 when the bridge is not loaded, so the unknown-base rule matters in production, not only in T5.
- The pin requires `doublecopy.MarkOwnCopy()` to be at most 4 lines before `robotgo.KeyTap(` in the default. Convert the mods **before** the mark.
- `copy_other.go`'s stub must change to `(string, error)` too, or the ubuntu CI build breaks.
- Keep `pollClipboardText` and its 6 existing tests: they are unchanged and still pass. A successor that takes the count reader and base can call it for the unknown-base case.
- In `triggerCopyKey`, the current fall-through already maps the sentinel to `EventCopyKeyFailed` (T8). An `errors.Is` branch is optional, but it must end in the same single emit.

## Ready for F
Yes. RED is valid, and F may implement against these tests. No production code was changed. Staged by explicit path: `internal/execkey/capture_sequence_darwin_test.go`, `internal/execkey/controller_test.go`, `internal/execkey/own_copy_darwin_test.go`, `internal/hotkey/manager_test.go`.
