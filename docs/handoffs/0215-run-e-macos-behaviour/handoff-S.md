# Handoff-S: Phase 8 - Run E: native macOS behaviour (#176 only; #155 out of this run)

**Date:** 2026-12-04
**Branch:** issue-0215-run-e-macos-behaviour
**Issue:** #215 (story #176; #155 is not in this run)
**Diff audited:** merge base `8e1027f` to head `59f48b0`
**Handoff-T reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-A.md (round 2, PASS) and handoff-A-dup.md (PASS)
**Handoff-F reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-F.md
**Operator-facing report:** N/A. This run has no visual surface (Go change in `internal/execkey`, i18n log data and tests), so no HTML report is produced.

## A precondition
Confirmed. A returned PASS on the amended plan (round 2: 0 blocks, 6 warns) and PASS on the anti-duplication gate (3 warns, none blocking).

## T precondition
Confirmed. T-green reports zero blocking issues and `bash scripts/test-unit.sh` exit 0.

## Visual-diff-tool precondition
N/A. There is no browser or visual surface in this run, so the Browser-tool and Visual-diff-tool preconditions do not apply.

## Visual diff results
N/A (no visual surface).

## Preview / spec sanity check
The spec is the amended brief ("Scope and decisions") plus the #176 criteria. I found no defect in the source of truth. Its #155 residue (the header "Area" line and the Stories checkbox) was already called out by A warn 6, and the Scope section governs. Not an ADVISORY-HOLD.

## Spec compliance

