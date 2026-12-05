# [Run M: walkthrough and test hygiene (#242, #221)](https://github.com/Performant-Labs/kai/issues/247)

Run M of epic #243 (wave 1, first in the queue). One pipeline run, one PR.

**Why first:** runs J (#244) and K (#245) change the UI. Once this run makes Wails server mode compile and documents how to serve it, their UI walkthrough stage can drive the real pages headlessly before merge (#138 records that every native input lane is blocked on macOS 27).

**Area:** `main_about.go` (build tags), the server-build check, `docs/ui-walkthrough.md`, the Go test files and CI files named in #221, `frontend/package.json` and `.github/workflows/push.yml`.

**Needs from the owner:** none.

**uiSurface:** false. This run serves the UI but changes no page.

## #242: Wails server mode compiles

Measured on master 548d681: `go vet -tags server .` (with the Swift bridge built and a `frontend/dist` present) fails on exactly one line:

    main_about.go:20:22: undefined: application.DefaultApplicationMenu

The v0.7.0 walkthrough patched only that line in a scratch copy. The server binary then served translate, history and settings over HTTP to headless Chromium, with real bindings, the event stream, History and Cancel.

Deliverables:
- **The server build compiles.** `go build -tags server .` succeeds. `installAboutMenu` (or just its menu part) moves behind build tags: the desktop file gets `//go:build !server`, and a server stub, `//go:build server`, is a no-op.
  - **Desktop builds keep their behaviour exactly.** The existing `main_about_test.go` still passes unchanged in the normal build.
  - If the stub needs a test, it gets one under the `server` tag.
- **A check keeps it compiling.**
  - Add a step that builds or vets the main package with `-tags server`.
  - It goes in `scripts/test-unit.sh` (the authoritative suite, macOS), and also in CI's `make check` if it compiles on the ubuntu runner. Say in the handoff which one you chose and why.
  - The main package embeds `all:frontend/dist`. The step builds the frontend first, or uses the same placeholder approach CI already uses for golangci-lint (`push.yml` around line 185). The step must not leave a placeholder `frontend/dist` in the tree.
- **`docs/ui-walkthrough.md`** says how U serves the UI:
  - how to build the server binary;
  - run it with `HOME` set to a fresh temp dir, so it never reads or writes `~/.kai`, and kill it afterwards;
  - which port it listens on and the page URLs (`/translate.html`, `/history.html`, `/settings.html`);
  - open them in headless Chromium only;
  - what a server build cannot exercise: global hotkeys, the pasteboard, the tray, native windows and window reactivation, and the System (Apple) engine outside an app bundle, which never answers;
  - how a walkthrough gets a result when no engine can succeed, and that each such step is marked "stubbed result" in the report.
  - Link it from `AGENTS.md` where `ui-walkthrough` and `uiSurface` are described (around lines 54 and 142). One sentence is enough.

## #221: test hygiene after run T

Each item is fixed, or closed with a reason in the handoff:
1. **Leaked settings services.** `internal/hotkey/manager_test.go` (around line 325) and `main_windowsize_test.go` (around lines 20, 71 and 83) close the settings service in `t.Cleanup`.
   - `closeSettingsOnCleanup` already exists twice: `internal/translate/settings_close_helper_test.go` and `internal/service/settings_close_helper_test.go`.
   - Adding two more copies would make four, so move it to one shared test-support package, for example `internal/testsupport`, and use it from all four places.
   - Test-only code must not end up in the production binary: a `_test.go`-only helper cannot be shared across packages, so use a small non-test package that only tests import.
2. **Orphaned CI files.** The root `ci.yaml` and `scripts/ci-go.sh` are referenced by nothing (checked: no hit in `.github`, `Makefile`, `Taskfile.yml` or `scripts`). Remove them.
3. **Redundant `NODE_OPTIONS=--no-experimental-webstorage`** in `frontend/package.json` (the `test` script) and `.github/workflows/push.yml` (around line 33). `frontend/vitest.setup.ts` already replaces Node's `localStorage`, and `CLAUDE.md` says the frontend tests need no `NODE_OPTIONS`. Remove both, then run the frontend tests on this Mac's Node to prove it.
4. **Darwin-native tests that fail under `-count>1` in one process:**
   - `internal/engine` `TestWarmTranslate_NeverPanics` (hangs on a real Apple call);
   - `internal/doublecopy` `TestBridgeRecordsOnlyPlainCmdC` (sees leftover real Cmd+C events);
   - `internal/service` `TestSetWindowNotRestorable...` (`objc.RegisterClass` already ran).

   Isolate each so it survives `go test -count=2` on its package, or make it skip on a repeat with a one-line reason. `scripts/test-unit.sh` keeps `-count=1`.

## Files

**In:**
- `main_about.go`, plus a new server-tagged stub;
- `scripts/test-unit.sh`, `Makefile` or `.github/workflows/push.yml` for the server-build check;
- `docs/ui-walkthrough.md`, and one line in `AGENTS.md`;
- `internal/hotkey/manager_test.go` and `main_windowsize_test.go`;
- the two `settings_close_helper_test.go` files and a new shared test-support package;
- the three darwin tests named above;
- `ci.yaml` and `scripts/ci-go.sh` (removed);
- `frontend/package.json`;
- `CHANGELOG.md` `[Unreleased]`: a skip line, since nothing changes for users;
- this run's handoff directory.

**Out:**
- `frontend/src/**` (runs J and K own it);
- `internal/translate/*.go` outside the close-helper test file (run K);
- `internal/engine/*.go` outside the one darwin test (run L owns the secrets wrapper).

Runs J, K and L run after this one, not in parallel, so there are no rebase dependencies.

## PR keywords

`Closes #242`, `Closes #221`, `Closes #247`, `Refs #243`, `Refs #138`.

## Stories
- [ ] #242 Wails server mode does not compile, which blocks headless UI walkthroughs (main_about.go)
- [ ] #221 Test hygiene after run T: leaked settings services, orphaned CI files, -count>1 darwin tests

Each story's own issue is the authority; its criteria are copied above.

## Source material read
- The v0.7.0 UI walkthrough report: server mode with one patched line served every page with real bindings.
