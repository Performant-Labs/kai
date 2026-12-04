# Handoff-T-green: Phase 7 - Run T: test infrastructure (#135, #139, #186, #157)

**Date:** 2026-12-04
**Branch:** issue-0213-run-t-test-infra
**Issue:** #213 (stories #135, #139, #186, #157)
**Handoff-F reviewed:** docs/handoffs/0213-run-t-test-infra/handoff-F.md
**Handoff-T-red:** docs/handoffs/0213-run-t-test-infra/handoff-T-red.md

## GREEN confirmation

Authoritative suite, `bash scripts/test-unit.sh`, run three times in a row ("the full suite passes repeatedly"):

```
run 1 exit=0
run 2 exit=0
run 3 exit=0
Each run: internal/settings, internal/translate, internal/service, pkg/wails-updater-providers all ok;
0 "FAIL" lines; 0 "fdopendir" matches; frontend Test Files 82 passed (82), Tests 891 passed (891);
release-script tests pass.
```

Race detector on the three packages that close the service on cleanup:

```
$ go test -vet=off -race ./internal/settings/ ./internal/translate/ ./internal/service/ -count=1
ok  cnb.cool/dtapp/kai/internal/settings   7.266s
ok  cnb.cool/dtapp/kai/internal/translate  16.879s
ok  cnb.cool/dtapp/kai/internal/service    2.411s
```

**Test change made in this phase (test-only, no production edit).** F's `Close` exists now, so the three helpers no longer go through the `any(svc).(interface{ Close() error })` assertion that kept the RED compiling. They call `svc.Close()` directly:
- `internal/settings/service_close_test.go`: removed `closeService`, `noCloseError` and `errNoClose`; `closeOnCleanup` and the three `TestServiceClose*` tests call `svc.Close()`.
- `internal/translate/settings_close_helper_test.go` and `internal/service/settings_close_helper_test.go`: `closeSettingsOnCleanup` calls `st.Close()`.
A missing or renamed `Close` is now a compile error, which is the stronger check. Net diff: -28 lines. Re-run after the edit: all of the above is green.

**Spot-check that the tests still fail when the behaviour is removed** (mutations applied to a scratch copy of `internal/settings` and `internal/model`; the worktree was untouched and the copy was removed):

| Mutation of F's `service.go` | Result |
|---|---|
| m1: `Close` is a no-op returning nil | `TestServiceCloseReleasesWatcher` FAIL (`watcher goroutines after Close = 2, want 0`; `font_size ... = 180, want 120`); `TestServiceCloseCancelsPendingReload` FAIL (`OnChange was called after Close`; `font_size after Close = 180, want 120`) |
| m2: `Close` does not stop the debounce timer and `reload` ignores `closed` | `TestServiceCloseCancelsPendingReload` FAIL (`OnChange was called after Close`) |

`TestServiceCloseTwiceIsSafe` is a guard (it fails only on a panic or a non-nil second return, for example a channel closed twice). It passes against a no-op stub by design and is kept because it costs a few lines.

## Tier 1 results