| # | Requirement (brief / #176) | Checked | Compliant |
|---|---|---|---|
| 1 | #155 is out of the run: no `main.go` window edit, no #155 tests or code | The diff touches only `internal/execkey` (5 files), `internal/hotkey/manager_test.go`, 4 i18n JSON files and the run's handoffs. `main.go` is untouched. | YES |
| 2 | Test seam: nil-means-real func fields on `ExecKeyController` for clipboard read, clipboard write and the copy-key post, in the `accessibility` style. No parallel copy function, interface package or second controller | `readClipboard`, `writeClipboard`, `postKey`, plus `changeCount` (the fourth field A warn 1 asked for), with accessors `clipboardText`, `setClipboard`, `postCopyKey`, `pasteboardChangeCount` (`controller.go:162-207`, `copy_darwin.go:75-100`) | YES |
| 3 | `MarkOwnCopy` directly before `KeyTap` | `defaultPostKey` converts the mods first, then `doublecopy.MarkOwnCopy()`, then `InvokeSyncWithError(robotgo.KeyTap)`. It is the package's only tap, and `TestEveryOwnKeyTapIsMarkedFirst` is retargeted to every non-test file with at least one tap (not deleted, not loosened). | YES |
| 4 | RED tests drive the backup / clear / copy / restore sequence through the seams | T1 asserts the exact op order `write ""`, `post c [cmd]`, `write ""`, `write <backup>`. T2 and T3 run the real `CopySelection`, `copyAndRestore`, `copyWithHotkey`, `copyDefaultKey` and poll with fakes only at the 4 edges. | YES |
| 5 | "Did the copy arrive" check uses `doublecopy.Pasteboard.ChangeCount`. The base is read after the step-2 clear and right before the mark and tap. No second Swift export or pasteboard reader | The default is `doublecopy.NewPlatformSource(nil)`'s pasteboard. `postAndPoll` reads `before`, then `base`, then posts. No new export or reader. | YES |
| 6 | One poll loop on execkey's timing. Unknown base (`<= 0`) behaves as today | `pollCopiedText` uses `pollClipboardInterval` and `pollClipboardTimeout` and delegates to `pollClipboardText` when `base <= 0`. T5 pins that an unknown count does not fail closed. | YES |
| 7 | Failure path reuses `CopySelection (string, error)` -> `triggerCopyKey` -> `EventCopyKeyFailed` -> `translate.copyKeyFailed`. The sentinel is in the `ErrAccessibilityMissing` shape. No new event | `ErrStaleClipboard` travels by return value through `copyWithHotkey`/`copyDefaultKey`, `copySelection` (darwin and the `!darwin` stub), `copyAndRestore` and `guardedCopy`. `internal/hotkey/manager.go` is unchanged, and T8 pins one `EventCopyKeyFailed` with no payload. Step 4 and the default-key fallback still run after a stale round (T1 and T2 assert the op order). | YES |
| 8 | One new log line for the stale case, with an i18n key in both `logs.json` files and `scripts/merge-go-i18n.sh`. Length only, never the text | `log.copykey_stale_clipboard` is in both split files and both merged files. `staleCopy` logs `log.field_length` only, at Warn. T2 asserts the text appears in no log message or attribute (#11). The i18n merged-vs-split and parity tests pass. | YES |
| 9 | Scope of the guarantee is the copy-key branch only. The auto-clipboard branch is unchanged | `ReadClipboard()` and the `TriggerInput` auto-clipboard branch are untouched. | YES |
| 10 | Out of bounds: `TranslateWindow.svelte`, translate-window i18n, `scripts/test-unit.sh`, `.github/workflows/*` | None of these is in the diff. | YES |
| 11 | #176 Wanted 1: never translate text that was not the current selection. If the copy did not arrive, show that it failed | Stale gives `("", ErrStaleClipboard)` and then the existing failure toast. Not-selection text is never returned by the count-gated poll (T2, T3, T8). | YES |
| 12 | #176 Wanted 2: a test with a fake clipboard that never changes after the simulated copy | T2, subtest "writes do not land". | YES |
| 13 | #176 Wanted 3: checked in WhatsApp on a real Mac | The owner's hand check. It is not automatable, and the PR says `Refs #176`. | N/A, open by design |

Notes on honesty of the claim (A warn 5, repeated by F and T): on a real NSPasteboard the count gate gives the same answer as today's text check in the cases the issue describes. This change hardens the copy key and names the outcome. It is not a proven WhatsApp fix. The PR must describe it that way.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | `CopySelection() (string, error)` keeps its signature. `ErrStaleClipboard` is a new exported var, distinct from `ErrAccessibilityMissing`. Package-internal signature changes are consistent across `controller.go`, `copy_darwin.go` and `copy_other.go`. |
| Error handling | PASS | Stale, empty, unknown-count, key-post failure and permission-missing paths are all distinct. The clipboard is restored on every path (step 4 has no early return). |
| UI/UX match to spec | N/A | No UI surface. The user-visible effect is the existing failure toast. |
| Accessibility | N/A | No UI surface. |
| Architecture gate | PASS | A round 2 PASS, A-dup PASS. No conflict between my findings and A's verdicts. A-dup warns 1 and 2 (a second poller beside `pollClipboardText`, and `NewPlatformSource(nil)` per tick) are follow-ups and I do not overrule them. |
| Code organization | PASS | Small functions with clear responsibilities (`postAndPoll`, `staleCopy`, `defaultPostKey`). Comments state the contract. No dead code, no TODOs. The dropped Debug attribute `mods` is explained in F's handoff. |
| Security / privacy | PASS | The stale log carries `len(leftover)` only (#11), asserted by T2. No secret handling is touched. |
| Performance | PASS | A stale round costs the same 1200 ms window as an empty one. The per-tick `NewPlatformSource(nil)` is a zero-state constructor plus one bridge read every 40 ms (A-dup warn 2). |
| Visual regression | N/A | No visual surface. |
| Naming consistency | PASS | `readClipboard`, `writeClipboard`, `postKey`, `changeCount`, `ErrStaleClipboard` and `log.copykey_stale_clipboard` match the contract A and T fixed, and the neighbouring `log.copykey_*` keys. |
| Test quality (`testing/test-quality.md` §7) | **FAIL** | Two findings, both in `internal/execkey/capture_sequence_darwin_test.go`. See below. |

### Test-quality audit (§7 rubric over the diff)

Per test:
- **T1** `TestCopySelection_CopyArrives_...`: names one behavior (the happy sequence and restore). Fails in isolation if the order or the restore breaks. It is the only test of the count-gated success branch. OK.
- **T3** `..._TextChangesWithoutTheChangeCountMoving_...`: one cause (the count, not the text, decides). T's mutation M1 (`moved := true`) fails it. OK.
- **T4** `..._CopyKeyGetsNothing_...`: the empty branch (leftover `""`), a distinct branch from stale. OK.
- **T5** `..._ChangeCountUnknown_...`: the `base <= 0` branch, a distinct branch. OK.
- **T6** `TestGuardedCopy_..._PassesTheCapturesStaleErrorThrough`: one cause (the sentinel is passed up and is not the permission error). OK. The three existing `TestGuardedCopy_*` tests only changed signature.
- **T8** `TestTriggerCopyKey_StaleCopy_...`: the one pin that a non-accessibility error from `CopySelection` still ends in exactly one `EventCopyKeyFailed`. It differs from `EmptyCapture` by a non-nil error, a boundary no existing test covered. Accepted. It passes against unchanged `manager.go`, which is expected for a guard test.
- **T9** retargeted source pin: still fails if any tap loses its mark, and it cannot pass vacuously. OK.
- **T2** `..._ClipboardNeverChanges_...`: see findings 1 and 2.

Suite proportion: one new file of about 300 lines for one behavior change, 5 new `execkey` tests plus 1 in `controller_test.go` and 1 in `hotkey`. Proportionate for a feature-sized change. The T1-T5 sequence tests are darwin-only (`_darwin_test.go`), so ubuntu CI does not run them. That is inherent (the real `copySelection` body is darwin-only) and T flagged it.

**Finding 1: an added branch with no test (mutation-verified).** F's "arrived" rule includes `current != stale` in `pollCopiedText` (`controller.go:142`), so a copy only counts when the text also differs from `before` (F handoff, "Arrived also requires `text != before`"). T left this open and the tests do not pin it. I removed that one condition in a throwaway overlay outside the worktree (`if moved && current != "" {`). The whole `internal/execkey` suite stayed green (`ok ... 8.431s`). In the case where that guard matters, the old text then comes back as the selection, which is the #176 symptom. F's rule is reasonable and fails safe, but the story's headline guarantee, "never translate text that was not the current selection", has an untested branch behind it. One test per branch added (§3, §5).

**Finding 2: T2's second subtest is a duplicate-signal sibling (§3, §6).** The subtest "a clipboard manager restores the old text after each write" (`count += 2` per write, `capture_sequence_darwin_test.go:193-195`) runs through the same branch as "writes do not land". `postAndPoll` reads `base` after the step-2 clear, so the manager's extra bumps are already inside `base`, and the count never moves past it in either subtest. The `text != before` guard from finding 1 would also reject the stale text even if `base` were read too early. I found no single mutation that fails this subtest and not the first one, and the removal of the `current != stale` guard passes both. Its name promises coverage of the clipboard-manager case, but it cannot catch the case that matters (the old text reappearing after the key post), so a reader would think that case is pinned when it is not.

**Required fix (merge, with no net change in test count): replace the second subtest of T2 with a test that pins the `text != before` guard.** The scenario is a step-2 clear that does not land, so `before` is the old text, followed by a write after the key post that puts the same old text back (the count moves, the text is unchanged). Expected result: `("", ErrStaleClipboard)`. I checked this scenario in a scratch file, using the existing `fakePasteboard` and `newSequenceController`:

    p := &fakePasteboard{
        text:    stale,                                  // the clear does not land
        count:   7,
        onWrite: func(p *fakePasteboard, s string) {},
        onPost:  func(p *fakePasteboard) { p.count++ }, // a write after the key restores the old text
    }
    e, _ := newSequenceController(t, p, "Cmd+C", false)
    text, err := e.CopySelection()
    // want: text == "" and errors.Is(err, ErrStaleClipboard)

Against F's code it passes (`PASS ... 1.23s`). With the `current != stale` condition removed it fails with `text="old clipboard text, never the selection 9fJ2mQv" err=<nil>, want empty and ErrStaleClipboard`. That is, it is the missing tripwire for the guard. The scratch probe and overlay lived in my scratchpad and were never in the worktree; the worktree has no changes from this audit.

## Scope check
F delivered the #176 scope as amended, and nothing for #155. There is no over-delivery: no new event, package, interface, Swift export or `main.go` wiring. There is no under-delivery of the automatable criteria (Wanted 1 and 2). Wanted 3 (the WhatsApp check) is the owner's hand check by design.

## Verdict

REWORK. The production code is spec-compliant and no production change is required. Test-only changes before commit:

1. **`internal/execkey/capture_sequence_darwin_test.go`, `TestCopySelection_ClipboardNeverChanges_ReportsAStaleCopyNotTheOldText`:** delete the subtest "a clipboard manager restores the old text after each write" (lines 193-195, a duplicate of the first subtest's branch). Add one test, or one subtest, in its place for "the clear does not land and the old text is written back after the key post", expecting `("", ErrStaleClipboard)` as in the scenario above. It must fail when `&& current != stale` is removed from `pollCopiedText`. Keep the test count the same. The first subtest ("writes do not land", the issue's Wanted test) and the log and length-only assertions stay as they are.
2. After the change, T re-runs `bash scripts/test-unit.sh` and confirms the new test fails under the guard-removal mutation (a throwaway copy outside the worktree) and passes under F's code. No `src/` change is required.

TEST-ONLY: no production change is required. If T would rather assert the guard in a place other than T2, that is acceptable, provided the one-test-per-branch rule holds and the redundant subtest goes.

## Advisory notes
- **PR body (O):** `Refs #176` (closed after the hand check in WhatsApp on a real Mac), `Closes #215`, `Refs #198`. Say that #155 was taken out of this run and why (the `ActivationPolicyAccessory` premise is stale since #165, and Settings' fixed size is already done), and describe the change as hardening the copy key, not as the WhatsApp fix.
- **Hand check (owner):** look in kai.log for `[CopyKey] Copy key sent but the copy did not arrive...` and for the `source` field of `[Hotkey] Copy key read clipboard content`. A WhatsApp symptom with neither line points at a write after the key post (a late write, a clipboard manager, or the app itself) that the count gate cannot tell from a copy (A warn 5). A follow-up could record elapsed ms and the count delta. Neither is content, so #11 is respected. This needs O's decision and is not a gate item.
- **A-dup warns 1 and 2** (fold `pollClipboardText` into `pollCopiedText` when its pinned tests are next touched, and build the pasteboard once) remain follow-ups, not blockers.
- **Lint did not run** here or in T (the local `golangci-lint` is older than the Go 1.27.4 toolchain). CI will run it.
