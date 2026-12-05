# Handoff-T-red: Phase 4 - Run M: walkthrough and test hygiene (#242, #221)

**Date:** 2026-12-05
**Branch:** issue-0247-walkthrough-test-hygiene (head 13e43cc)
**Brief / wireframe reviewed:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/brief.md, docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-A.md (no wireframe; `uiSurface: false`)

## A precondition
Confirmed: A returned **PASS** on the plan (Phase 3), with eight `warn` findings. This RED follows them. A finding 5 (two more leaked services) and finding 8 (fix the darwin tests in their own files, isolate the service test for real) are done here because they are test code. A finding 7 (the root package is not in the suite) is handled by running `go test .` by hand, below.

## Who does what in this run

T owns all test code, so most of #221 is done in this phase. F gets the production and docs side.

| Item | Owner | State after this phase |
|---|---|---|
| #242 server build compiles (`main_about.go` split by build tag) | **F** | **RED**: `scripts/server-mode.test.sh` fails on `undefined: application.DefaultApplicationMenu` |
| #242 a check keeps it compiling: `scripts/test-unit.sh` | T | Done. The suite now runs `bash scripts/server-mode.test.sh` (it is RED until F's split) |
| #242 the same check in CI (`make check`, ubuntu) | **F** | Open. A finding 3: a `check-server` Makefile target in the `check-cross` style, in `.PHONY` and `check:`. F decides whether it compiles on ubuntu and says so in handoff-F |
| #242 `docs/ui-walkthrough.md` + the `AGENTS.md` link | **F** | **RED**: the same script checks the guide's required content |
| #221.1 leaked settings services, shared helper | T | Done (test code). Guarded by `TestEverySettingsServiceATestOpensIsClosed` |
| #221.2 remove `ci.yaml`, `scripts/ci-go.sh` (and `.npmrc`, A finding 6) | **F** | Open. Checked at GREEN with `git ls-files` (no test: a deleted file has no behaviour to pin) |
| #221.3 drop `NODE_OPTIONS=--no-experimental-webstorage` from `frontend/package.json` and `push.yml` | **F** | Open. Proven safe here (below). Checked at GREEN by grep and the frontend leg |
| #221.4 three darwin tests under `-count=2` | T | Done (test code) |
| CHANGELOG `[Unreleased]` skip line | **F** | Open |

## Tests authored

### #242: `scripts/server-mode.test.sh` (new, wired into `scripts/test-unit.sh` after the Go leg)

This is a shell test in the style of the other `scripts/*.test.sh` files. It prints `ok`/`FAIL` lines and exits 1 on any FAIL. It is the cheapest sufficient tier, because "the main package compiles with `-tags server`" can only be checked by running the compiler. No Go test can see a build-tag error in its own package. The main package embeds `all:frontend/dist`. If a checkout has no `frontend/dist`, the script creates a placeholder `frontend/dist/index.html` and an EXIT trap removes it again on every exit path. An existing `frontend/dist` is used as it is and never touched. The binaries go to a `mktemp -d`, never into the tree.

| Check | Behaviour pinned |
|---|---|
| `go build -tags server . compiles` | #242: the server build compiles. This is also the stub's test (A finding 1), so the stub has no runtime test of its own. |
| `go build . (desktop) compiles` (macOS only; prints `skip` elsewhere) | "Desktop builds keep their behaviour": a build-tag split can break either side, and the suite runs nothing else that compiles the main package. It passes now and acts as a guard. |
| `docs/ui-walkthrough.md exists` plus 17 content checks | The brief's bullet list for the guide. It names `-tags server` and the existing `build:server` task (A finding 2). It runs the server with `HOME=` a temp dir and `kill`s it afterwards. It names port `8080` and the `WAILS_SERVER_PORT` override. It names headless Chromium. It says that hotkeys, the pasteboard, the tray, window reactivation and the System engine outside an `app bundle` cannot be exercised. It uses the phrase `stubbed result`. It names the pages `/translate.html`, `/history.html` and `/settings.html`. **Every** `/x.html` the guide names must also exist as `frontend/x.html`, so the guide cannot drift from the real pages. |
| `AGENTS.md links docs/ui-walkthrough.md` | The one-sentence link that the brief asks for. |

The matching is case-insensitive and uses keywords, not sentences, so F is free in the wording. Sources: the port is from wails `v3.0.0-beta.24` `pkg/application/application_server.go` (`WAILS_SERVER_PORT` override; `if port == 0 { port = 8080 }`), and `main.go` sets no `Server` options. The pages are `frontend/{translate,history,settings}.html`.

### #221.1: shared close helper, `internal/testsupport` (new package, test-only)

