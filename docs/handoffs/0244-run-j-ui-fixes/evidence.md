# Evidence: Run J (#244)

## Phase 5 (F)

- **Fact:** `paneState` already treats an engine as "reported" by entry presence while the request is open; the new `statusDot` rule uses the same test, so the dot and the pane agree.
  **Source:** `frontend/src/utils/resultPane.ts:352`
  **Verbatim excerpt:**
  > if (loading && !results[engine]) return 'loading';

- **Fact:** The dot's tooltip already shows the failure headline whenever the dot state is `failed` and the entry carries `error`, so the #241 fix needs no template change in `TranslateWindow.svelte`.
  **Source:** `frontend/src/components/TranslateWindow.svelte:2376-2379`
  **Verbatim excerpt:**
  > {@const dotFailure =
  >   st === 'failed' && results[e.value]?.error
  >     ? failureMessage(results[e.value], t, engineName(e.value))
  >     : null}

- **Fact:** A new request clears the results map before any engine reports, so an entry from the previous request cannot make an engine's dot read `failed` while the new request is still open.
  **Source:** `frontend/src/components/TranslateWindow.svelte:1453-1458`
  **Verbatim excerpt:**
  > awaiting = true;
  > // Something is now being asked for: from here on, no result means failed, not idle (issue #81).
  > requested = true;
  > requestedThisRun = true;
  > requestedTo = toLang;
  > results = {};

- **Fact:** Delete removes the row from the list at once (no refetch), which is the layout change that moves the next row's Delete under the pointer before the second press of a double-click.
  **Source:** `frontend/src/components/HistoryList.svelte:149`
  **Verbatim excerpt:**
  > rows = rows.filter((r) => r.id !== id);

- **Fact:** An automatic translation logs its request, result and in-flight History lines at Debug, and only its settled commit or drop at Info (the basis of the 0.7.0 changelog correction).
  **Source:** `internal/translate/activity_log.go:28-31`
  **Verbatim excerpt:**
  > // Levels follow logEngineEnded's rule of issue #109: a request the user asked for logs at Info. An
  > // automatic request (issue #57) logs its request, result and in-flight history lines at Debug, and
  > // only its settled commit or drop at Info (auto_history.go), so translate-as-you-type does not flood
  > // the log with a line per pause.
