# Handoff-A-dup: Run M (#247) - walkthrough and test hygiene (#242, #221)  (anti-duplication gate)

**Date:** 2026-12-05
**Branch:** issue-0247-walkthrough-test-hygiene
**Diff base:** a46d00f (brief commit; master 548d681)   **Diff head:** 7102a3b
**Reuse map:** none (no survey.md; A's own reuse analysis in handoff-A.md)
**Verdict:** PASS

## Summary
PASS. F extended the existing objects rather than building parallel paths. `installAboutMenu` is split by build tag in place, following the repo's no-op stub pattern. The server-build check reuses the `check-cross` Makefile pattern and T's `scripts/server-mode.test.sh`, which `scripts/test-unit.sh` runs. The only new non-test object, `internal/testsupport`, is justified in writing by the brief and by handoff-A finding 4.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | info | `main_about.go`, `main_about_server.go` | `main_about.go` gains only `//go:build !server`; its body is unchanged, so `main_about_test.go`, which reads the file by name, still works. The stub has the same signature as the desktop function and a one-line reason, like `internal/service/about_panel_other.go`. `main.go` is untouched. | none |
| 2 | info | `Makefile` (`check-server`) | A compile-only target in the `check-cross` style, added to `.PHONY` and `check`. No new `push.yml` step and no `wails3 task` call. | none |
| 3 | info | `internal/testsupport/settings.go` and the two `settings_close_helper_test.go` files | One shared helper. The package-local `closeSettingsOnCleanup` copies in service and translate are one-line delegates, so run K's translate files are not edited. hotkey, `main_windowsize_test.go`, execkey and `activity_log_test.go` call the shared helper directly. No non-test file imports `testsupport`. The package imports only `internal/settings`, so there is no cycle risk. | none |
| 4 | info | darwin tests (engine, doublecopy, service) | Each fix is local to its one test file and has a different cause: engine swaps the bridge warm-up entry points, doublecopy resets the suppress window, service reuses the registered ObjC class. No skip guard is duplicated across packages, so nothing needs hoisting into `testsupport`. | none |
| 5 | info | `docs/ui-walkthrough.md`, `AGENTS.md` | A new doc as the brief requires. It names the existing Taskfile tasks and says why they are not used. `AGENTS.md` gets one linking sentence. | none |
| 6 | info | deletions (`ci.yaml`, `scripts/ci-go.sh`, `.npmrc`) | Orphaned files removed, as the brief and handoff-A finding 6 call for. No drive-by edits to shared files: `frontend/package.json` and `push.yml` are untouched (item 3 deferred), and `frontend/src`, `internal/translate/*.go` (non-test) and `internal/engine/*.go` (non-test) are untouched. | none |

No duplication; extension is clean. No architectural drift from rework.

## Notes for F
None required (PASS).
