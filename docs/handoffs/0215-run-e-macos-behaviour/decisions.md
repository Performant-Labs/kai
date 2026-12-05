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

## A (Phase 3, up-front plan re-review, round 2, 2026-12-04, 4:56 PM MST): PASS
- **Decided:** PASS, with 0 blocks and 6 warns. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-A.md (rewritten for this round).
  - Round 1's only block (#155, no plan) is resolved: the amended brief (`5f91184`) takes #155 out of run E, with the stale premise and the already-done fixed size on record.
  - The #176 plan is aimed at the right object with the right reuse: nil-means-real func fields on `ExecKeyController`, `doublecopy.Pasteboard.ChangeCount`, the existing `EventCopyKeyFailed` path and a sentinel error in the `ErrAccessibilityMissing` shape. It adds no new package, event, Swift export or controller.
  - **Warns:** (1) add a `changeCount` seam, wrap dispatch plus `KeyTap` as one key-post seam, and set settings and log in tests; (2) retarget, do not delete, `TestEveryOwnKeyTapIsMarkedFirst`; (3) one poll loop on execkey's 1200ms timing, and an unknown count (`<= 0`) behaves as today; (4) the sentinel travels by return value, with stale and empty defined and the log line in execkey; (5) on a real pasteboard the count check gives the same answer as the text check, so the RED is on the sentinel and log and `Refs #176` until the hand check is right; (6) the #155 residue in the header and the Stories list.
- **Assumed:** the Wails v3.0.0-beta.24 clipboard in the module cache is the one Kai builds against (go.mod pin). Wave-1 file ownership is unchanged from round 1 (epic #198).
- **Hedged:** this was a read-only review, and nothing was built or run. Warn 5's conclusion (today's sequence already returns "" when the copy does not arrive) comes from reading `copyAndRestore`, `copyWithHotkey` and Wails' `clipboard_darwin.go`, not from a run. The real WhatsApp cause is still undetermined, and the owner's hand check decides it.
- **Evidence:** read brief.md (as amended), round-1 handoff-A.md, decisions.md and issue #176. Read `internal/execkey/{controller,copy_darwin,copy_other}.go` and their tests, `internal/doublecopy/{source,platform_darwin,platform_other,service}.go`, `internal/hotkey/manager.go` (:130-176, :225-313, :400-430) and `internal/selection/{service,clipboard}.go`. Read Wails `pkg/application/{mainthread,clipboard,clipboard_manager,clipboard_darwin}.go`, `main.go` (:150-175, :296-310), `pkg/swiftbridge/load.go` and the i18n split, merge and guard tests.

## T (Phase 4, RED, 2026-12-04, 5:10 PM MST): RED valid
- **Decided:** RED is valid. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-T-red.md.
  - New file: `internal/execkey/capture_sequence_darwin_test.go`, with T1-T5. They drive the real `CopySelection` sequence through 4 seam fakes, and T2 is the issue's Wanted test.
  - Changed files: `controller_test.go` (the `guardedCopy` tests move to an error-returning `run`, plus one new pass-through test), `own_copy_darwin_test.go` (retargeted) and `internal/hotkey/manager_test.go` (the stale outcome maps to one `EventCopyKeyFailed`).
  - Contract names fixed for F: `readClipboard`, `writeClipboard`, `postKey(key string, modifiers []string) error`, `changeCount() int64`, `ErrStaleClipboard` and `log.copykey_stale_clipboard`.
  - The mark-first pin shape chosen (A warn 2): `MarkOwnCopy` lives in `postKey`'s real default, directly before the dispatch. The pin now scans every non-test file in the package and needs at least 1 tap, not at least 2.
- **Assumed:**
  - The Go compile-level RED for brand-new symbols is accepted, as in runs 96 and 0112.
  - The stale log line must be at Info or above, so that it reaches kai.log for the owner's hand check. The empty sibling is at Warn.
  - O kept the brief's "length only", so A warn 5's optional extra fields are not pinned. They are not forbidden either.
- **Hedged:**
  - The per-test reasons were shown in a throwaway shim copy outside the worktree, since removed, not in the tree itself.
  - The new sequence tests are darwin-only, so ubuntu CI does not run them.
  - T2's RED is on the sentinel and log, not on "old text translated", because on a real pasteboard today's code already returns "" (A warn 5). T3 is the only assertion-level "wrong text returned" failure, and it models text changing with no pasteboard write.
  - The WhatsApp check is still the owner's.
- **Evidence:**
  - Baseline: `go test` of execkey, hotkey and i18n were all ok.
  - `bash scripts/test-unit.sh`: execkey and hotkey fail to build on the contract symbols only, and every other Go package is ok.
  - Plumbing shim: T2 (both subtests) fails with `err = <nil>, want ErrStaleClipboard`, and T3 fails with `returned "text the user did not select"`. Everything else passes.
  - Full sketch: green.
  - Mutations caught: the stale log at Debug, the stale log carrying the text, and an unknown count failing closed.