| Check | Command | Expected | Actual | Result |
|---|---|---|---|---|
| Build | `go build ./internal/... ./pkg/...` (F's command; re-run through the test legs above, which compile every package) | compiles | compiles | PASS |
| gofmt on changed files | `gofmt -l internal` | no output | no output | PASS |
| Vet on changed code | `go vet ./internal/settings/ ./internal/translate/ ./internal/service/` | clean | Only `non-constant format string in call to fmt.Errorf` at `internal/translate/service.go:750,834,856,962` and `internal/service/engine_wrapper.go:549`. All five are in files this run did not touch, and the suite runs `-vet=off`. Nothing in `internal/settings`. | PASS (pre-existing, not this change) |
| Frontend types | `pnpm --dir frontend run tsc` | clean | clean | PASS |
| Converted #139 tests | `pnpm --dir frontend exec vitest --run` on `translateWindowGear`, `langLearn`, `defaultLang` | pass | 3 files, 10 tests passed | PASS |
| Existing tests still pass | `scripts/test-unit.sh` x3 | green | green x3 | PASS |
| Hot-reload positive controls | `TestFontSizeHotReload`, `TestTranslateWindowOnTopHotReload` (inside the `-race` run) | green | green | PASS |
| Server start / API smoke | n/a | n/a | No server or API surface changes (a library-level method). Root `main` package not built: it embeds `frontend/dist`, which is not built in this worktree, and `scripts/test-unit.sh` does not test it. | N/A |

**Cross-check of F's reported results:** F reported `go test -race` on the three packages OK, and the suite exit 0 three times with 0 `fdopendir`. My results match.

## Tier 2 results

| Check | Method | Result |
|---|---|---|
| Coverage of each criterion | See the next section | PASS |
| Test quality (`test-quality.md` section 7) | Each new Go test names one behaviour (watcher released and later edits ignored; a pending reload cancelled; a second Close is safe). `TestServiceCloseReleasesWatcher` has a non-vacuous precondition (the probe must see the watcher after `NewService`). The three tests sit at unit tier, the only tier that can see goroutine and fd lifetime. The #139 conversions replace source regexes with mounted-component assertions and each of six of seven mutations fails them (T-red); the survivor is an equivalent mutant. No redundant test found. | PASS |
| Proportionality | The three `TestServiceClose*` tests are the entire new Go suite. The close-on-cleanup edits in `internal/translate` and `internal/service` are not new tests; they are required for "the full suite passes repeatedly" (the first RED run hit the fdopendir failure in `internal/translate`). | PASS |
| Type safety | No `any` in the changed Go code after this phase's edit (the interface assertion is gone). The frontend `tsc` is clean. | PASS |
| Error handling / data integrity | `Close` returns the watcher's error; second call returns nil. `startWatching` failure logs and continues (documented deviation from viper's `os.Exit(1)`). `Close` never holds `mu` while waiting for the loop, so a loop blocked on `mu` cannot deadlock it. `ReadInConfig` now runs under `mu`, which removes a latent race with `Unmarshal`; `-race` is clean. A loop that ended on its own (file removed, watcher error) still lets `Close` return, because `watchDone` is already closed. | PASS |
| Concurrency re-read of `service.go` | `reload` and `configFileChanged` both check `closed` under `mu`, so a debounce timer that fired and is waiting on the lock finds `closed` and does nothing. `watcher` and `watchDone` are written in `startWatching`, before `NewService` returns and before the loop goroutine starts, so `Close` reads them without a race. | PASS |
| API contract | Additive: `(*Service).Close() error`. Nothing in production calls it (app shutdown is run E's area; the process exits anyway). | PASS |
| Security / migration | No inputs, auth or schema touched. | N/A |
| Playwright | The project has no Playwright suite in `scripts/test-unit.sh` and this change has no UI surface. | N/A |
| Evidence appendix | `evidence.md` already lists the viper loop, fsnotify's idempotent `Close` and the kqueue reader closing `Events`. My tests add no further reliance on unchanged code beyond those facts, except the 500 ms debounce, which `service.go` shows in the diff itself. No entry needed. | PASS |

## Acceptance criteria status

| Story / criterion | Status | Backed by |
|---|---|---|
| #186: the test closes what it opens before returning; the full suite passes repeatedly | **PASS** | `TestServiceClose*` (3), `TestSavedCnbUpdaterSourceMigratesOnLoad` (closes `svc` and `svc2` through `newTestService`/`closeOnCleanup`); `scripts/test-unit.sh` exit 0 three times with 0 `fdopendir` |
| #139: component behaviour tested by rendering (gear click calls ShowSettings; language select wiring; default language) | **PASS** for the three tests the issue names | `translateWindowGear.test.ts`, `langLearn.test.ts`, `defaultLang.test.ts` (10 tests, mutation-checked in T-red). Conversion boundary stands as recorded in handoff-T-red (the other regex files are a follow-up). |
| #135 (a) widened Go command incl. `pkg/wails-updater-providers` | **PASS** | `scripts/test-unit.sh:6`; `ok .../pkg/wails-updater-providers` in each run |
| #135 (b) `pnpm test` runs the example test green | **PASS** | frontend leg: 82 files / 891 tests |
| #135 (d) google engine against a loopback `httptest.Server` | **PASS** | `internal/engine/google_endpoint_test.go` (inside the `./internal/...` leg) |
| #135 (c) red/green trial PR on the PushRequest check | **NOT DONE: hand check** | Needs a repo-admin setting and a trial PR, so the PR says `Refs #135`. |
| #157 release smoke test in a macOS VM | **NOT STARTED, by decision** | Its AC1 is a spike that needs the owner's macOS 27 guest VM, which does not exist (`prlctl list -a` empty). The PR says `Refs #157`. |

## Blocking issues

None. The suite is GREEN and no Tier 2 check fails. F's production code needs no change.

## Advisory notes

- **Process attribution (for O).** The PreToolUse hook again refused this run's build-env/process-guard prefix and named issue 214 (`issue-0214-run-b-history`) as the session's run, the same misattribution F and T-red recorded (210, then 211). I did not use issue 214's prefix. I ran `go test`, vitest and the suite with no prefix, which the hook permits; they use none of the build-env variables. One of my commands (the three-run loop) was nonetheless reported by the harness as having run under issue 214's prefix. It only ran tests, so no cross-run state was affected, but the session-to-run attribution needs checking.
- **Not built:** the root `main` package (needs `frontend/dist`). The 3 `main_windowsize_test.go` leaks and 1 `internal/hotkey/manager_test.go` leak are run E's area (A finding 5); each is now a one-line `t.Cleanup(func() { _ = svc.Close() })`.
- **PR keywords (O's call):** `Closes #186`; `Refs #135` (c waits on a hand check); `Refs #157`; `Closes #139` only if the other regex tests are filed as a follow-up, otherwise `Refs #139`.
- **linker noise:** `ld: warning: object file ... built for newer 'macOS' version (27.2) than being linked (11.0)` appears in the Go output. It is environmental, harmless and not caused by this change. It makes `grep` treat the logs as binary, so use `grep -a`.

## Files changed in this phase
- `internal/settings/service_close_test.go`
- `internal/translate/settings_close_helper_test.go`
- `internal/service/settings_close_helper_test.go`
- `docs/handoffs/0213-run-t-test-infra/handoff-T-green.md`
- `docs/handoffs/decisions.md`
