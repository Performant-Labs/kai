# Handoff-F: Phase 5 (round 2) - Run M: walkthrough and test hygiene (#242, #221)

**Date:** 2026-12-05
**Branch:** issue-0247-walkthrough-test-hygiene (head b54d015)
**Issue:** #247 (stories #242, #221)

## Why there is a round 2
The first F attempt also did #221 item 3. It removed `NODE_OPTIONS` from `frontend/package.json` and from `push.yml`. Because `package.json` changed, the Claude runner's deps-ensure step ran `npm ci` against a root npm lockfile that Kai does not have, and the run stopped with `deps-install-failed`. The brief was then revised (b54d015) to defer item 3. In this round:
- `frontend/package.json` and `.github/workflows/push.yml` are byte-identical to HEAD (`git diff HEAD --quiet` on both: clean). The `NODE_OPTIONS=--no-experimental-webstorage` test script and the job-level `NODE_OPTIONS` env stay as on master.
- The rest of the first attempt's production and docs work is kept unchanged, because it already matches the revised brief.
- This phase's `decisions.md` entry (not yet committed) is corrected so it no longer claims the `NODE_OPTIONS` removal.

## What was done
- `main_about.go`: gains only `//go:build !server`. The body is unchanged byte for byte (A finding 1).
- `main_about_server.go` (new): `//go:build server`, a no-op `installAboutMenu(*application.App, func()) {}` with a one-line reason. Server builds have no application menu and do not define `application.DefaultApplicationMenu` (#242).
- `Makefile`: new `check-server` target (`go build -tags server -o /dev/null .`) in the `check-cross` style. It is in `.PHONY` and is a prerequisite of `check`, so CI's `make check` on ubuntu runs it (A finding 3).
- `docs/ui-walkthrough.md` (new): how U serves the UI. It covers:
  - the build recipe, and why U does not use `wails3 task build:server`/`run:server`;
  - running the server with `HOME` set to a temp dir plus `WAILS_SERVER_PORT`, and `kill`ing it afterwards;
  - the default port 8080 and the three page URLs, opened in headless Chromium only;
  - what server mode cannot exercise;
  - how to get a result when no engine can succeed, marked "stubbed result".
- `AGENTS.md`: one sentence in "UI-gated phases" that links the guide.
- `ci.yaml`, `scripts/ci-go.sh`, `.npmrc`: removed (`git rm`), with `.npmrc` per A finding 6. `git grep` for `ci.yaml`, `ci-go.sh`, `ci-controller`, `NODE_AUTH_TOKEN` and the root `.npmrc` finds nothing outside handoffs and design notes.
- `CHANGELOG.md` `[Unreleased]`: a `<!-- changelog-skip: #242 #221 #247 … -->` line.
- `docs/handoffs/decisions.md`: the F entry, updated for round 2.

## Design decisions
- **The whole function is split by tag, not only its menu part.** This follows A finding 1 and the repo's no-op stub pattern (`internal/service/about_panel_other.go`). `main.go` is unchanged and calls `installAboutMenu` in both builds.
- **Where the server-build check runs: both places.** T's `scripts/server-mode.test.sh` runs in `scripts/test-unit.sh` (macOS, the authoritative suite). I added `make check-server` to CI's `make check` because the build compiles on the ubuntu runner:
  - `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -tags server .` succeeds on this Mac.
  - With cgo, the Linux server build adds only Wails' own cgo packages (`internal/assetserver/webview`, `internal/operatingsystem`, `pkg/events`). Their `gtk4`/`webkitgtk-6.0` headers are already installed by `push.yml` (see evidence.md).
  - The desktop Linux build of the same package already compiles in CI through golangci-lint and `go fix`, and it is a superset of the server build.
  - CI's existing placeholder `frontend/dist` step runs before `make check`. The target needs no placeholder logic and leaves nothing in the tree.
  - It is a plain `go build`. A compile error fails `make check`, because the target has no `grep … || true` pipe as in `check-cross`.
- **The guide gives the plain recipe, not the Taskfile tasks.** One paragraph says why (A finding 2): those tasks regenerate bindings, run `go mod tidy`, need `wails3` and write to `bin/` in the tree, and `run:server` uses the real `HOME`.
- **The guide's stubbed result.** Results reach the translate page as the `kai:translate:result` event over `/wails/events`, not as the `TranslateMulti` return value. So the guide has the walkthrough emit that event through the Wails runtime's Events.Emit (`POST /wails/runtime`, object 3, method 0), carrying the intercepted `request_id`. The guide tells U to confirm that the stubbed text appears, and otherwise to report the step as not exercised.
- **#221 item 3 is deferred, per the revised brief.** It is not done in this round. T-red already proved the removal safe (89 files / 977 tests with no `NODE_OPTIONS` on Node v26.13.0). The PR uses `Refs #221`, not `Closes`.

## Reuse / extend-vs-new
- `installAboutMenu` is extended in place by build tag, and the stub follows the existing pattern. It is not a parallel path.
- The server-build check reuses T's `scripts/server-mode.test.sh` for the unit suite and the `check-cross` Makefile pattern for CI.
- `docs/ui-walkthrough.md` is a new doc, as the brief requires. It points to the existing Taskfile tasks instead of quietly duplicating them.
- `internal/testsupport` belongs to T (the brief justifies it). F did not touch it.

## Architecture notes for A
- There is a new build-tag seam in the root `main` package: `server` vs `!server` for `installAboutMenu`. The signature is the same and the dependency direction does not change.
- `make check` gains a prerequisite, `check-server`.
- There are no new dependencies and no contract changes. Round 2 leaves the CI job `env:` and the frontend `test` script as they are on master.
- `go list -e -deps .`, with no tags and with `-tags server`, lists no `internal/testsupport` (0 hits each).

## Deviations from spec / wireframe
None. For the check's location, the brief asks me to "say in the handoff which one you chose and why". I chose both; see Design decisions.

## Tier 1 self-check (incl. tests now GREEN)
Every command ran with the build-env and process-guard prefix for issue 247, in round 2, on the tree described above.

Authoritative suite, `bash scripts/test-unit.sh` → **rc=0**:
```
go ok: 21  FAIL lines: 0  fdopendir: 0  doc/server ok: 23
  (ok go build -tags server . compiles / ok go build . (desktop) compiles /
   ok docs/ui-walkthrough.md exists + 20 content/page checks / ok AGENTS.md links docs/ui-walkthrough.md)
 Test Files  89 passed (89)
      Tests  977 passed (977)        <- unchanged package.json test script
PASS / PASS / PASS / PASSED          <- release, release-ask-ai, install-release, history-gaps script tests
```
The first round-2 suite run had one failure: `FAIL --from dmg installs` / `FAIL ... and the image is unmounted again` in `scripts/install-release.test.sh`. This run does not touch that script or what it tests (`git diff HEAD -- scripts/` shows only the `ci-go.sh` deletion). Run alone right after, it gave `ok --from dmg installs`, `PASS`, rc=0. The full suite then passed with rc=0, as above. It was a one-off `hdiutil` mount flake.

Extra checks (with a placeholder `frontend/dist` that an EXIT trap removed; `frontend/dist` is absent afterwards):
```
make check-server                                              -> rc=0 (only ld: warning lines)
go vet -tags server .                                          -> rc=0
go test -vet=off . -count=1                                    -> ok cnb.cool/dtapp/kai (main_about_test.go unchanged)
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -tags server .  -> rc=0
go list -e -deps [-tags server] . | grep -c internal/testsupport -> 0 / 0
gofmt -l main_about.go main_about_server.go                    -> clean
go test -vet=off ./internal/service/ ./internal/doublecopy/ ./internal/engine/ -count=2 -> ok / ok / ok (rc=0)
git grep ci.yaml|ci-go.sh|ci-controller|NODE_AUTH_TOKEN|.npmrc (outside docs/handoffs, docs/design*) -> no hits
git diff HEAD --quiet -- frontend/package.json .github/workflows/push.yml -> clean
```

Live server smoke, from round 1. The production code and the guide are unchanged since then, so it was not repeated. Following the guide: the bridge build, then `pnpm --dir frontend build:dev`, then `go build -tags server -o <scratch>/kai-server .`, then `HOME=<scratch>/home WAILS_SERVER_PORT=18247 kai-server &`:
```
200 /health   200 /translate.html   200 /history.html   200 /settings.html   200 /wails/runtime.js
POST /wails/runtime {object:3, method:0, args:{name:"kai:probe"}} -> false [200]
kill -> rc 0, "Server stopped"; temp HOME holds only .kai.dev/{data,logs,settings.json}
```

## Evidence appendix
`docs/handoffs/0247-run-m-walkthrough-test-hygiene/evidence.md`. It covers:
- the CI placeholder dist and the apt packages behind the ubuntu `check-server`;
- the `HOME` data directory and the `.kai.dev` name;
- the result event the stub uses;
- the Apple builtin engine;
- `main_about_test.go` reading `main_about.go` by name.

## Tests that look wrong (for T)
None. T-red's row for #221.3 ("Remove `NODE_OPTIONS` … checked at GREEN by grep") no longer applies, because the revised brief defers that item. T should not check its removal at GREEN. No test file pins it.

## Known issues
- **#221 item 3 (`NODE_OPTIONS`) is deferred by the brief, not done.** #221 stays open for it (`Refs #221`).
- The cgo Linux build of `check-server` could not run on this Mac, which has no Linux cgo toolchain. It is inferred from the `CGO_ENABLED=0` Linux build and from the cgo package list, whose headers CI installs. The PR's first CI run is the real proof.
- The guide's stub recipe (emit `kai:translate:result`) is checked only by code reading plus an HTTP 200 on the Emit call. No browser has rendered a stubbed result yet, and the guide tells U to confirm it first.
- The guide's claim that Google's key-free endpoint "can" give a real result once enabled comes from code reading (`internal/engine/google.go`). It was not exercised.

## Files changed
- `main_about.go`
- `main_about_server.go` (new)
- `Makefile`
- `docs/ui-walkthrough.md` (new)
- `AGENTS.md`
- `CHANGELOG.md`
- `ci.yaml` (deleted)
- `scripts/ci-go.sh` (deleted)
- `.npmrc` (deleted)
- `docs/handoffs/decisions.md` (F entry)
