# Handoff-T-red: Phase 4 - Run T: test infrastructure (#135, #139, #186, #157)

**Date:** 2026-12-04
**Branch:** issue-0213-run-t-test-infra
**Brief / wireframe reviewed:** docs/handoffs/0213-run-t-test-infra/brief.md, docs/handoffs/0213-run-t-test-infra/handoff-A.md (no wireframe; no UI surface is changed)

## A precondition
Confirmed: A returned **PASS** on the plan (Phase 3). This RED follows A's extend-vs-new findings 1-7 and 9. Findings 8 and 10 asked O to decide about #157. No O decision was recorded (no issue comments, no decisions.md entry), so T took the safe default described under #157 below.

## Scope per story (what this RED covers and why)

| Story | In this RED | Why |
|---|---|---|
| #186 | **Yes: the RED that F implements against.** | Needs a production `settings.Service.Close()` (A finding 4). |
| #139 | **Yes, test-only conversions, done by T in full.** | The harness already exists (A finding 1). Converting the tests is test authorship, so F has nothing to implement. These tests pass now; the evidence that they are valid is the mutation check below, not a RED. |
| #135 | **No new tests: (a), (b) and (d) are already satisfied.** | Delivered by `1b1a951` (A finding 6). A RED test would pass before any change, so it would not be a valid RED. Evidence is below. (c) is a hand check plus a repo-admin setting (A finding 7), so the PR uses `Refs #135`. |
| #157 | **No tests; out of this run's implementation.** | Its AC1 is "a written spike result first … If it cannot, say so and stop". The issue body says "Not started … do not begin until told". The owner prerequisite (a macOS 27 guest VM) is not met: A found `prlctl list -a` empty. A hermetic test suite for `release-smoke-vm.sh` would commit the script's shape (the Accessibility grant, the Translation step) before the spike has shown that any of it works, which A finding 8 says not to do. Safe default: F does not build the script in this run, and the PR uses `Refs #157`. O can override this and send T back to author the finding-9 hermetic suite. |

## Tests authored

### #186: Service.Close (Go, unit tier, `internal/settings`)

New file `internal/settings/service_close_test.go`:

| Test | Behaviour pinned | Tier / why |
|---|---|---|
| `TestServiceCloseReleasesWatcher` | After `Close` returns, the watcher goroutines that `NewService` started are gone: the count returns to its baseline within 1 s. An edit to `settings.json` after `Close` no longer reaches the service: `font_size` stays unchanged 1.2 s later, which is longer than the 500 ms debounce. The test first checks that the goroutine probe sees the running watcher at all, so the check after `Close` cannot pass vacuously. | Unit. This is the only tier that can see the goroutine and fd lifetime. The goroutine probe counts stacks in `fsnotify`, `spf13/viper` or `kai/internal/settings.`, so it works with viper's watcher or with F's own fsnotify loop. |
| `TestServiceCloseCancelsPendingReload` | A reload that is still waiting out its debounce when `Close` is called never runs: `OnChange` is not called and the config is not changed. | Unit. |
| `TestServiceCloseTwiceIsSafe` | A second `Close` is a no-op that returns nil. | Unit. A guard: it fails only if `Close` panics or errors on a second call, for example a channel closed twice. It passes against a no-op stub, by design. |

These tests are not counted as new tests, but they now close what they open, which is the issue's "Done when": every `NewService` in the `internal/settings` tests goes through `newTestService(t, dir)` or `closeOnCleanup(t, svc)`. Both register `t.Cleanup(Close)` after `t.TempDir()`, so the cleanups run last-in first-out and the service is closed before `RemoveAll`. That includes the cited `TestSavedCnbUpdaterSourceMigratesOnLoad`, for `svc` and `svc2` in every loop iteration (A finding 5, "required").

The same close-on-cleanup is in **`internal/translate` and `internal/service`** (19 `settings.NewService` call sites, through `closeSettingsOnCleanup` in a new `settings_close_helper_test.go` per package). A had marked this "optional, if O agrees". T took it because of evidence: the first full-suite RED run hit the #186 failure mode in `internal/translate`, a package this change had not touched yet:

