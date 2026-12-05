# Handoff-S: Phase 8 - Run E: native macOS behaviour (#176 only; #155 out of this run)

**Date:** 2026-12-04 (round 2, re-written after the test-only REWORK of round 1)
**Branch:** issue-0215-run-e-macos-behaviour
**Issue:** #215 (story #176; #155 is not in this run)
**Diff audited:** merge base `8e1027f` to head `c90b71c`. Since my round-1 audit (head `59f48b0`) the only non-handoff change is `internal/execkey/capture_sequence_darwin_test.go` (62 insertions, 56 deletions).
**Handoff-T reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-T-green.md (re-written for the rework) and handoff-T-red.md
**Handoff-A reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-A.md (round 2, PASS) and handoff-A-dup.md (PASS, with its round-2 re-check)
**Handoff-F reviewed:** docs/handoffs/0215-run-e-macos-behaviour/handoff-F.md
**Operator-facing report:** N/A. This run has no visual surface (Go change in `internal/execkey`, i18n log data and tests), so no HTML report is produced.

## Round history
- **Round 1 (head `59f48b0`): REWORK, test-only.** Production code was spec-compliant. Two test-quality findings, both in `capture_sequence_darwin_test.go`: (1) the `current != stale` branch in `pollCopiedText` had no test, mutation-verified; (2) T2's second subtest ("a clipboard manager restores the old text after each write") took the same branch as the first and could not fail alone.
- **Round 2 (this audit): PASS.** T repaired both findings. No production file changed in the rework round.

## A precondition
Confirmed. A returned PASS on the amended plan (round 2: 0 blocks, 6 warns) and PASS on the anti-duplication gate (3 warns, none blocking; its round-2 re-check covers the test-only rework).

## T precondition
Confirmed. T-green reports "Blocking issues: None" and `bash scripts/test-unit.sh` exit 0 after the rework. T notes one earlier run in the round that exited 1 on `scripts/install-release.test.sh` ("the image is unmounted again"). That check compares the machine-global `hdiutil info` before and after, a CoreSimulator image came and went, and the immediate re-run exited 0 with every check ok. This change touches no script, so I accept it as an environment race.

## Visual-diff-tool precondition
N/A. There is no browser or visual surface in this run, so the Browser-tool and Visual-diff-tool preconditions do not apply.

## Visual diff results
N/A (no visual surface).

## Preview / spec sanity check
The spec is the amended brief ("Scope and decisions") plus the #176 criteria. No defect in the source of truth. Its #155 residue (the header "Area" line and the Stories checkbox) was already called out by A warn 6, and the Scope section governs. Not an ADVISORY-HOLD.

## Spec compliance

