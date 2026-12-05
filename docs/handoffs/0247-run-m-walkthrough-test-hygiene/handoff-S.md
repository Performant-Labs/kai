# Handoff-S: Run M - walkthrough and test hygiene (#242, #221)

**Date:** 2026-12-05
**Branch:** issue-0247-walkthrough-test-hygiene (head 1d3aa11)
**Issue:** #247 (stories #242, #221)
**Handoff-T reviewed:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-T-red.md, handoff-T-green.md
**Handoff-A reviewed:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-A.md (plan review), handoff-A-dup.md (anti-duplication)
**Handoff-F reviewed:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-F.md (round 2)
**Operator-facing report:** not produced. `uiSurface: false`: this run serves the UI but changes no page, so there is no rendered output to diff.

## A precondition
Confirmed. A returned PASS on the plan (handoff-A.md, eight `warn` findings, all taken up by T and F) and PASS on the anti-duplication gate (handoff-A-dup.md, six `info` findings, nothing to fix).

## T precondition
Confirmed. handoff-T-green.md: "Blocking issues: None". The authoritative suite `bash scripts/test-unit.sh` exited 0.

## Visual-diff-tool precondition
Not applicable. The project has no visual surface in this run (`uiSurface: false`), so the browser and pixel-diff preconditions do not apply and no CANNOT-AUDIT condition arises.

## Preview / spec sanity check
The brief (the source of truth here) has no defect I can find. Its measured failure (`main_about.go:20:22: undefined: application.DefaultApplicationMenu`) reproduces in T-red's RED run. Its file lists, Out list and PR keywords do not contradict each other. Item 3 of #221 was deferred by an explicit brief revision (b54d015), with the reason recorded. No ADVISORY-HOLD.

## Visual diff results
Not applicable (no rendered output). Instead, S ran the rendered path the guide describes, at the compile level, and checked the guide's factual claims against the Wails source (see Spec compliance).

## What S ran itself
Every command ran with the run's build-env and process-guard prefix for issue 247, in the audited tree.

