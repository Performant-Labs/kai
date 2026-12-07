# [Run N: render tests (#139)](https://github.com/Performant-Labs/kai/issues/248)

Run N of epic #243 (wave 2). One pipeline run, one PR. Wave 1 is merged: runs M (#249), J (#250), K (#251) and L (#252). J and K changed `HistoryList.svelte`, `TranslateWindow.svelte` and `ScreenshotWindow.svelte`, so this run starts from master after them.

**Area:** the frontend tests under `frontend/src` that read source files from disk and regex-match them, and any shared test helper this run adds. Test files only, plus at most one shared helper module and `CHANGELOG.md`.

**Needs from the owner:** none.

**uiSurface:** false. No component, style or behaviour changes. The run rewrites tests; production `.svelte` and `.ts` files are not edited, except as stated under "A bug found" below.

## Background (#139)

Many component tests read a `.svelte` file with `readFileSync` and regex its text. Such a test passes whenever the strings exist, even if the behaviour never runs. PR #217 added a component-render harness to `frontend/vitest.config.ts`: the svelte plugin, jsdom, and the `browser` condition. A test now mounts the real component with svelte's `mount()` and fakes only the Wails boundary (`vi.mock('@wailsio/runtime')` and the `@bindings` wrappers). The pattern is in `translateWindowPinDefault.test.ts`, `mountedStop.test.ts`, `mountedSourceSwitch.test.ts` and the other `mounted*.test.ts` files; `translateWindowGear.test.ts`, `langLearn.test.ts` and `defaultLang.test.ts` were converted in #217.

## The files in scope (27 files read source from disk at master 0ee0528)

Component tests that regex a `.svelte` file (22):
`autoSourceSwitch`, `backTranslationWiring`, `contextChatWiring`, `copyKeyFailedToast`, `detectedSourceNote`, `engineSelectProportion`, `failureSurfacing`, `flatResultPane`, `identityResult`, `noTimeLimit`, `paneHeaderTooltips`, `realTextPanes`, `restoredNotFailed`, `resultPaneSettle`, `screenshotRecaptureTooltip`, `sessionRetention`, `settingsShortcutWiring`, `sourceUndo`, `swapWindow`, `tooltipCss`, `translateShortcut`, `translateWindowContract` (all `frontend/src/components/<name>.test.ts`).

Other tests that read a source file (5): `components/toastCss.test.ts` (reads `app.css`), `stores/prepaintTheme.test.ts`, `stores/fontSize.test.ts` (reads `windows/*/main.ts` and `internal/events/events.go`), `utils/translateProgress.test.ts`, `i18n/keys.test.ts`.

Re-list them at the start with `grep -rlE "readFileSync|readFile\(" frontend/src --include='*.test.ts'` and work from that list. The handoff gives the final list with what happened to each file.

## Done when

1. **Every in-scope test is decided, one assertion at a time.** Each assertion that reads source either:
   - **becomes a render assertion** that mounts the component (or calls the module) and checks the rendered DOM, the calls made to the faked Wails boundary, or the emitted events; or
   - **stays a source assertion with a one-line reason in a comment right above it.** Valid reasons are contracts rendering cannot see. Examples: a CSS rule's value in `app.css` that jsdom does not compute (layout, hover, `::before`), a wiring contract between two files (a Go event name matching the frontend's), i18n key coverage, the prepaint script in `index.html`. "Hard to mount" is not a valid reason on its own: say what the render would miss.
2. **No behaviour coverage is lost.** Every source assertion that is removed is replaced by a render assertion covering the same behaviour. The handoff has a table with one row per test file: its assertions before, converted, kept as source (with the reason) and removed with what replaced them.
3. **Each converted assertion fails when the behaviour breaks.** For each converted file, T-red shows at least one converted assertion failing against a deliberately broken copy of the behaviour (for example, a removed handler or a changed label), recorded in the evidence. Undo the break afterwards; it is never committed.
4. **Shared setup, not 20 copies.** Many of these tests mount `TranslateWindow.svelte` with the same Wails fakes. If three or more files would repeat the same fake set, put the shared fakes and mount helper in one module (for example `frontend/src/components/testing/translateWindowHarness.ts`) and use it from the existing `mounted*.test.ts` files only where that is a pure simplification. `vi.mock` calls are hoisted per file: the helper exports the mock factories and state, and each test file keeps its own `vi.mock(..., factory)` lines. Do not rewrite passing `mounted*.test.ts` files beyond that.
5. **No test is merely deleted.** A file whose every assertion moves elsewhere may be removed, with its replacement named in the table. A whole file kept as source keeps its reason at the top.
6. **The suite passes:** `bash scripts/test-unit.sh` (about 3 to 5 minutes; run it in the background). Do not use `npm test`. The full frontend run must not get slower than twice its time on master; report both times in the evidence.
7. **Changelog:** `CHANGELOG.md` `[Unreleased]` gets an Internal line saying the frontend component tests run the rendered components instead of matching source text (#139).

## A bug found

If a render test shows that the component does not do what the old source test claimed, do not fix the component in this run. Mark the test `it.fails` (or `it.skip` with the issue number), file a new issue on Performant-Labs/kai with the reproduction, name it in the handoff and in the PR body, and go on.

## Files

**In:**
- the test files listed above, and new render-test files that replace them;
- at most one shared harness module under `frontend/src/components/testing/` (or next to the tests);
- `CHANGELOG.md` `[Unreleased]`;
- this run's handoff directory.

**Out:**
- `frontend/package.json` and any lockfile. A change there stops the runner with `deps-install-failed`: the Aftersight runner installs with npm only, and Kai uses pnpm. Use only what the frontend already depends on (svelte, vitest, jsdom, `@sveltejs/vite-plugin-svelte`). There is no `@testing-library/svelte`; use `mount`, `flushSync`/`tick` and the DOM directly, as the existing `mounted*.test.ts` files do.
- `frontend/vitest.config.ts` and `vitest.setup.ts`, unless a conversion needs a setting the harness lacks. Explain any change in the handoff.
- Production `.svelte` / `.ts` files (see "A bug found").
- Go code.

## PR keywords

The PR body must carry each of these on its own line: `Closes #139`, `Closes #248`, `Refs #243`.

## Stories
- [ ] #139 Add a Svelte component-render test harness (tests currently regex the .svelte source)

Each story's own issue is the authority; its criteria are copied above.
