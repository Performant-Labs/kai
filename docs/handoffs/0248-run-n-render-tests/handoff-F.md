# Handoff-F: Run N - render tests (#139)

**Date:** 2026-12-07
**Branch:** issue-0248-render-tests
**Issue:** #248 (story #139, epic #243)

## What was done
- `CHANGELOG.md`: one new line at the top of `[Unreleased]`, directly under the existing skip comment (criterion 7):
  `<!-- changelog-skip: #139 #248 (Internal: the frontend component tests run the rendered components instead of matching source text; no change to the app) -->`

That is F's whole share. This run is test-only: T authored all 27 conversions, the three new settings-tab test files and the shared `frontend/src/components/testing/wailsHarness.ts` at T-red (handoff-T-red.md; A's "Notes for O"). F wrote no production code and edited no test.

## Design decisions
- **Skip comment, not a visible "Internal" line (A finding 7).** `docs/releasing.md` ("Changelog coverage") puts test-harness and similar plumbing in the `<!-- changelog-skip: ... -->` comment with a reason, and the release notes are the section text minus that comment, so a visible line would ship test internals to users. `CHANGELOG.md` has no `### Internal` heading; the #217 harness PR and #247 both used skip lines. The line keeps the brief's wording ("Internal: ... run the rendered components instead of matching source text") and cites #139.
- **A second skip line rather than appending to the existing #242/#221/#247 one.** `[0.7.0]` already has three skip lines, so several are an established shape; a separate line keeps this run's reason readable and makes a merge with another wave-2 run's changelog edit less likely to conflict. `scripts/changelog-check.sh` collects every `#N` in `[Unreleased]` outside Known Issues, so either form counts #139 and #248 as covered.

## Reuse / extend-vs-new
Extended the existing `[Unreleased]` skip-comment convention; nothing new created by F. The one new module of the run (`wailsHarness.ts`) is T's, justified in the brief (Done when 4) and reviewed in handoff-A.md finding 1.

## Architecture notes for A
None. A one-line docs change.

## Deviations from spec / wireframe
Criterion 7 says "an Internal line"; it is written as a skip comment per A finding 7 (a warn A left for O/S to judge). No wireframe (uiSurface false).

## Tier 1 self-check (incl. tests now GREEN)
`bash scripts/test-unit.sh` run under the run's build env and process guard, with the CHANGELOG change in place:

    ok  	cnb.cool/dtapp/kai/internal/buildinfo	0.008s
    ... (every internal/... and pkg/... package: ok; no FAIL line anywhere in the log)
    ok  	cnb.cool/dtapp/kai/internal/translate	14.246s
    ok  	cnb.cool/dtapp/kai/pkg/swiftbridge	0.138s
    ok  	cnb.cool/dtapp/kai/pkg/wails-updater-providers	0.027s
     Test Files  94 passed (94)
          Tests  1003 passed (1003)
       Duration  13.78s (transform 8.77s, setup 1.10s, import 26.15s, tests 20.12s, environment 56.99s)
    ...
    PASS
    ...
    PASSED
    real	4m38.799s
    exit 0

The frontend run (13.78 s) is in line with T's master timings (16.31 s, 13.17 s), well under the 2x limit of criterion 6.

## Evidence appendix
None: no behaviour outside the diff is relied on. (The changelog convention is quoted with its location in handoff-A.md finding 7: `docs/releasing.md:368-370` and `410-411`.)

## Tests that look wrong (for T)
None.

## Known issues
None for F. T noted that the `<!-- prettier-ignore -->` comment in TranslateWindow still cites the removed #161 source test; production is Out for this run, so it stays (handoff-T-red.md).

## Files changed
- `CHANGELOG.md`
