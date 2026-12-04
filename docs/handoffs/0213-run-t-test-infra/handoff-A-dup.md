# Handoff-A-dup: Phase 7 - Run T: test infrastructure (#135, #139, #186, #157)  (anti-duplication gate)

**Date:** 2026-12-04
**Branch:** issue-0213-run-t-test-infra
**Diff base:** ae19e1bcaa3d32d0fd7d7fcd84aa6cd4f184e3a3 (a: verdict PASS)   **Diff head:** 230c77076647cbd9873bbab47afff520dbdefc1c
**Reuse map:** none (no survey.md); A's reuse table in handoff-A.md findings 1, 4, 6, 7, 9
**Verdict:** PASS

## Summary
F and T extended the existing objects the plan named and built no parallel path. #186 adds `(*settings.Service).Close() error` in place (handoff-A finding 4). #139 converts three regex tests to mounted-component tests inside the same files, on the existing vitest config. #135 and #157 add no code, so there is nothing to duplicate.

## Findings
| # | Severity | File:line | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | pass | `internal/settings/service.go` (Close, watchLoop, configFileChanged, reload) | Extends `settings.Service` with the repo's `Close() error` idiom (configstore, historystore, logutil). No new type, package or dependency (fsnotify was already imported). The reload body moved into `reload()` unchanged, the `NewService` read block is untouched, and the watcher replaces `viper.WatchConfig` rather than sitting beside it (one watch path, not two). | none |
| 2 | pass | `frontend/vitest.config.ts` | Comment and formatting only. No second config, workspace or devDependency, as finding 1 required. | none |
| 3 | pass | `frontend/src/components/translateWindowGear.test.ts`, `utils/langLearn.test.ts`, `i18n/defaultLang.test.ts` | Converted in place, per-file `vi.hoisted` + `vi.mock` + `mount`/`unmount`, the same pattern as `translateWindowPinDefault.test.ts`. No shared mount helper. The Settings-close re-pin regex block was deleted rather than re-tested. | none |
| 4 | warn | `internal/service/settings_close_helper_test.go:1`, `internal/translate/settings_close_helper_test.go:1` | The two helpers `closeSettingsOnCleanup` are byte-identical, and `internal/settings/service_close_test.go` has its own `closeOnCleanup`. A Go `_test.go` helper cannot be shared across packages without a non-test support package, and the repo has none, so this is defensible. Each is 8 lines and the idiom itself is just `t.Cleanup(func() { _ = svc.Close() })`. The only cost is three copies if the idiom changes. | Leave. If a fourth package needs it (hotkey and main_* in run E), open a follow-up on a shared test-support package rather than a fourth copy. |
| 5 | warn | handoff-F "Deviations" | When the watcher cannot be created, the service now logs and runs without hot reload (viper called `os.Exit(1)`). This is a deliberate, documented behaviour change, not duplication, and is in line with how `Watcher.Add` failure was already handled. | none; S may note it. |

No scope drift: the diff touches nothing under `scripts/`, `docs/releasing.md`, `docs/release-checklist.md`, `.github/`, `Makefile`, `main*.go`, `internal/hotkey`, or the orphaned `ci.yaml`. That keeps clear of runs D and E, as handoff-A findings 5, 7 and 10 required. No parallel `ci.yaml` or google-endpoint test was added for #135 (finding 6), and no VM script for #157 (finding 8).

## Notes for F
None (PASS).
