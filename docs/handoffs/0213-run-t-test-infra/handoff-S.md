# Handoff-S: Phase 8 - Run T: test infrastructure (#135, #139, #186, #157)

**Date:** 2026-12-04
**Branch:** issue-0213-run-t-test-infra
**Issue:** #213 (stories #135, #139, #186, #157)
**Handoff-T reviewed:** docs/handoffs/0213-run-t-test-infra/handoff-T-green.md (and handoff-T-red.md)
**Handoff-A reviewed:** docs/handoffs/0213-run-t-test-infra/handoff-A.md (plan review) and handoff-A-dup.md (anti-duplication gate)
**Handoff-F reviewed:** docs/handoffs/0213-run-t-test-infra/handoff-F.md
**Operator-facing report:** N/A (no visual surface; the markdown handoff is the only deliverable)

## A precondition
Confirmed: A returned PASS on the plan (handoff-A.md) and PASS on the anti-duplication gate (handoff-A-dup.md). Neither reported BLOCK.

## T precondition
Confirmed: handoff-T-green.md reports zero blocking issues ("Blocking issues: None").

## Visual-diff-tool precondition
N/A. The run changes one Go file, one vitest config comment and test files. There is no rendered surface, so the browser and pixel-diff preconditions do not apply, and no HTML report is produced.

## Visual diff results
N/A (non-visual audit).

## Preview / spec sanity check
The brief is a verbatim copy of four issues, three of them filed in September. Several premises are stale. A already found and absorbed each one, and F and T worked from A's corrected picture. I checked each against the tree:

| Stale premise in the brief | Reality (verified) | Effect |
|---|---|---|
| #139 "add a Svelte render harness" | `frontend/vitest.config.ts` already loads `svelte()` with jsdom, and 20 mounted-component tests use it | Extend, no second harness. Correctly done. |
| #139 "pin re-applied on Settings closing" and "flipped-target notice renders" | The re-pin is already tested on a mounted component (`translateWindowPinDefault.test.ts`); the notice was retired by #44 | Duplicate regex block deleted; notice not resurrected. Correct. |
| #135 (a), (b), (d) | Delivered earlier by `1b1a951` | Recorded as already satisfied. Correct. |
| #135 (c) "fleet `ci.yaml`" | Dead; the live PR check is PushRequest (`push.yml`, `make check`) | Hand check, `Refs #135`. Correct. |
| #157 "not started, do not begin until told" | `prlctl list -a` on this host lists no VMs (I re-ran it: header row only) | Not built, `Refs #157`. Correct. |

No defect in the source of truth is serious enough to pause the pipeline. Each stale premise was handled with documented reasoning, so this is not an ADVISORY-HOLD.

## Spec compliance