- `internal/testsupport/settings.go`: `CloseSettingsOnCleanup(t testing.TB, st *settings.Service)`, with the #186 doc comment. It imports only `internal/settings`, so it adds no import cycle (A finding 4(b)).
- `internal/{translate,service}/settings_close_helper_test.go` are now one-line delegates to it, so the Out-list files in `internal/translate` are untouched (A finding 4(c)).
- New call sites call the shared helper directly. They are the five functions (six services) that leaked: `internal/hotkey/manager_test.go` `TestRegister_SyncsTheDoubleCopyListenerEvenBeforeTheAppExists`, `main_windowsize_test.go` `newTestSettingsService` and `TestTranslateWindowSize_PersistsAcrossServiceReload` (`svc` **and** `svc2`), `internal/execkey/capture_sequence_darwin_test.go` `newSequenceController`, and `internal/service/activity_log_test.go` `TestSaveConfigLogsTheChangedKeyNamesNotTheValues`.

Tests in `internal/testsupport/settings_test.go` (unit tier):

| Test | Behaviour pinned |
|---|---|
| `TestCloseSettingsOnCleanupClosesTheServiceWhenTheTestEnds` | A service registered in a subtest is closed when that subtest ends: the watcher goroutines are back at the baseline. The directory belongs to the parent test, because the watch loop also ends by itself when `settings.json` is removed. A probe on a subtest-owned temp dir passed against a no-op helper, and T caught that with the mutation check below and fixed it. |
| `TestEverySettingsServiceATestOpensIsClosed` | The #221 done state (A finding 5) as a regression guard. Every function in a `_test.go` outside `internal/settings` that calls `settings.NewService` also calls `CloseSettingsOnCleanup`/`closeSettingsOnCleanup` at least as many times. This is a `go/ast` scan of the repo, which skips `frontend`, `node_modules` and dot dirs and reads files under every build tag. A leak shows up only as a rare `fdopendir` cleanup failure, so a source check is the cheapest guard that does not flake. It includes a non-vacuity check: it fails if it finds no `NewService` caller at all. |
| `TestTestsupportIsNotLinkedIntoTheBinary` | The brief's "test-only code must not end up in the production binary": `go list -e -deps` of the main package, with no tags and with `-tags server`, never lists `internal/testsupport`. A non-vacuity check: the listing must contain `internal/settings`. |

### #221.4: the three darwin tests, isolated so they survive `-count=2`

T measured the real cause of each failure. It differs from the issue's wording in two of the three cases.

| Test | Measured cause under `-count=2` | Fix (inside the one test file) |
|---|---|---|
| `internal/service` `TestSetWindowNotRestorableSendsSetRestorableFalseToARealAppKitObject` | `objc.RegisterClass` refuses `KaiWindowRestorationProbe163` the second time, because the runtime keeps the class. | `newRestorableProbe` looks the class up with `objc.GetClass` first and registers it only when it is absent. This is real isolation, not a skip (A finding 8). |
| `internal/doublecopy` `TestBridgeRecordsOnlyPlainCmdC` | It is not a leftover real Cmd+C. In the second pass the bridge is already loaded, so `TestMarkOwnCopyIsSafeToCall` (`platform_test.go`, which runs first) opens a real 500 ms own-copy suppress window, and the test's Cmd+C comes back `Own:true`. | `realSource` closes any open suppress window (`swiftbridge.KaiDoubleCopySuppress(0)`) before it drains the queue. |
| `internal/engine` `TestWarmTranslate_NeverPanics` | In the second pass another test has loaded the dylib, so `WarmTranslate("es-MX","en")` makes the real Apple warm-up call, which never returns outside an app bundle (`apple_darwin.go:107`, stuck in `purego.syscall_SyscallN`). | For the test, `swiftbridge.KaiWarmTranslate` and `KaiWarmTranslateStrategy` are replaced with recording fakes and restored in `t.Cleanup`. This is the precedent of `internal/service/about_panel_darwin_test.go`. It still covers both the with-dylib and the without-dylib paths. When the bridge is loaded, the test also checks that exactly one warm-up call (es-MX→en) reached the fake. No skip was needed, so `internal/testsupport` has no repeat guard (A finding 8). |

`scripts/test-unit.sh` keeps `-count=1`.

## RED confirmation

**Authoritative suite**, `bash scripts/test-unit.sh`, exit 1. The Go leg is all `ok`: 21 packages including the new `internal/testsupport`, and `grep -c fdopendir` = 0. The run then stops in the new leg, for exactly the reasons F has to fix:

```
FAIL go build -tags server . does not compile:
       ./main_about.go:20:22: undefined: application.DefaultApplicationMenu
ok   go build . (desktop) compiles
FAIL docs/ui-walkthrough.md exists
FAIL AGENTS.md links docs/ui-walkthrough.md
```

This is the brief's own measurement (`main_about.go:20:22`). It is not a setup error: the placeholder dist was in place and the desktop build of the same tree compiles. Afterwards `frontend/dist` is absent again and `git status` shows no placeholder.