```
--- FAIL: TestCorrectSourceGuardsTheOutput (0.15s)
    testing.go:1619: TempDir RemoveAll cleanup: readdirnames /var/folders/.../TestCorrectSourceGuardsTheOutput3009625881/013: fdopendir 013: bad file descriptor
```

"The full suite passes repeatedly" cannot hold while that package leaks too. **Not touched (run E's area, A finding 5):** `internal/hotkey/manager_test.go` (1 call site) and `main_windowsize_test.go` (3). The latter is in the root package, which `scripts/test-unit.sh` does not run. These are a follow-up for run E or a later change.

**Why an interface assertion instead of `svc.Close()`:** every helper reaches `Close` through `any(svc).(interface{ Close() error })`. That way the packages still compile before F adds the method, and the tests fail on an assertion message instead of a build error. In Phase 6, once `Close` exists, T will replace the assertion with direct `svc.Close()` calls (a one-line change in each of the three helpers).

### #139: source-contract tests converted to mounted components (vitest + jsdom, existing harness)

Each test was converted in place in the same file, following the existing per-file pattern: `vi.hoisted` state, `vi.mock('@wailsio/runtime')` and the `@bindings` wrappers, `mount`, `flushSync`/`advanceTimersByTimeAsync`, `unmount`. There is no new config, devDependency or shared helper (A finding 1).

| File | Before (regex over source) | Now (rendered component) |
|---|---|---|
| `frontend/src/components/translateWindowGear.test.ts` | Regex over the gear `<button>` markup and the `EventWindowClosing` handler. | Mounts `TranslateWindow`. Exactly one button has `aria-label` "Settings", and its `title` is `settingsHint`. **Clicking it calls `ShowSettings` once and emits no event.** It renders with the `u-icon-btn`/`u-no-drag` classes, without `--sm`, and with a 16 px svg. The en/zh label check is kept (data, not regex). **Deleted:** the regex block `translate window pin after Settings closes`, which duplicated the mounted #113 AC7 test in `translateWindowPinDefault.test.ts` (A finding 2(i)). |
| `frontend/src/utils/langLearn.test.ts` | The `learnFromSelection` helper tests (kept), plus a regex wiring contract over two `.svelte` sources. | The helper tests are kept. The new `language select wiring, mounted` block covers two cases. (1) **TranslateWindow:** mounting teaches nothing; picking From `es-MX`, then To `de`, calls `Learn` with exactly `[['es-MX'], ['de']]`. (2) **ScreenshotWindow:** an OCR event renders the language bar; loading the saved defaults teaches nothing; each select teaches its pick exactly once; **swap** changes both selects and teaches nothing. TranslateWindow's "swap never teaches" is already pinned on the mounted window in `mountedSourceSwitch.test.ts:172`, so it is not repeated. |
| `frontend/src/i18n/defaultLang.test.ts` | Regex for `$state<ResolvedLang>(Lang.ENUS)` and `writable<ResolvedLang>(Lang.ENUS)`. | Imports the real `index.svelte.ts`, compiled by the svelte plugin. `t('titlebar.settings')` is the English string before any `setLocale`, and `get(locale) === 'en-US'`. |

`frontend/vitest.config.ts`: the header comment, stale since the plugin was added (A note), now describes the render harness and the "mount, don't regex" rule. Prettier also re-wrapped the `resolve:` line. There is no functional change.

**Conversion boundary, for S to audit against (A finding 3):** this run converts **the three tests the issue names**. Left alone on purpose, because no render can replace them: the CSS sweeps (`toastCss`, `tooltipCss`, the CSS parts of `flatResultPane`, `paneHeaderTooltips` and `engineSelectProportion`), the i18n key coverage (`i18n/keys.test.ts`), the removal sweeps (`identityResult.test.ts`, `detectedSourceNote.test.ts`, `noTimeLimit.test.ts`), and the cross-file Go↔TS constant checks (`stores/fontSize.test.ts`, `stores/prepaintTheme.test.ts`, `utils/translateProgress.test.ts`).

Not converted in this run, but **candidates** for runtime-behaviour regexes that a mounted test could replace (T has not classified them assertion by assertion): `copyKeyFailedToast`, `backTranslationWiring`, `sourceUndo`, `sessionRetention`, `translateShortcut`, `resultPaneSettle`, `swapWindow`, `realTextPanes`, `restoredNotFailed`, `failureSurfacing`, `contextChatWiring`, `autoSourceSwitch`, `settingsShortcutWiring`, `screenshotRecaptureTooltip`. Most of them read `TranslateWindow.svelte`, which run A (#129/#132/#133/#170/#168) is rewriting at the same time. Converting them here would collide with that run, which is the reason for this boundary. **For O:** decide between `Closes #139`, with these files filed as a follow-up issue, and `Refs #139`.

### #135: already satisfied, no new tests (A finding 6)

- (a) The widened Go command is `scripts/test-unit.sh:6`, `go test -vet=off ./internal/... ./pkg/... -count=1`, and the same command is in `Makefile` `test-go`. This run's suite printed `ok  cnb.cool/dtapp/kai/pkg/wails-updater-providers 0.052s`.
- (b) `frontend/package.json` `"test": "NODE_OPTIONS=--no-experimental-webstorage vitest --run"`. `pnpm --dir frontend test` → `Test Files 82 passed (82)`, `Tests 891 passed (891)`.
- (c) The live PR check is PushRequest (`.github/workflows/push.yml`, `make check`, whose `check:` target includes `test-go test-frontend`). Making it a required check and running a trial PR red/green are a repo-admin setting and a hand check, outside code. → `Refs #135`.
- (d) `internal/engine/google_endpoint_test.go` (a loopback `httptest.Server` and a gtx fixture): `TestGoogleHonorsConfiguredEndpoint`, `TestGoogleEmptyEndpointFallsBackToDefault` and `TestGoogleEndpointOverrideAndDetectedLang` all PASS.

## RED confirmation

**Command (the authoritative suite):** `bash scripts/test-unit.sh` → exit 1, stopping in the Go leg (`set -euo pipefail`). Package results: 3 `FAIL` (`internal/settings`, `internal/translate`, `internal/service`) and 17 `ok`. **Every** failure message in the log is the missing `Close`, with no other cause:

```
 107  service_close_test.go:53: Close: settings.Service has no Close() error method (#186)      <- settings cleanups
  85  settings_close_helper_test.go:19: Close: settings.Service has no Close() error method (#186)  <- translate + service cleanups
   1  service_close_test.go:114: Close: settings.Service has no Close() error method (#186)
   1  service_close_test.go:160: Close: settings.Service has no Close() error method (#186)
   1  service_close_test.go:184: first Close: settings.Service has no Close() error method (#186)
```

(The other `_test.go:` lines in the log are `t.Log` output that `correct_real_darwin_test.go` prints because that test fails in its cleanup.) `grep -c fdopendir` on this run's log returns 0.

`go test -vet=off ./internal/settings/ -count=1 -run TestServiceClose -v`:

```
--- FAIL: TestServiceCloseReleasesWatcher (0.02s)      service_close_test.go:114: Close: settings.Service has no Close() error method (#186)
--- FAIL: TestServiceCloseCancelsPendingReload (0.16s) service_close_test.go:160: Close: settings.Service has no Close() error method (#186)
--- FAIL: TestServiceCloseTwiceIsSafe (0.01s)          service_close_test.go:184: first Close: settings.Service has no Close() error method (#186)
```

`TestServiceCloseReleasesWatcher` reaches line 114. That means its sanity check passed: the probe sees the running viper watcher.

**The behavioural assertions are not vacuous.** In a throwaway copy of the module (in the scratchpad, since removed), T added a stub `func (s *Service) Close() error { return nil }` and re-ran:

```
TestServiceCloseReleasesWatcher:     watcher goroutines after Close = 3, want 0 (the baseline before NewService)
                                     font_size after an edit made once the service was closed = 180, want 120 (unchanged)
TestServiceCloseCancelsPendingReload: OnChange was called after Close
                                     font_size after Close = 180, want 120: a reload pending at Close still ran
TestServiceCloseTwiceIsSafe:         PASS (guard, as intended)
```

So a `Close` that exists but does nothing still fails, and F has to actually stop the watcher and the debounce.

**#139 mutation check (the evidence for converted tests that pass at once).** Each mutation was applied to a separate scratch copy of `frontend/` (node_modules symlinked; the worktree was untouched; the copies were removed afterwards):

| Mutation | Result |
|---|---|
| m1: the gear `onclick` does nothing | FAIL `a click opens Settings through ShowSettings…`: expected 1 call, got 0 |
| m2: TranslateWindow `onLangPicked` stops teaching | FAIL TranslateWindow wiring: `expected [] to deeply equal [ [ 'es-MX' ] ]` |
| m3: ScreenshotWindow `swapLangs` teaches | FAIL ScreenshotWindow wiring: expected 2 calls, got 3 |
| m4: ScreenshotWindow From select stops teaching | FAIL: `expected [] to deeply equal [ [ 'es-MX' ] ]` |
| m6: `writable<ResolvedLang>(Lang.ZHCN)` | FAIL both defaultLang tests (`'设置'` vs `'Settings'`; `'zh-CN'` vs `'en-US'`) |
| m7: ScreenshotWindow `loadDefaults` teaches | FAIL: `expected "vi.fn()" to not be called at all` |
| m5: runes initialiser `$state(Lang.ZHCN)` only | **Survives, as an equivalent mutant.** The store's subscription re-syncs the runes state to the store's `en-US` when the module is imported, so the user-visible language does not change. The old regex pinned a detail that cannot be observed. The test title now names what it observes ("t() renders English before any language is set"). |

The converted files pass as-is: `pnpm exec vitest --run` on the three files → `Tests 10 passed (10)`. The full frontend leg → `82 files / 891 tests passed`. `pnpm --dir frontend run tsc` is clean.

## Notes for F (#186 contract, from A finding 4)

- Add `func (s *Service) Close() error` to `internal/settings/service.go`. It returns only after the watch goroutine has exited and the fsnotify watcher is closed. It stops a pending debounce timer, and the reload body must not run after `Close`. A second call returns nil.
- `startWatching` owns its fsnotify watcher instead of `viper.WatchConfig` (viper's watcher has no stop). Keep today's behaviour: watch the directory, react to Write/Create of `settings.json`, keep the `saving` guard, the 500 ms debounce and the existing re-read block. The existing `TestFontSizeHotReload` and `TestTranslateWindowOnTopHotReload` are the positive control, and they must stay green. Note that viper's own handler re-reads the file (`ReadInConfig`) before calling `OnConfigChange`, so F's loop has to do that read itself.
- fsnotify v1.10.1's kqueue `Close()` does not wait for its reader goroutine. It closes `Events` when that goroutine exits, so a loop that ranges until `Events` is closed and is waited on by `Close` meets `TestServiceCloseReleasesWatcher`. The test polls up to 1 s for the reader's deferred fd closes.
- F writes no tests. If a test looks wrong, route it back to T.

## Process note

The PreToolUse hook rejected the build-env/process-guard prefix that the task named for issue 213. It said this session belongs to run 210 (`issue-0210-run-d-release-path`) and offered "this run's prefix, or none". T ran its commands with no prefix, as the hook allows. The plugin guards them anyway, and the build-env variables (Cargo target dir, sccache, Playwright artifact dirs) play no part in `go test` or vitest. **For O:** the session-to-run attribution looks wrong and is worth checking before F's phase. Also, `frontend/node_modules` was missing in this worktree, and T installed it with `pnpm --dir frontend install --frozen-lockfile` (gitignored).

## Ready for F
Confirmed: **RED is valid.** Every failing test fails on the absent `settings.Service.Close()` (#186). A no-op `Close` still fails the behavioural assertions. F may implement against these tests. #139's conversions are done by T and verified by mutation. #135 (a), (b) and (d) are already satisfied, and (c) is a hand check (`Refs #135`). #157 is not implemented in this run (`Refs #157`), pending the owner's VM and the spike.