### #186 TestSavedCnbUpdaterSourceMigratesOnLoad fails under the full suite (Done when: "The test closes what it opens before returning, and the full suite passes repeatedly")
- **Cause matches A's finding.** `NewService` always started a viper watcher with no stop API, still running inside `t.TempDir()` when `RemoveAll` ran. The fix adds `func (s *Service) Close() error` in `internal/settings/service.go`, the repo's existing `Close() error` idiom (`configstore`, `historystore`, `logutil`). Compliant: YES.
- **The cited test closes what it opens.** `updater_source_test.go` calls `closeOnCleanup` for both `svc` and `svc2` in every loop iteration, registered after `t.TempDir()`, so cleanups run (last in, first out) before `RemoveAll`. I read the file. Compliant: YES.
- **Every sibling site is covered.** `internal/settings`: the only two raw `NewService(` calls left are the ones in the cited test, and both are closed. `internal/translate` and `internal/service`: 19 `settings.NewService(` call sites, 21 `closeSettingsOnCleanup(` references (19 sites plus the 2 helper definitions). Compliant: YES.
- **Residual leaks are outside this run.** `internal/hotkey/manager_test.go` (1) and `main_windowsize_test.go` (3) still call `settings.NewService` without a `Close`. They belong to run E (#215), as A finding 5 directed. Not a finding against this run.
- **"Passes repeatedly", independently confirmed:**
  - `bash scripts/test-unit.sh` once by me: exit 0, 0 FAIL, 0 `fdopendir`, `internal/settings`, `internal/translate`, `internal/service` and `pkg/wails-updater-providers` all `ok`, frontend 82 files / 891 tests.
  - `go test -vet=off -race` on `TestServiceClose*`, both hot-reload controls and the cited test: all PASS.
  - The three affected packages run as five separate `-count=1` invocations: 5/5 exit 0, 15/15 `ok`, 0 `fdopendir`.
  - F and T each ran the full script three times, all green. That is 7 full green runs in total.
- **The mechanism is real, not luck.** I read fsnotify v1.10.1's kqueue `Close`: it closes every per-directory and per-file watch fd synchronously, then signals the reader. Only the kqueue and pipe fds, which are outside the temp dir, close later in the reader goroutine. So by the time `Close` returns, nothing the watcher holds inside the directory is left open.
- **Behavior preservation of the watcher rewrite.** I compared the new `watchLoop`, `configFileChanged` and `reload` with the old handler and with viper's loop (`evidence.md`). It still watches the directory, reacts to Write or Create of `settings.json` or a symlink-target change, re-reads the file, keeps the `saving` guard, keeps the 500 ms debounce, and keeps the reload block unchanged. `Save()` holds `mu` for the whole write, so the old handler also waited on `mu` before checking `saving`. The guard behaves exactly as before. `ReadInConfig` now runs under `mu`, which removes a latent race with `Unmarshal`, and `-race` is clean.
- **One documented behavior change.** If fsnotify cannot create a watcher, the service now logs and runs without hot reload. viper called `os.Exit(1)` there. This is the right call for a constructor, F documented it, and A-dup noted it. It is reachable only when fsnotify cannot create a kqueue. Accepted.

### #139 Svelte component-render test harness (convert the source-contract tests)
- **Harness.** It already existed, so extending it in place is correct. The only change to `vitest.config.ts` is a corrected header comment plus a prettier re-wrap of one line, with no functional change. No second config, workspace, devDependency or shared helper was added. Compliant: YES.
- **The three tests the issue names are converted** to mounted-component tests, in place:
  - `translateWindowGear.test.ts` mounts the real `TranslateWindow`. A click on the gear calls `ShowSettings` exactly once and emits no event. The regex block for the Settings-close re-pin was deleted because `translateWindowPinDefault.test.ts` already covers it on a mounted window. Compliant: YES.
  - `langLearn.test.ts` mounts `TranslateWindow` and `ScreenshotWindow` and drives the real selects. Each pick teaches exactly once, loading defaults teaches nothing, and swap teaches nothing. Compliant: YES.
  - `defaultLang.test.ts` imports the real `index.svelte.ts`, which the svelte plugin compiles, and asserts the runtime value of `t()` and of the locale store. Compliant: YES.
- **The conversions can fail.** T's mutation table (6 of 7 mutants killed, the survivor an equivalent mutant) is credible. I re-ran the three files through the full frontend leg: green.
- **Conversion boundary (A finding 3, written into handoff-T-red).** This run converts the three named tests. It leaves the CSS sweeps, i18n key coverage, removal sweeps and cross-file Go/TS constant checks alone, because no render can replace them. It does not touch 14 other TranslateWindow and ScreenshotWindow tests. I confirmed that all 14 exist, each has `readFileSync` and no `mount(`. T did not classify them one by one. T's reason is a collision with run A (#211), and I confirmed it: run A's brief names `TranslateWindow.svelte`, "its key handler ... and their tests" as its area. The run conforms to the boundary A set and I accept it. It does mean #139 is only partly delivered (see "PR keywords").

### #135 Test harness groundwork (a)-(d)
- **(a) Widened Go command including `pkg/wails-updater-providers`.** `scripts/test-unit.sh:6` and `Makefile` `test-go` both run `go test -vet=off ./internal/... ./pkg/...`. `ok .../pkg/wails-updater-providers` appears in my run. Compliant: YES, already delivered.
- **(b) `pnpm test` runs the example test green.** `frontend/package.json` has the `test` script, and the frontend leg passes 82 files / 891 tests. Compliant: YES, already delivered.
- **(c) A deliberately broken assertion turns the PR check red on a trial PR.** NOT DONE, and it cannot be done in code. The live check is PushRequest (`push.yml`, `make check`, which chains `test-go` and `test-frontend`; I confirmed `Makefile:191` and `:204-208`). Making it a required status check is a repo-admin setting, and the red/green trial is an outward-facing hand check. Compliant: NO by design, so `Refs #135`.
- **(d) Google engine against a loopback `httptest.Server`.** `TestGoogleHonorsConfiguredEndpoint` (`internal/engine/google_endpoint_test.go`) points `Endpoint` at a loopback server with a gtx-shaped fixture. It asserts the request reached the server and that `TranslateResult.From` equals the detected language. Compliant: YES, already delivered. (Small slip: handoff-T-red cites `TestGoogleEndpointOverrideAndDetectedLang` as being in that file. It is in `google_test.go`. The coverage claim stands.)
- **No duplicate work.** No second example test, widened command, google endpoint test or `ci.yaml` edit was added.

### #157 Release smoke test in a macOS VM
- **Not started, by decision.** Its first criterion is a written spike that needs a person at a macOS 27 guest VM. The issue itself says "Not started ... do not begin until told" and "If it cannot, say so and stop". `prlctl list -a` lists no VM, so the owner prerequisite in the run's issue is not met. Building `release-smoke-vm.sh` plus a hermetic test now would commit the script's shape (the Accessibility grant, the Translation step) before the spike shows any of it works, which A finding 8 says not to do. No `scripts/` or `docs/release-*.md` file was touched. Compliant: stopping is correct, and the PR must say `Refs #157`.

## Quality audit
| Area | Result | Notes |
|------|--------|-------|
| API consistency | PASS | One additive method, `(*settings.Service).Close() error`, matching `configstore.Store.Close`, `historystore.Store.Close` and `logutil.Rotator.Close`. No caller in production yet; app shutdown is run E's area and the process exits anyway. |
| Error handling | PASS | `Close` returns the watcher's error, and a second call returns nil. A watcher that cannot start logs and continues. A loop that ended on its own (file removed, watcher error) still lets `Close` return, because `watchDone` is already closed. `Close` never holds `mu` while waiting on the loop, so a loop blocked on `mu` cannot deadlock it. |
| UI/UX match to spec | N/A | No UI surface. |
| Accessibility | N/A | No UI surface. |
| Architecture gate | PASS | A: PASS (plan) and PASS (anti-duplication). My audit does not conflict with either. One layer touched (`internal/settings`), no new dependency (fsnotify was already direct), no schema or contract change. |
| Code organization | PASS | `startWatching`, `watchLoop`, `configFileChanged`, `reload` and `Close` are small and single-purpose, with comments that state the contract. The reload body moved unchanged. gofmt is clean, there are no TODO or FIXME additions, and the worktree has no stray files. |
| Security | N/A | No input, auth, secrets or schema touched. |
| Performance | PASS | `ReadInConfig` (a small file) now runs under `mu` for a moment per file event. The 500 ms debounce is unchanged. |
| Visual regression | N/A | No Playwright VR suite in `scripts/test-unit.sh`, and no UI change. |
| Naming consistency | PASS | `Close`, `closed` and `watchDone` follow the repo's idioms. Test helpers are named `closeOnCleanup`, `newTestService` and `closeSettingsOnCleanup`. |
| Test quality (`testing/test-quality.md` §7) | PASS | See the next section. No delete-or-merge finding is blocking. |

### Test-quality audit (§7), per test and per suite
I ran my own mutations in a scratch copy of `internal/` outside the worktree, which I then discarded. They complement T's m1 and m2 (both killed, per handoff-T-green).

| Test | One behavior | Fails for the right reason | Tier | Behavior, not implementation | Verdict |
|---|---|---|---|---|---|
| `TestServiceCloseReleasesWatcher` | `Close` lets go of the directory: watcher goroutines gone, later file edits not applied | Yes. T's m1 (no-op `Close`) kills it. The sanity check that the probe sees the watcher first rules out a vacuous pass. | Unit, the only tier that sees goroutine lifetime | The goroutine probe matches stacks by package name, which is implementation-coupled but unavoidable for observing a leak | Keep |
| `TestServiceCloseCancelsPendingReload` | A reload pending at `Close` never runs | Yes. T's m1 and m2 (timer not stopped, `closed` ignored) kill it. | Unit | Yes (`OnChange` not called, config unchanged) | Keep |
| `TestServiceCloseTwiceIsSafe` | A second `Close` is a no-op returning nil | Yes. My m3b (second call returns an error) kills it. My m3 (drop `sync.Once`) does not, and that is an equivalent mutant: fsnotify's `Close` is idempotent and `watchDone` is already closed, so the contract still holds. | Unit | Yes, it asserts the documented contract | Keep. It is a cheap contract guard and T disclosed that it passes against a no-op stub. |
| The #139 conversions (`translateWindowGear`, `langLearn` mounted block, `defaultLang`) | Gear click calls `ShowSettings`; picks teach once; default language renders English | Yes. T's mutation table kills 6 of 7. | Component-render (jsdom), the cheapest tier that runs the behavior | They drive the real DOM and assert calls and rendered values | Keep |

**Suite level.** The new Go suite is 3 tests for 1 new method with 3 documented contracts, which is proportionate. The cleanup edits in about 35 existing test files are not new tests. They are required for "the full suite passes repeatedly". The #139 work converts three files in place and deletes one duplicate block, so the suite does not grow. No tautological, assertion-free, duplicate-signal, mock-shaped or snapshot test was found.

**Non-blocking observations (no change required):**
1. My m4 (`Close` does not wait on `<-s.watchDone`) survives. The doc comment says `Close` "returns only once the watch loop has exited", and no test pins that, because the release test polls up to 1 s. That polling is deliberate (fsnotify's reader closes its own fds asynchronously), and I verified that the fds inside the data directory are closed synchronously. So the #186 risk is covered.
2. `TestServiceCloseCancelsPendingReload` closes inside the debounce after `time.Sleep(150ms)`. Under extreme load that is slightly timing-sensitive, with about 350 ms of slack before the debounce fires. It passed in every run I made.
3. The gear test "is a non-draggable icon button at the swap button size (not --sm)" asserts CSS class names and the svg width. jsdom has no layout, so this is the closest observable form of the original design contract (#69, #173), and it was kept from the regex version on purpose. It is the weakest conversion, not a finding.
4. The `ScreenshotWindow` wiring test bundles three behaviors (defaults teach nothing, picks teach, swap teaches nothing) in one `it`. The assertions are labelled, and mutations m3, m4 and m7 each fail it. Splitting would repeat the mount setup, so leaving it is acceptable.

## Scope check
- **Delivered:** #186 in full. #139: the three named tests, with the boundary explained. #135: nothing new, because (a), (b) and (d) already existed and (c) is a hand check. #157: nothing, by decision.
- **Production code changed:** exactly one file, `internal/settings/service.go`. Non-production changes are tests, the vitest config comment, and handoff docs.
- **Kept clear of other runs:** the diff touches nothing under `scripts/`, `.github/`, `Makefile`, `docs/releasing.md`, `docs/release-checklist.md`, `main*.go`, `internal/hotkey` or the orphaned `ci.yaml`. That keeps clear of runs D and E.
- **One watch item for rebase:** `translateWindowGear.test.ts` and `langLearn.test.ts` mount `TranslateWindow.svelte`, which run A (#211) is rewriting along with "their tests". Whichever PR merges second may need a rebase on those two files. The epic's one-at-a-time merge rule covers this.
- **No over-delivery.** The only unrequested behavior change is the documented "log and continue instead of `os.Exit(1)`" on watcher-creation failure.

## Verdict

PASS — all acceptance criteria that can be met in code are met, the implementation is spec-compliant, and quality is acceptable. Ready for O to commit.

The criteria that cannot be met in code are stated plainly and need the PR keywords below: #135 (c) is a repo-admin setting plus a trial PR, and #157 waits on the owner's macOS 27 guest VM and the spike.

## Advisory notes

**PR keywords (O's call; my recommendation):**
- `Closes #186`
- `Refs #135` ((c) is a hand check: make PushRequest a required status check, then run a red/green trial PR)
- `Refs #157` (not started: no VM is registered on this host, so its spike cannot begin)
- `Refs #139`, not `Closes`. Three named tests are converted and the harness exists, but 14 other source-regex component tests remain unclassified. A reader of "Closes #139" would believe the pattern the issue complains about is gone. `Closes #139` is defensible only if O files a follow-up issue listing those 14 files first. That follow-up has to wait until run A (#211) merges, since they mostly read `TranslateWindow.svelte`.

**For O, outside this diff:**
1. **#157 AC1 needs a durable note.** "If it cannot, say so and stop" is only recorded in run handoffs. Post a short comment on #157: no macOS guest VM is registered (`prlctl list -a` is empty), so the spike cannot start, and the next step is the owner's VM.
2. **Session-to-run attribution is wrong.** The PreToolUse hook refused this run's build-env and process-guard prefix in every phase and named a different run each time (210 for T-red, 211 for F, 214 for T-green and for me). I did not borrow another run's prefix. I ran `go test`, vitest and the suite with no prefix, which the hook allows. Those tools read none of the build-env variables, so no result is affected, but the attribution needs fixing before runs that use the Rust target dir, sccache or the e2e artifact folder.
3. **Follow-ups worth filing:** (i) the leaks at `internal/hotkey/manager_test.go` and `main_windowsize_test.go` are now a one-line `t.Cleanup(func() { _ = svc.Close() })` each (run E's area); a fourth copy of `closeSettingsOnCleanup` would justify a shared test-support package, as A-dup suggested. (ii) The orphaned root `ci.yaml` and `scripts/ci-go.sh`. (iii) The `NODE_OPTIONS=--no-experimental-webstorage` in `frontend/package.json` and `push.yml`, which `vitest.setup.ts` makes redundant.
4. **Discovered while stress-testing: some darwin-native tests do not survive `-count>1` in one process.** `internal/engine` `TestWarmTranslate_NeverPanics` hangs on a real Apple Translation call until the 10-minute timeout, `internal/doublecopy` `TestBridgeRecordsOnlyPlainCmdC` sees leftover real Cmd+C events, and `internal/service` `TestSetWindowNotRestorable...` fails on `objc.RegisterClass` because the class is already registered. None of these packages import `settings` or were touched by this run, and none affect "run the suite repeatedly" the way `scripts/test-unit.sh` does it (`-count=1` per run). A `-count=3` single-process stress run is therefore not a valid way to repeat this suite. This is pre-existing and unrelated, so I did not hold the run for it.
5. **PR description should mention** the one behavior change (a watcher that cannot start is logged, not fatal) and the new public method `Close`.
6. **Journal.** I did not append to `docs/handoffs/decisions.md`: the S role's boundary lists handoff-S.md as its only output, and A did the same.
7. **Linker noise.** `ld: warning: object file ... built for newer 'macOS' version (27.2) than being linked (11.0)` is environmental and harmless. It makes `grep` treat the logs as binary, so use `grep -a`.