## F (Phase 6, implementation, 2026-12-04, 5:26 PM MST): GREEN
- **Decided:** T's RED is GREEN with production changes only. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-F.md, and the evidence is in evidence.md.
  - The 4 seams on `ExecKeyController` (`readClipboard`, `writeClipboard`, `postKey`, `changeCount`) are nil-means-real. `defaultPostKey` is the package's only `MarkOwnCopy` + `KeyTap`.
  - `ErrStaleClipboard` travels by return value through `copyWithHotkey`/`copyDefaultKey` → `copySelection` → `copyAndRestore` → `guardedCopy`.
  - One count-gated poll, `pollCopiedText`: arrived means the count moved and the text is non-empty and differs from `before`. A non-empty leftover is stale; an empty one is empty. An unknown base keeps `pollClipboardText`.
  - New key `log.copykey_stale_clipboard` at Warn, logging the length only, in both split files plus the merge.
  - `internal/hotkey/manager.go` is unchanged: its fall-through already maps the sentinel to one `EventCopyKeyFailed`.
- **Assumed:**
  - Arrived also requiring `text != before` is the safer reading of "never translate text that was not the selection". It only matters when the step-2 clear did not land.
  - A stale custom round followed by an empty default round is reported as stale. Both end in the same toast.
- **Hedged:**
  - Lint did not run: the local golangci-lint binary is older than the Go 1.27.4 toolchain.
  - The linux cross-build stops inside Wails' cgo-only files, so the `!darwin` stub was checked with a Windows cross-vet instead.
  - The real-pasteboard behaviour and the WhatsApp case still wait on the owner's hand check (#176 stays `Refs`).
- **Evidence:** `bash scripts/test-unit.sh` exited 0. All Go packages are ok (execkey 8.6s, hotkey, i18n), frontend 895/895 passed, and the release-script tests passed. A targeted `-v` run shows T1-T9 PASS. `gofmt` is clean, darwin `go vet` passes, and the Windows cross-vet passes.

## T (Phase 7, GREEN + Tier 2, 2026-12-04): GREEN, no blocking issue
- **Decided:** The suite is GREEN and there is no blocking Tier 2 issue, so the verdict is PASS. No test needed repair, and F flagged none. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-T-green.md.
- **Assumed:** F's "arrived also requires text != before" is acceptable, because it only fails safe (a toast) in a rare case, and the tests leave it open.
- **Hedged:**
  - The WhatsApp check on a real Mac is still the owner's, so #176 stays `Refs`.
  - T1-T5 run on macOS only. Lint did not run, because of the toolchain mismatch.
  - The failing-key-post path is unchanged and untested.
- **Evidence:**
  - `bash scripts/test-unit.sh` exited 0: every Go package ok, frontend 895/895, release-script tests PASS.
  - Targeted `-v` run: T1-T9 PASS.
  - gofmt clean, darwin vet ok, Windows cross-vet ok.
  - Mutation M1 (ignore the count) fails T3. Mutation M2 (stale returns nil) fails T2 and T3.

## A (Phase 7, anti-duplication gate, 2026-12-04): PASS
- **Decided:** F extended `ExecKeyController` (four nil-means-real seam fields), `doublecopy.Pasteboard.ChangeCount`, the `CopySelection` -> `EventCopyKeyFailed` path and the logs.json keys. It built no parallel path, so the verdict is PASS. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-A-dup.md.
- **Assumed:** a second poll function that falls back to the first is acceptable, because round-2 warn 3 recommended "a single successor" and the two share constants.
- **Hedged:** three warns remain (two pollers in one package, a `NewPlatformSource(nil)` call per poll tick, and the retargeted own-copy pin). None blocks.
- **Evidence:** the diff `8e1027f..4b1b87e` was read for `controller.go`, `copy_darwin.go`, `copy_other.go`, the manager test and the logs.json files. `main.go` and `internal/doublecopy` have no changes.

## T (Phase 7 re-entry, test-only rework for S findings, 2026-12-04): GREEN, PASS
- **Decided:** Replaced T2's second subtest with a new test, `TestCopySelection_CountMovesButTheOldTextIsBack_IsAStaleCopyNotTheSelection`, and flattened T2 to its one real scenario, so the count of tests is unchanged. No production code changed.
- **Assumed:** the install-release.test.sh "image is unmounted again" failure in the first full run is a machine-global `hdiutil` race with a CoreSimulator image, because the rerun exited 0 and nothing in that script's inputs changed.
- **Hedged:** T1-T5 and T2b are darwin-only, so ubuntu CI does not run them. Lint did not run locally (toolchain mismatch). The WhatsApp hand check is still the owner's.
- **Evidence:** removing only `&& current != stale` at `controller.go:142` (go -overlay, outside the worktree) fails T2b alone: `returned "old clipboard text, put back after the key 4tRw8Lz"`. On F's code, T2b passes. `bash scripts/test-unit.sh` exit 0 on the rerun (execkey ok 9.7s, frontend 895/895, release-script tests PASS). gofmt and `go vet ./internal/execkey/` clean.

## A (Phase 7, anti-duplication gate, round 2 after the S REWORK, 2026-12-04): PASS
- **Decided:** Re-checked the diff `8e1027f..4a4b614`. Since the round-1 PASS the only change is test-only in `capture_sequence_darwin_test.go`, which reuses the existing fakes. No production change, no parallel path, so the verdict stays PASS. The handoff is docs/handoffs/0215-run-e-macos-behaviour/handoff-A-dup.md.
- **Assumed:** the round-1 warns (two pollers, `NewPlatformSource(nil)` per tick) are still follow-ups, because the production code is byte-identical to round 1.
- **Hedged:** none new.
- **Evidence:** `git diff 4b1b87e HEAD -- internal` touches one test file only.