| Check | Command | Result |
|---|---|---|
| Server-mode script (server build, desktop build, 20 doc/AGENTS checks) | `bash scripts/server-mode.test.sh` | rc=0, 23 `ok`, 0 `FAIL`. `frontend/dist` absent afterwards. |
| Root package, desktop build | `go test -vet=off . -count=1` (placeholder dist, trap-removed) | `ok cnb.cool/dtapp/kai` |
| Server vet | `go vet -tags server .` | rc=0 |
| Darwin and helper tests survive a repeat | `go test -vet=off ./internal/{service,doublecopy,engine,testsupport,hotkey,execkey,translate}/ -count=2` | all `ok` |
| Engine test under the race detector | `go test -vet=off -race ./internal/engine/ -run TestWarmTranslate -count=2` | `ok` |
| gofmt | `gofmt -l` over every touched Go package and file | clean |
| Tree afterwards | `git status --short`; `ls frontend/dist` | empty; no such directory |
| Orphaned CI files and stale references | `git ls-files .npmrc ci.yaml scripts/ci-go.sh`; `git grep 'ci.yaml\|ci-go.sh\|ci-controller\|NODE_AUTH_TOKEN\|@performant-labs'` outside handoffs and design docs | no files, no hits |
| Out-list files | `git diff master...HEAD --name-only` filtered to `frontend/`, `internal/translate/`, `internal/engine/` | only `internal/engine/apple_darwin_test.go` and `internal/translate/settings_close_helper_test.go`, both named in the brief |
| Item 3 untouched | `frontend/package.json` still has `NODE_OPTIONS=--no-experimental-webstorage` in `test`; `push.yml` not in the diff | as the revised brief requires |
| Linux server build cgo surface (corroborates F's claim) | `GOOS=linux CGO_ENABLED=1 go list -e -tags server -deps` for packages with cgo | only Wails' `internal/assetserver/webview`, `internal/operatingsystem` and `pkg/events`. Their pkg-config set (glib-2.0, gobject-2.0, gio-unix-2.0, gtk4, webkitgtk-6.0, libsoup-3.0) comes from the `libgtk-4-dev` and `libwebkitgtk-6.0-dev` packages `push.yml` installs. |

S did not re-run the full suite (frontend 89 files / 977 tests, the four release/install/history script tests). T-green ran it to rc=0 on the same tree, no file changed since, and the code under test in those legs is untouched by this diff.

## Spec compliance

### #242: Wails server mode compiles
| Requirement | Compliant | Evidence |
|---|---|---|
| `go build -tags server .` succeeds | YES | `scripts/server-mode.test.sh` check 1, `go vet -tags server .` rc=0 |
| `installAboutMenu` moves behind build tags: desktop file `//go:build !server`, server stub `//go:build server`, no-op | YES | `main_about.go` gains only the `//go:build !server` line (diff is `+//go:build !server` and a blank line). New `main_about_server.go`: `//go:build server`, `func installAboutMenu(*application.App, func()) {}` with a one-line reason. It follows the repo's no-op stub pattern (A finding 1). `main.go` unchanged. |
| Desktop builds keep their behaviour; `main_about_test.go` passes unchanged | YES | `go test -vet=off . -count=1` ok; desktop build compiles; the test file is not in the diff |
| Stub test, if it needs one, under the `server` tag | YES (none needed) | The compile check is the stub's test (A finding 1). The stub has no runtime behaviour. |
| A check keeps it compiling; chosen location said in the handoff | YES | Both: T's `scripts/server-mode.test.sh` in `scripts/test-unit.sh` (macOS, authoritative), and `make check-server` as a prerequisite of `make check` (CI, ubuntu). handoff-F "Design decisions" gives the reason. The cgo surface check above supports the ubuntu claim. |
| Step builds frontend first or uses the placeholder; leaves no placeholder in the tree | YES | The script creates `frontend/dist/index.html` only when `frontend/dist` is absent and removes exactly that in an EXIT trap. `make check-server` relies on `push.yml`'s existing placeholder step, which runs before `make check`. S confirmed `frontend/dist` is absent after the run. |
| `docs/ui-walkthrough.md`: build recipe | YES | Swift bridge, `pnpm --dir frontend build:dev` (script exists, `frontend/package.json:9`), `go build -tags server -o "$tmpdir/kai-server" .`; binary goes to a temp dir. Names `wails3 task build:server`/`run:server` and gives the reason not to use them (A finding 2). |
| Run with `HOME` set to a fresh temp dir, kill afterwards | YES | `HOME="$tmpdir/home" WAILS_SERVER_PORT=... kai-server &`, then `kill "$server"; wait "$server"`, plus an instruction to kill on the failure path. The guide notes the dev build uses `~/.kai.dev` under `HOME` (matches `internal/buildinfo/buildinfo.go`). |
| Port and page URLs | YES | Default `localhost:8080`, `WAILS_SERVER_PORT`/`WAILS_SERVER_HOST` overrides: S read `wails v3.0.0-beta.24 pkg/application/application_server.go:69-84` and it matches. `/translate.html`, `/history.html`, `/settings.html` all exist as `frontend/*.html`. |
| Headless Chromium only | YES | "Open them in headless Chromium only ... Never open a visible browser on the operator's screen." |
| What a server build cannot exercise | YES | Hotkeys, pasteboard, tray and application menu, native windows and window reactivation, and the System (Apple) engine outside an app bundle (never answers). All five from the brief are named. |
| How a walkthrough gets a result when no engine can succeed; "stubbed result" marking | YES | Two routes (real key-free engine, or an injected `kai:translate:result` event) and the rule that each injected step is marked "stubbed result" with what was injected. S checked the recipe's facts against source: Events is object 3 (`messageprocessor.go`), `EventsEmit = 0`, `TranslateResult` carries `request_id` (`internal/model/model.go`), and the event name is in `internal/events/events.go` (evidence.md). |
| Link from `AGENTS.md` where `ui-walkthrough`/`uiSurface` are described, one sentence | YES | `AGENTS.md:145-146`, in the UI-gated phases paragraph (line 142). Line 54 is the phase-chain line, and one sentence at the paragraph that defines `uiSurface` meets "one sentence is enough". |

### #221: test hygiene
| Item | Compliant | Evidence |
|---|---|---|
| 1. Leaked settings services closed in `t.Cleanup`; one shared helper, used from all four named places; not in the production binary | YES | `internal/testsupport.CloseSettingsOnCleanup(t testing.TB, st *settings.Service)` keeps the #186 comment. `hotkey/manager_test.go`, `main_windowsize_test.go` (all three `NewService` calls, including `svc2`) call it directly. The two `settings_close_helper_test.go` files are one-line delegates, so run K's translate test files are untouched. Two more leaks A found (execkey `newSequenceController`, `activity_log_test.go`) are closed too. The non-test package imports only `internal/settings`. `TestTestsupportIsNotLinkedIntoTheBinary` and `go list -deps` show no `testsupport` in the desktop or server binary. |
| 2. Orphaned CI files removed | YES | `ci.yaml`, `scripts/ci-go.sh` removed, and `.npmrc` (see Scope check). No remaining reference. |
| 3. `NODE_OPTIONS` | DEFERRED by the revised brief, with the reason recorded (runner `deps-install-failed` on a `package.json` change; Kai has no root npm lockfile) | `frontend/package.json` and `push.yml` unchanged. PR must say `Refs #221`, not `Closes`. |
| 4. Three darwin tests survive `-count=2`, `scripts/test-unit.sh` keeps `-count=1` | YES | S ran `-count=2` on service, doublecopy, engine: all `ok`. `test-unit.sh` still `-count=1`. Each fix is local to its one test file and fits its measured cause: `objc.GetClass` before `RegisterClass` (real isolation); `KaiDoubleCopySuppress(0)` before the drain; the engine's warm-up entry points swapped for fakes and restored in `t.Cleanup`. |

### Other deliverables
- `CHANGELOG.md` `[Unreleased]`: `<!-- changelog-skip: #242 #221 #247 (...) -->`, in the existing convention. YES.
- Handoff directory: brief, evidence, A, T-red, F, T-green, A-dup, this handoff. YES.

## Quality audit
| Area | Result | Notes |
|---|---|---|
| API consistency | N/A | No endpoint or binding changed. |
| Error handling | PASS | The server stub cannot fail. `make check-server` is a plain `go build`, so a compile error fails `make check` (no `|| true`). `server-mode.test.sh` prints the compiler error and exits 1. |
| UI/UX match to spec | N/A | `uiSurface: false`. |
| Accessibility | N/A | |
| Architecture gate | PASS | A: PASS (plan) and PASS (anti-duplication). No quality finding conflicts with A. |
| Code organization | PASS | Whole-function build-tag split, as `internal/service/about_panel_other.go` does. `check-server` mirrors `check-cross`. One new test-only package, justified in writing. |
| Security | PASS | The guide starts the server on `localhost` with a temp `HOME`, so `~/.kai` is never read or written. It tells U to kill the server and to use a free port. No secret handled. |
| Performance | PASS | `make check` gains one compile (`-o /dev/null`). The unit suite gains one `go build` pair and a grep script. The repo-wide AST scan reads every `_test.go` once and finished within a normal `testsupport` run (about 1 s). |
| Visual regression | N/A | No rendered change. |
| Naming consistency | PASS | `main_about_server.go` (the repo's `_other`/variant file naming), `check-server` (kebab-case like `check-cross`), `internal/testsupport`, `docs/ui-walkthrough.md` (flat kebab-case docs). |
| Test quality (`testing/test-quality.md` section 7) | PASS | See below. No delete-or-merge finding. |
| Dead code / TODOs | PASS | None added. |

### Test-quality audit (section 7), per test
| Test | 1 Names a behaviour | 2 Fails alone, for the right reason | 3 Cheapest tier, no duplicate | 4 Behavioural |
|---|---|---|---|---|
| `TestCloseSettingsOnCleanupClosesTheServiceWhenTheTestEnds` | The helper closes the service when its test ends. | Yes. T-red replaced the helper by a no-op through an overlay and it failed with `watcher goroutines after the test ended = 2, want 0`. The temp dir belongs to the parent, so the watch loop cannot end by itself and hide a leak. | Unit, the cheapest. | Observes the effect (the watcher goroutine is gone), not the call. |
| `TestEverySettingsServiceATestOpensIsClosed` | The #221 done state: every function that opens a `settings.Service` registers a close. | Yes. Before the call-site edits it listed exactly the five leaking functions (T-red). Non-vacuity check included. | A source scan is the only guard that does not flake, because a leak shows up as a rare `fdopendir` cleanup failure. | Structural by nature, which is the accepted cost for an invariant with no deterministic runtime signal. See advisory 2. |
| `TestTestsupportIsNotLinkedIntoTheBinary` | The brief's rule that test-only code stays out of the binary. | Yes. It fails if any production file imports `testsupport`. Non-vacuity check included. | `go list` is the cheapest way to see a link graph. | The binary's real import graph, desktop and server tags. |
| `scripts/server-mode.test.sh` checks 1-2 (server and desktop compile) | The server build compiles (#242), and the desktop build still does. | Yes. T-red measured the exact `main_about.go:20:22` failure on the unsplit code. | A shell test is the only tier that can see a build-tag error in the main package. | Yes. |
| `scripts/server-mode.test.sh` check 3 (guide content, 17 `has` checks plus the page-exists loop, plus the `AGENTS.md` link) | Each `has` line pins one item of the brief's bullet list for the guide. | Yes. T-red showed they go red when an item is removed or a page does not exist. They pin presence of a topic, not the quality of the prose, so S read the guide (this handoff). | Presence checks on a document are cheap. | See advisory 3. |
| Edits to the three darwin tests and the five call sites | These are fixes to existing tests, not new tests. They change how the test is set up (closed service; reused class; closed suppress window; swapped warm-up entry points) and not what it asserts, except the engine addition below. | n/a | n/a | n/a |

Suite proportion: 3 Go tests, 1 shell script, 5 one-line call-site edits and 3 isolation fixes, for a change with two stories, a new package and a new build-tag seam. That is proportionate. Nothing is assertion-free, tautological, unreachable, a snapshot or coverage padding. No duplicate-signal pair: the three testsupport tests each have one cause, and the shell script's three groups are separate causes.

## Scope check
- **Delivered:** everything in the brief's In list, plus: `.npmrc` removal (A finding 6), two more closed leaks (execkey and `activity_log_test.go`, A finding 5), and the `docs/handoffs/decisions.md` journal entries. A recommended these, and the brief's own rule for #221 is "fixed, or closed with a reason". The `.npmrc` removal is the only change outside the brief's In list. Its comment names `ci-reusable.yml`, `ci-controller` and `ci.yaml`, all gone, and `git grep` finds no other user. Two further phases (t-green, a-dup) ran after the commit that removed it without a `deps-install-failed` stop.
- **Under-delivered:** #221 item 3, by explicit brief revision. `Refs #221` keeps the issue open.
- **Out list respected:** no `frontend/src/**`, no `internal/translate/*.go` or `internal/engine/*.go` outside the two test files the brief names.

## Verdict

PASS. Every acceptance criterion of #242 and #221 (items 1, 2 and 4) is met, item 3 is deferred as the revised brief says, the work is spec-compliant, and the quality gate is clean. Ready for O to commit.

## Advisory notes
Non-blocking. None needs an F or T cycle.

1. **The ubuntu leg of `make check-server` is not proven yet.** No Linux cgo toolchain exists on this Mac, so the cgo build could not run here. The evidence is strong: the no-cgo Linux server build compiles, and S listed the Linux server build's cgo packages. They need only the GTK4 and WebKitGTK 6.0 headers that `push.yml` installs, and the desktop Linux build of the same package already compiles in CI. The PR's first CI run is the real proof. If it fails, the `check-server` line is the one to look at, not the code.
2. **`TestEverySettingsServiceATestOpensIsClosed` is a source scan.** A test function that closes a service by calling `st.Close()` directly, instead of through `CloseSettingsOnCleanup`, is reported as a leak. The failure message says how to fix it, and a false positive is cheap. A reader of a failure should check that `Close` is really missing, not only the helper's name.
3. **The guide checks prove that a topic is mentioned, not that it is right.** For example, `kill` and `8080` match any occurrence. That is why S read the guide against the Wails source and `internal/events`. Whoever changes the guide later should keep reading it, not trust the green checks.
4. **The stub recipe in the guide is untested in a browser.** The guide's `kai:translate:result` emit recipe is verified by reading source and by an HTTP 200 on the Emit call. No headless page has rendered a stubbed result. The guide tells U to confirm that the stubbed text appears and otherwise to report the step as not exercised. The first walkthrough (run J or K) is the first real test of it.
5. **Engine test addition.** `TestWarmTranslate_NeverPanics` gained `if swiftbridge.Available() && calls != 1`. That is a call-count assertion on a fake, which section 2 calls a smell unless the effect cannot be seen another way. Here it cannot: the warm-up has no return value. It also keeps the with-dylib path covered after the real Apple call was replaced. Kept on that basis. It runs synchronously, so `-race` is clean (S ran it).
6. **For the PR (O).** Use `Closes #242`, `Refs #221` (not `Closes`), `Closes #247`, `Refs #243`, `Refs #138`, as the brief says. Mention the `.npmrc` removal in the PR body, because it is the one file outside the brief's In list.