| # | Requirement (brief / #176) | Checked | Compliant |
|---|---|---|---|
| 1 | #155 is out of the run: no `main.go` window edit, no #155 tests or code | The diff touches only `internal/execkey` (5 files), `internal/hotkey/manager_test.go`, 4 i18n JSON files and the run's handoffs. `main.go` is not in `git diff --name-only`. | YES |
| 2 | Test seam: nil-means-real func fields on `ExecKeyController` for clipboard read, clipboard write and the copy-key post, in the `accessibility` style. No parallel copy function, interface package or second controller | `readClipboard`, `writeClipboard`, `postKey`, plus `changeCount` (A warn 1), with accessors `clipboardText`, `setClipboard`, `postCopyKey`, `pasteboardChangeCount` (`controller.go:162-207`, `copy_darwin.go:75-100`) | YES |
| 3 | `MarkOwnCopy` directly before `KeyTap` | `defaultPostKey` converts the mods, then `doublecopy.MarkOwnCopy()`, then `InvokeSyncWithError(robotgo.KeyTap)`. It is the package's only tap, and `TestEveryOwnKeyTapIsMarkedFirst` is retargeted, not deleted or loosened. | YES |
| 4 | RED tests drive the backup / clear / copy / restore sequence through the seams | T1 asserts the exact op order `write ""`, `post c [cmd]`, `write ""`, `write <backup>`. T2 asserts the custom-key, fallback, restore order. The real `CopySelection`, `copyAndRestore`, `copyWithHotkey`, `copyDefaultKey` and poll run, with fakes only at the 4 edges. | YES |
| 5 | "Did the copy arrive" check uses `doublecopy.Pasteboard.ChangeCount`. The base is read after the step-2 clear and right before the mark and tap. No second Swift export or pasteboard reader | The default is `doublecopy.NewPlatformSource(nil)`'s pasteboard. `postAndPoll` reads `before`, then `base`, then calls `postCopyKey` (mark, then tap). No new export or reader. | YES |
| 6 | One poll loop on execkey's timing. Unknown base (`<= 0`) behaves as today | `pollCopiedText` uses `pollClipboardInterval` and `pollClipboardTimeout` and delegates to `pollClipboardText` when `base <= 0`. T5 pins that an unknown count does not fail closed. | YES |
| 7 | Failure path reuses `CopySelection (string, error)` -> `triggerCopyKey` -> `EventCopyKeyFailed` -> `translate.copyKeyFailed`. Sentinel in the `ErrAccessibilityMissing` shape. No new event | `ErrStaleClipboard` returns by value through `copyWithHotkey`/`copyDefaultKey`, `copySelection` (darwin and the `!darwin` stub), `copyAndRestore` and `guardedCopy`. `internal/hotkey/manager.go` is unchanged, and T8 pins one `EventCopyKeyFailed` with no payload. Step 4 and the default-key fallback still run after a stale round (T1 and T2 assert the op order). | YES |
| 8 | One new log line for the stale case, with an i18n key in both `logs.json` files and `scripts/merge-go-i18n.sh`. Length only, never the text | `log.copykey_stale_clipboard` is in both split files and both merged files (verified with grep). `staleCopy` logs `log.field_length` only, at Warn. T2 asserts the text appears in no log message or attribute. The i18n merged-vs-split and parity tests pass. | YES |
| 9 | Scope of the guarantee is the copy-key branch only. The auto-clipboard branch is unchanged | `ReadClipboard()` and the `TriggerInput` auto-clipboard branch are untouched. | YES |
| 10 | Out of bounds: `TranslateWindow.svelte`, translate-window i18n, `scripts/test-unit.sh`, `.github/workflows/*` | `git diff --name-only 8e1027f..HEAD` shows none of them. | YES |
| 11 | #176 Wanted 1: never translate text that was not the current selection. If the copy did not arrive, show that it failed | Stale gives `("", ErrStaleClipboard)` and then the existing failure toast. Text that is not the selection is never returned by the poll. Three distinct ways to be "not the selection" each have a test: count never moves (T2), count moves but the old text is back (T2b), text changes with no count move (T3). | YES |
| 12 | #176 Wanted 2: a test with a fake clipboard that never changes after the simulated copy | T2 ("writes do not land"). | YES |
| 13 | #176 Wanted 3: checked in WhatsApp on a real Mac | The owner's hand check. It is not automatable, and the PR says `Refs #176`. | N/A, open by design |

