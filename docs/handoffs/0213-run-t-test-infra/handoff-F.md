# Handoff-F: Phase 5 - Run T: test infrastructure (#135, #139, #186, #157)

**Date:** 2026-12-04
**Branch:** issue-0213-run-t-test-infra
**Issue:** #213 (stories #135, #139, #186, #157)

## What was done
- `internal/settings/service.go`: added `func (s *Service) Close() error` (#186). The service now owns its fsnotify watcher instead of calling `viper.WatchConfig`, which has no stop API. `startWatching` is split into four parts:
  - `startWatching`: creates the watcher and adds the directory, synchronously.
  - `watchLoop`: the event loop.
  - `configFileChanged`: re-reads the file, applies the `saving` guard and (re)starts the 500 ms debounce.
  - `reload`: the existing re-read block, moved here unchanged.

  New `Service` fields are `watcher`, `watchDone`, `debounce`, `closed` and `closeOnce`.

The other three stories have no production work in this phase. T converted the #139 tests itself (test-only). #135 (a), (b) and (d) were already delivered, and (c) is a hand check. T's safe default kept #157 out of this run. See handoff-T-red.md.

## Design decisions
- **`Close` contract (A finding 4, T's RED):**
  - Under `mu`, `Close` sets `closed` and stops the pending debounce timer.
  - It then closes the watcher and waits on `watchDone`. The loop closes that channel when it exits, and it exits once fsnotify closes `Events`.
  - `reload` and `configFileChanged` both check `closed` under `mu`. If a debounce timer had already fired and was waiting on the lock, it finds `closed` set and does nothing. So no reload is applied after `Close` returns.
  - `closeOnce` makes a second call a no-op that returns nil.
  - `Close` never holds `mu` while it waits for the loop, so there is no deadlock with a loop blocked on `mu`.
- **One lock instead of `mu` + `timerMu`:** the debounce timer and the `closed` flag are guarded by `s.mu`, which the reload already took. A second mutex would have needed a defined lock order with `closed`. As a side effect, `v.ReadInConfig()` now runs under `s.mu`. Before, viper ran it on its own goroutine without the lock, while `reload` ran `v.Unmarshal` on the same `*viper.Viper` under the lock: a latent data race, now gone. The whole `internal/settings`, `internal/translate` and `internal/service` set passes under `go test -race`.
- **viper's loop is kept as it was** (evidence.md has the source):
  - It watches the directory, not the file.
  - It reacts to Write or Create of `settings.json`, or to a change of the file's symlink target.
  - It re-reads the file before the guard and debounce.
  - The loop ends when `settings.json` is removed or on a watcher error. In both cases the deferred `watcher.Close()` releases the fds, and a later `Close` still returns normally (fsnotify's `Close` is idempotent).
- **The watcher is added synchronously in `startWatching`**, so the watch is in place when `NewService` returns. That matches viper's `initWG.Wait()`.
- **Calling `Close` at app shutdown was not added.** A said it is not required, and the place for it would be the `app.OnShutdown` hook in `main.go:925-928`, which is concurrent run E's area (A finding 5). The process exits at shutdown anyway, so nothing leaks.

## Reuse / extend-vs-new
This extends `settings.Service` in place with the repo's established `Close() error` idiom (`configstore.Store.Close`, `historystore.Store.Close`, `logutil.Rotator.Close`), as A finding 4 prescribed. It adds no new type, package or dependency: `github.com/fsnotify/fsnotify` was already a direct dependency (`go.mod:11`) and already imported by `service.go`. The reload body was moved into `reload()` unchanged. The read block in `NewService` was not touched (A finding 5: keep the `service.go` change small).

## Architecture notes for A
- One layer is touched: `internal/settings`.
- The public interface gains one method, `(*Service).Close() error`. It is additive, and nothing in production calls it yet.
- Hot reload now depends directly on fsnotify, not on `viper.WatchConfig`. viper is still used for reading and unmarshalling the file.
- There are no new dependencies, no schema or contract changes, and no shared components changed. Run F (#216) may also edit `service.go`. The change stays inside `Service`'s struct and the watching section, so a rebase conflict would be local to that section.

## Deviations from spec / wireframe
- **When the watcher cannot be created, the service logs the error and keeps running without hot reload.** viper's `WatchConfig` called `os.Exit(1)` there (`viper.go:322-326`). Killing the whole app from a settings constructor because the file watch failed is worse than losing hot reload, and `Watcher.Add` failure was already "log and continue" in viper. This is the one place where behaviour differs from before, and it is reachable only when fsnotify cannot create a kqueue.
- No wireframe (no UI surface).

## Tier 1 self-check (incl. tests now GREEN)
Note on the process prefix: the PreToolUse hook refused this run's build-env/process-guard prefix (issue 213). It said the session belongs to run 211 (`issue-0211-run-a-translate-window`), the same misattribution T recorded with run 210, and allowed "none". The commands below ran with no prefix. `go test` and vitest use none of the build-env variables. **For O:** the session-to-run attribution is still wrong.

Build and vet:
```
$ gofmt -l internal/settings; go build ./internal/... ./pkg/... && go vet ./internal/settings/ && echo BUILD-VET-OK
BUILD-VET-OK
```
(The root `main` package is not built here: it embeds `frontend/dist`, which is not built in this worktree. `scripts/test-unit.sh` does not test the root package either.)

T's RED tests plus the hot-reload positive controls, with the race detector:
```
$ go test -vet=off -race ./internal/settings/ -count=1 -run "TestServiceClose|HotReload|TestSavedCnbUpdaterSourceMigratesOnLoad" -v
--- PASS: TestFontSizeHotReload (1.05s)
--- PASS: TestServiceCloseReleasesWatcher (1.22s)
--- PASS: TestServiceCloseCancelsPendingReload (1.37s)
--- PASS: TestServiceCloseTwiceIsSafe (0.02s)
--- PASS: TestTranslateWindowOnTopHotReload (1.56s)
--- PASS: TestSavedCnbUpdaterSourceMigratesOnLoad (0.10s)
ok  	cnb.cool/dtapp/kai/internal/settings	6.340s
```

The three packages with close-on-cleanup, with the race detector:
```
$ go test -vet=off -race ./internal/settings/ ./internal/translate/ ./internal/service/ -count=1
ok  	cnb.cool/dtapp/kai/internal/settings	7.169s
ok  	cnb.cool/dtapp/kai/internal/translate	15.754s
ok  	cnb.cool/dtapp/kai/internal/service	2.426s
```

The authoritative suite, run three times in a row ("the full suite passes repeatedly"):
```
$ for i in 1 2 3; do bash scripts/test-unit.sh > unit-$i.log 2>&1; echo "run $i exit=$?"; done
run 1 exit=0
run 2 exit=0
run 3 exit=0
Each run: 20 Go packages ok, 0 FAIL (incl. internal/settings, internal/translate, internal/service,
pkg/wails-updater-providers); frontend Test Files 82 passed (82), Tests 891 passed (891);
release-script tests pass; `grep -c fdopendir` = 0 in every log.
```

## Evidence appendix
`docs/handoffs/0213-run-t-test-infra/evidence.md`. It has viper's `WatchConfig` behaviour (the code the new loop replicates), fsnotify's idempotent `Close`, the kqueue reader closing `Events` on exit, and `NewService` starting the watcher last.

## Tests that look wrong (for T)
None. A follow-up T already planned for Phase 6: now that `Close` exists, the three helpers (`closeService` in `internal/settings/service_close_test.go`, and `closeSettingsOnCleanup` in `internal/translate/settings_close_helper_test.go` and `internal/service/settings_close_helper_test.go`) can call `svc.Close()` directly instead of through the interface assertion. That is T's edit.

## Known issues
- **Out of this run (A finding 5):** the same leak at `internal/hotkey/manager_test.go` (1 call site) and `main_windowsize_test.go` (3), which belong to run E. They can now be fixed with a one-line `t.Cleanup(func() { _ = svc.Close() })` each.
- **Hand checks, not production code:** #135 (c) needs PushRequest made a required check plus a red/green trial PR (`Refs #135`). #157 waits on the owner's macOS 27 guest VM and the spike (`Refs #157`). Whether this run `Closes #139` or only `Refs #139` is O's call (see handoff-T-red.md).

## Files changed
- `internal/settings/service.go`