**The doc checks are not vacuous.** T ran a copy of the script in the scratchpad against a sample guide that has every required item: all 21 doc/AGENTS checks were `ok`. After `the pasteboard` was removed and `/nosuch.html` was added, it gave exactly `FAIL …: says the pasteboard cannot be exercised` and `FAIL …: /nosuch.html is not a page in frontend/`. The copy has since been removed.

**#221.1, before and after.** Before the call-site edits, `TestEverySettingsServiceATestOpensIsClosed` failed and listed exactly A's sites:

```
internal/execkey/capture_sequence_darwin_test.go:141 newSequenceController opens 1 settings.Service, closes 0
internal/hotkey/manager_test.go:324 TestRegister_SyncsTheDoubleCopyListenerEvenBeforeTheAppExists opens 1 settings.Service, closes 0
internal/service/activity_log_test.go:73 TestSaveConfigLogsTheChangedKeyNamesNotTheValues opens 1 settings.Service, closes 0
main_windowsize_test.go:17 newTestSettingsService opens 1 settings.Service, closes 0
main_windowsize_test.go:69 TestTranslateWindowSize_PersistsAcrossServiceReload opens 2 settings.Service, closes 0
```

After the edits, all three testsupport tests pass, also with `-count=3`. Mutation: with `go test -overlay` replacing the helper by one that registers no close (worktree untouched), the helper test fails with `watcher goroutines after the test ended = 2, want 0 (the baseline): the service was not closed`.

**#221.4, before and after.** Before (unchanged tests):

```
go test ./internal/service/ -run TestSetWindowNotRestorable -count=2
  window_restoration_darwin_test.go:66: objc.RegisterClass: objc: failed to create class with name 'KaiWindowRestorationProbe163'
go test ./internal/doublecopy/ -count=2
  source_darwin_test.go:48: events = [{... Own:true ...}], want one plain real Cmd+C
go test ./internal/engine/ -count=2 -timeout 150s
  panic: test timed out after 2m30s   running tests: TestWarmTranslate_NeverPanics (2m26s)
  ... engine.WarmTranslate ... apple_darwin.go:107 ... apple_darwin_test.go:81
```

After: `go test -vet=off ./internal/service/ ./internal/doublecopy/ ./internal/engine/ -count=2` gives `ok` for all three packages (2.7 s, 1.4 s, 5.7 s).

**Root package (A finding 7), run by hand with a placeholder dist that is removed afterwards:** `go test -vet=off . -count=1` → `ok cnb.cool/dtapp/kai`, 20 tests PASS, including `TestMainReroutesTheAboutItemThroughTheBridge` (the unchanged `main_about_test.go`) and the five `main_windowsize_test.go` tests that now close their services.

**#221.3 is proven safe before F removes it:** `cd frontend && env -u NODE_OPTIONS pnpm exec vitest --run` on this Mac's Node v26.13.0 → `Test Files 89 passed (89)`, `Tests 977 passed (977)`.

`shellcheck scripts/server-mode.test.sh` is clean and `gofmt -l` is clean. Local `golangci-lint` cannot type-check Go 1.27 (its export data is too old, `version 5 > 2`). This is a pre-existing tool mismatch, not something this change causes.

## Notes for F

- Follow A finding 1. `main_about.go` keeps its name and its body byte for byte, and gains only `//go:build !server`. The new `main_about_server.go` has `//go:build server` and `func installAboutMenu(*application.App, func()) {}`, with a one-line reason. `main_about_test.go` reads `main_about.go` by name.
- `docs/ui-walkthrough.md` must satisfy the content checks above. Any page it names as `/x.html` must exist as `frontend/x.html`. Prefer the plain recipe (bridge build, `pnpm --dir frontend build:dev`, `go build -tags server -o <tmp>/kai-server .`). Mention `wails3 task build:server` and why U does not use it (A finding 2). Tell U to choose a free port with `WAILS_SERVER_PORT`.
- The CI half of the check (`make check-server`) is yours. `scripts/server-mode.test.sh` also runs on Linux, where the desktop leg prints `skip`. You may call it from the Makefile or write a plain `go build -tags server -o /dev/null .` target. Either way, say in handoff-F whether it compiles on ubuntu.
- Remove `ci.yaml`, `scripts/ci-go.sh` and (A finding 6) `.npmrc`. Remove `NODE_OPTIONS` from `frontend/package.json` `test` and from `push.yml`, together with its comment line. Add the CHANGELOG skip line.
- Do not edit the test files or `scripts/server-mode.test.sh`. If a check looks wrong, send it back to T.

## Process note
`frontend/node_modules` was missing in this worktree. T installed it with `pnpm --dir frontend install --frozen-lockfile` (it is gitignored). The build-env/process-guard prefix for issue 247 worked this time.

## Ready for F
Confirmed: **RED is valid.** The suite fails only on the absent server-mode split (`main_about.go:20:22 undefined: application.DefaultApplicationMenu`) and on the absent walkthrough guide and its `AGENTS.md` link. Every other leg is green. The #221 test-side items are done and backed by before/after and mutation evidence. F may implement against these tests.