Honesty of the claim (A warn 5, repeated by F and T): on a real NSPasteboard the count gate gives the same answer as today's text check in the cases the issue describes. This change hardens the copy key and names the outcome. It is not a proven WhatsApp fix. The PR must describe it that way.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | `CopySelection() (string, error)` keeps its signature. `ErrStaleClipboard` is a new exported var, distinct from `ErrAccessibilityMissing`. Package-internal signature changes are consistent across `controller.go`, `copy_darwin.go` and `copy_other.go` (T cross-vetted the Windows stub). |
| Error handling | PASS | Stale, empty, unknown-count, key-post failure and permission-missing paths are all distinct. The clipboard is restored on every path (step 4 has no early return). |
| UI/UX match to spec | N/A | No UI surface. The user-visible effect is the existing failure toast. |
| Accessibility | N/A | No UI surface. |
| Architecture gate | PASS | A round 2 PASS, A-dup PASS. No conflict between my findings and A's verdicts. A-dup warns 1 and 2 (a second poller beside `pollClipboardText`, and `NewPlatformSource(nil)` per tick) are follow-ups and I do not overrule them. |
| Code organization | PASS | Small functions with clear responsibilities (`postAndPoll`, `staleCopy`, `defaultPostKey`). Comments state the contract. No TODO, FIXME, debug print or commented-out code in the added lines (grep). `gofmt -l` is clean. |
| Security / privacy | PASS | The stale log carries `len(leftover)` only (#11), asserted by T2. No secret handling is touched. |
| Performance | PASS | A stale round costs the same 1200 ms window as an empty one. The per-tick `NewPlatformSource(nil)` is a zero-state constructor plus one bridge read every 40 ms (A-dup warn 2). |
| Visual regression | N/A | No visual surface. |
| Naming consistency | PASS | `readClipboard`, `writeClipboard`, `postKey`, `changeCount`, `ErrStaleClipboard` and `log.copykey_stale_clipboard` match the contract A and T fixed, and the neighbouring `log.copykey_*` keys. |
| Test quality (`testing/test-quality.md` §7) | PASS | Both round-1 findings are resolved. See below. |

### Test-quality audit (§7 rubric over the diff), round 2

Re-verification of the two round-1 findings:

- **Finding 1 (untested `current != stale` branch): resolved.** New `TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection` (`capture_sequence_darwin_test.go:239-252`). The step-2 clear does not land (`onWrite` is a no-op), so `before`/`stale` is the old text. `onPost` writes the same old text back and bumps the count (21 to 22). `moved` is true, the text is unchanged, so only the `current != stale` condition rejects it. I reproduced the mutation myself with a `go -overlay` copy of `controller.go` in my scratchpad (outside the worktree), removing only `&& current != stale` at `controller.go:142`:
  - Real code: all 7 `TestCopySelection_*` tests PASS (T2b 1.24s).
  - Mutated: `TestCopySelection_CountMovesButTheOldTextIsBack_...` FAILS with `CopySelection returned "old clipboard text, put back after the key 4tRw8Lz": the old text coming back after the key was taken as the selection`, and it is the only test that fails. T2, T3, T1, T4, T5 all stay green, so T2b alone pins the guard and is not a duplicate signal.
- **Finding 2 (duplicate second subtest of T2): resolved.** The "a clipboard manager restores the old text after each write" subtest is deleted. T2 is now the one "writes do not land" scenario (the issue's Wanted test), and its comment no longer claims the clipboard-manager case. T2b's comment attributes the old-text-returns case to a clipboard manager or an app re-asserting its contents, which is what T2b actually exercises. Net test count is unchanged (T2 with 2 subtests became T2 plus T2b), as I asked.

Whole-suite rubric:
- **Per test:** T1 (happy sequence and restore), T2 (never-changes: outcome named, order, log length-only), T2b (the text guard), T3 (the count, not the text, decides), T4 (empty branch), T5 (unknown count branch), T6 (sentinel passes through `guardedCopy` and is not the permission error), T8 (a non-accessibility error from `CopySelection` ends in exactly one `EventCopyKeyFailed`), T9 (retargeted source pin, cannot pass vacuously). Each names one behavior and one branch, and each fails in isolation for its own reason. T2 has several assertions (outcome, op order, log level and length, no text in logs) but they are facets of one scenario, and the log assertions carry the #11 privacy requirement.
- **Per suite:** one new file of about 300 lines for one behavior change; 5 new `execkey` sequence tests plus the T2b branch test, 1 in `controller_test.go` and 1 in `hotkey`. Proportionate for a feature-sized change.
- **Smells:** none. No assertion-free or tautological test, no unreachable outcome, no duplicate signal remaining, no snapshot or coverage padding. The mocks sit at 4 edges only and the real sequence runs, so they are not mock-shaped.
- **Known limit (not a finding):** T1-T5 are `_darwin_test.go`, so ubuntu CI does not run them. That is inherent (the real `copySelection` body is darwin-only) and T flagged it. They ran and passed here on macOS.
- **Residual (advisory):** nothing pins that `base` is read after the step-2 clear rather than before. The `before`/`stale` text guard already rejects the same cases, so this is redundant protection and not a gap I would ask for a test on. It is noted, not blocking.

## Scope check
F delivered the #176 scope as amended, and nothing for #155. There is no over-delivery: no new event, package, interface, Swift export or `main.go` wiring. There is no under-delivery of the automatable criteria (Wanted 1 and 2). Wanted 3 (the WhatsApp check) is the owner's hand check by design. The rework round touched one test file only.

## Verdict

PASS. All acceptance criteria that can be automated are met, the implementation matches the amended brief, the round-1 test-quality findings are fixed with a mutation-verified tripwire for the previously untested branch, and nothing blocks the commit. Ready for O to commit.

## Advisory notes
- **PR body (O):** `Refs #176` (closed after the hand check in WhatsApp on a real Mac), `Closes #215`, `Refs #198`. Say that #155 was taken out of this run and why (the `ActivationPolicyAccessory` premise is stale since #165, and Settings' fixed size is already done), and describe the change as hardening the copy key, not as the WhatsApp fix.
- **Hand check (owner):** look in kai.log for `[CopyKey] Copy key sent but the copy did not arrive...` and for the `source` field of `[Hotkey] Copy key read clipboard content`. A WhatsApp symptom with neither line points at a write after the key post (a late write, a clipboard manager, or the app itself) that the count gate cannot tell from a copy (A warn 5). A follow-up could record elapsed ms and the count delta. Neither is content, so #11 is respected. This needs O's decision and is not a gate item.
- **A-dup warns 1 and 2** (fold `pollClipboardText` into `pollCopiedText` when its pinned tests are next touched, and build the pasteboard once) remain follow-ups, not blockers.
- **Lint did not run** here or in T (the local `golangci-lint` is older than the Go toolchain). CI will run it.
- **Audit hygiene:** the mutation overlay and its copy lived in my scratchpad only. `git status` in the worktree showed no changes from this audit.
