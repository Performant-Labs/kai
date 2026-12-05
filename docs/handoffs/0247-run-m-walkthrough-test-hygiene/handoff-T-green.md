# Handoff-T-green: Phase 7 - Run M: walkthrough and test hygiene (#242, #221)

**Date:** 2026-12-05
**Branch:** issue-0247-walkthrough-test-hygiene (head 4f3aece)
**Issue:** #247 (stories #242, #221)
**Handoff-F reviewed:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-F.md
**Handoff-T-red:** docs/handoffs/0247-run-m-walkthrough-test-hygiene/handoff-T-red.md

## GREEN confirmation
`bash scripts/test-unit.sh` (the authoritative suite, with the run's build-env and process-guard prefix) -> **rc=0**.
- Go leg: 21 packages `ok`, including `internal/testsupport`, `internal/service`, `internal/engine`, `internal/doublecopy`, `internal/hotkey`, `internal/execkey`, `internal/translate`. `^FAIL` lines: 0. `fdopendir` lines: 0.
- `scripts/server-mode.test.sh`: `ok go build -tags server . compiles`, and `ok` for the guide's existence, its 17 content checks, the three page checks and the `AGENTS.md` link.
- Frontend: `Test Files 89 passed (89)`, `Tests 977 passed (977)` (unchanged `package.json` test script).
- Release, release-ask-ai, install-release (including `--from dmg installs`, which flaked once in F's run) and history-gaps script tests: PASS / PASS / PASS / PASSED.
- Afterwards `frontend/dist` is absent and `git status --short` is empty: the suite leaves nothing in the tree.

Behaviour, not implementation. The #242 compile test fails without F's split: T-red measured `main_about.go:20:22: undefined: application.DefaultApplicationMenu` on the unsplit code, and F's change is exactly the `//go:build !server` tag plus the stub. (A fresh overlay mutation was blocked by the shell safety check on its cleanup `rm`, so it was not re-run. The T-red measurement is the same failure on the same code.) The #221.1 helper mutation (no-op helper -> `watcher goroutines after the test ended = 2, want 0`) and the leak sweep's before/after were proven in T-red. F touched none of the test files.

## Tier 1 results
| Check | Command | Result |
|---|---|---|
| Authoritative suite | `bash scripts/test-unit.sh` | rc=0, PASS |
| Server build via Makefile | `make check-server` (placeholder dist, trap-removed) | rc=0, PASS |
| Server vet | `go vet -tags server .` | rc=0, PASS |
| Root package, desktop (A finding 7) | `go test -vet=off . -count=1` | `ok cnb.cool/dtapp/kai` (`main_about_test.go` unchanged), PASS |
| Linux server build, no cgo | `GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -tags server .` | rc=0, PASS |
| gofmt | `gofmt -l main_about.go main_about_server.go internal/testsupport` | clean, PASS |
| `-count=2` darwin tests | `go test -vet=off ./internal/service/ ./internal/doublecopy/ ./internal/engine/ ./internal/testsupport/ ./internal/hotkey/ -count=2` | all `ok`, PASS |
| testsupport `-count=3` | `go test -vet=off ./internal/testsupport/ -count=3` | ok, PASS |
| Test-only code not in the binary | `go list -e -deps [-tags server] . \| grep -c internal/testsupport` | 0 / 0, PASS |
| Orphaned CI files gone | `git ls-files .npmrc ci.yaml scripts/ci-go.sh`; `git grep ci.yaml\|ci-go.sh\|NODE_AUTH_TOKEN` outside handoffs/design docs | no files, no hits, PASS |
| Item 3 untouched | `git diff HEAD~1 HEAD --quiet -- frontend/package.json .github/workflows/push.yml` | unchanged, PASS |

F's reported commands were re-run and the results match F's (rc=0 suite, 21 Go packages, 89 files / 977 tests, `-count=2` ok, `make check-server` rc=0, 0 `testsupport` deps). The `dmg` flake F saw did not recur.

## Tier 2 results
- **Coverage per criterion:** every criterion has a backing test or a stated check (table below). PASS.
- **Test quality (`test-quality.md` section 7):** each test names one behavior and fails alone for the right reason. The tiers are the cheapest sufficient: a shell test for a build-tag compile (no Go test can see its own package's tag error), a Go unit test for the helper, an `go/ast` sweep for the "every opened service is closed" invariant, and a `go list` check for "not linked into the binary". The three testsupport tests do not duplicate each other. The doc checks are keyword checks (T-red hedge), so S still reads the guide for quality. The suite is proportionate: 3 Go tests, 1 shell script, 5 call-site edits, 3 isolation fixes. PASS, nothing to delete or merge.
- **Type safety / lint:** `gofmt` clean; `go vet -tags server .` rc=0. The stub's signature matches the desktop one, so `main.go` compiles under both tags. PASS.
- **Error handling / data integrity / security:** not applicable (no runtime path changed). The guide starts the server with `HOME` set to a temp dir and kills it, so it never touches the real `~/.kai`. PASS.
- **Migration safety:** no schema change. N/A.
- **API contract:** the guide's `POST /wails/runtime` and `kai:translate:result` claims match `internal/events/events.go` (evidence.md). PASS.
- **Playwright:** the project has no Playwright suite in this phase; `uiSurface: false`. N/A.
- **Evidence appendix:** F's `evidence.md` covers the unchanged-code facts the tests rely on (CI placeholder dist, apt packages, `HOME` data dir, `.kai.dev`, the result event, the builtin engine, `main_about_test.go` reading `main_about.go`). T's tests rely on nothing else outside the diff. No entries added.
- **CI placement:** `make check-server` runs in `make check` on ubuntu after `push.yml`'s placeholder dist step. The cgo Linux build could not run locally; CI's first run is the proof (F's known issue). Advisory, not a blocker.

## Acceptance criteria status
| Criterion | Status | Backed by |
|---|---|---|
| #242 `go build -tags server .` succeeds | PASS | `scripts/server-mode.test.sh`, `make check-server` |
| Desktop build and `main_about_test.go` unchanged | PASS | desktop-compile check, `go test .` |
| A check keeps it compiling (unit suite and CI) | PASS | `scripts/test-unit.sh` leg; `check-server` in `make check`; placement explained in handoff-F |
| No placeholder `frontend/dist` left in the tree | PASS | `frontend/dist` absent, `git status` empty |
| `docs/ui-walkthrough.md` content + `AGENTS.md` link | PASS | 20 doc/AGENTS checks `ok` |
| #221.1 shared helper, all sites close their services, not in the binary | PASS | `internal/testsupport` tests (3) |
| #221.2 `ci.yaml`, `scripts/ci-go.sh` removed (and `.npmrc`, A finding 6) | PASS | `git ls-files`, `git grep` |
| #221.3 `NODE_OPTIONS` | DEFERRED by the revised brief (b54d015); files unchanged; PR says `Refs #221` | diff check |
| #221.4 three darwin tests survive `-count=2` | PASS | `-count=2` run, all `ok` |
| CHANGELOG skip line | PASS | `[Unreleased]` has the `changelog-skip` line |

## Blocking issues
None.

## Advisory notes
- The `.npmrc` removal is not on the brief's In list. A recommended it (finding 6) and `git grep` finds no use of `@performant-labs`, `ci-controller` or `NODE_AUTH_TOKEN`. If the Claude runner's deps step reacts to `.npmrc` changes, watch the first run after this commit. It has not shown a reaction so far.
- The stub recipe in the guide is checked by reading and an HTTP 200 only. U must confirm that a stubbed result renders (the guide says so).
- The `server` build leg in the Makefile has no `ld: warning` filter, which is fine because warnings do not fail `go build`.
