# Evidence: Run A, translate window (#211)

Source facts in unchanged code that the change and the tests rely on.

## F (Phase 5)

- **Fact:** a schedule on a `createAutoScheduler` cancels the wait that was pending before it starts a new one, so each keystroke restarts the source count's 1 s pause, and the count is updated once, at the end of the pause.
  **Source:** `frontend/src/utils/autoTranslate.ts:86-97`
  **Verbatim excerpt:**
  > ```
  >     schedule(ms: number) {
  >       cancel();
  >       if (ms <= 0) {
  >         run();
  >         return;
  >       }
  >       waiting = true;
  >       id = timers.set(() => {
  >         waiting = false;
  >         run();
  >       }, ms);
  >     },
  > ```

- **Fact:** the count debounce uses the same 1 s as the undo step's typing window, `DEFAULT_LIMITS.coalesceMs`.
  **Source:** `frontend/src/utils/sourceHistory.ts:66`
  **Verbatim excerpt:**
  > ```
  >   coalesceMs: 1000,
  > ```

- **Fact:** after a request-level Stop, a late return of `TranslateMulti` changes nothing, because the Stop's abandon helper sets `requestId = ''` and doTranslate drops the return of a request that is no longer the current one.
  **Source:** `frontend/src/components/TranslateWindow.svelte:1440`
  **Verbatim excerpt:**
  > ```
  >       if (requestId !== id) return;
  > ```

- **Fact:** late result events of a request that was stopped as a whole (or replaced) are ignored before the cancel record is read, because they carry an id the window no longer waits on.
  **Source:** `frontend/src/components/TranslateWindow.svelte:957`
  **Verbatim excerpt:**
  > ```
  >         if (payload.request_id !== requestId) return;
  > ```

- **Fact:** `backMoveText` builds on `acceptBack`, which keeps only a non-empty `ok` answer, trimmed; a failed, cancelled, skipped or empty answer is null, so the use-as-source button is absent for it.
  **Source:** `frontend/src/utils/backTranslation.ts:88-98`
  **Verbatim excerpt:**
  > ```
  > export function acceptBack(
  >   a: BackAnswer | null | undefined,
  >   displayed: string,
  >   engine: string,
  >   lang: string,
  > ): BoundBack | null {
  >   if (!a || a.status !== 'ok') return null;
  >   const text = a.result.trim();
  >   if (text === '') return null;
  >   return { text, engine: a.engine || engine, lang, forResult: displayed, forEngine: engine };
  > }
  > ```

- **Fact:** `countText` counts words with tokenize's own rule, in which a CJK word segment is split into one word token per grapheme cluster.
  **Source:** `frontend/src/utils/tokenize.ts:79-82`
  **Verbatim excerpt:**
  > ```
  >     if (wordLike && CJK_RE.test(value)) {
  >       raw.push(...splitCjk(value, start));
  >       continue;
  >     }
  > ```
