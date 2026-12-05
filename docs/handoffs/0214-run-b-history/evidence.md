# Evidence: Run B: history (#214: #131, #128)

Source facts in unchanged code that F's change relies on (Phase 5).

## F

- **Fact:** `InsertHistory` returns the id of the row it inserted, which `saveHistory` now logs as `row=`.
  **Source:** `internal/historystore/query.sql:1` and `internal/historystore/query.sql.go:99`
  **Verbatim excerpt:**
  > -- name: InsertHistory :execlastid
  >
  > func (q *Queries) InsertHistory(ctx context.Context, arg InsertHistoryParams) (int64, error) {

- **Fact:** `FindByKey` returns the id of the identical row already in History, and 0 when there is none, so `saveHistory` can name the duplicate's row.
  **Source:** `internal/historystore/store.go:77-80`
  **Verbatim excerpt:**
  > // FindByKey finds a record with completely identical content (for dedupe); returns 0 when
  > // not found.
  > // Normalizes ErrNoRows from the generated query.
  > func (s *Store) FindByKey(ctx context.Context, text, fromLang, toLang string, engineID, fromOCR int64) (int64, error) {

- **Fact:** Wails refuses an emit whose payload type differs from the registered one, which is why `main.go`'s `EventInputFill` registration changes with the payload.
  **Source:** `main.go:85-87`
  **Verbatim excerpt:**
  > // Register custom event types for backend emit / frontend listeners (mirrors certflow's
  > // RegisterEvent pattern). The emitted payload type must exactly match the registered type,
  > // otherwise Wails3 validateCustomEvent panics.

- **Fact:** The window's request ids are `req-` plus base36 parts and a base36 random suffix, all lowercase letters, digits and hyphens, which `sanitizeRequestID` accepts.
  **Source:** `frontend/src/utils/translateProgress.ts:31-35`
  **Verbatim excerpt:**
  > export function newRequestID(): string {
  >   requestCounter += 1;
  >   const random = Math.random().toString(36).slice(2, 10);
  >   return `req-${Date.now().toString(36)}-${requestCounter.toString(36)}-${random}`;
  > }

- **Fact:** The backend's request ids are `srv-<hex>-<decimal>`, also accepted by `sanitizeRequestID`, and the single-engine `Translate` now takes one from here.
  **Source:** `internal/translate/requests.go:293-295`
  **Verbatim excerpt:**
  > func newRequestID() string {
  > 	return fmt.Sprintf("srv-%x-%d", time.Now().UnixNano(), requestSeq.Add(1))
  > }

- **Fact:** Rotated days of kai.log are named `kai-YYYY-MM-DD.log` (with a sequence suffix on a same-day clash) and gzipped to `.log.gz` when compression is on, which is what `history-gaps.sh` globs (`kai-*.log.gz`, `kai-*.log`).
  **Source:** `internal/logutil/logutil.go:103-105` and `internal/logutil/logutil.go:117-126`
  **Verbatim excerpt:**
  > func (r *Rotator) dayFile(t time.Time) string {
  > 	return fmt.Sprintf("kai-%s.log", t.Format("2006-01-02"))
  > }
  >
  > 			archiveName := r.dayFile(info.ModTime())
  > 			archivePath := filepath.Join(r.dir, archiveName)
  > 			// Avoid overwriting on multiple same-day launches: append a sequence suffix.
  > 			archivePath = uniquePath(archivePath)
  > 			if err := os.Rename(current, archivePath); err != nil {
  > 				return fmt.Errorf("%s: %w", i18n.T("err.logutil_archive_old"), err)
  > 			}
  > 			if r.compress {
  > 				if err := gzipFile(archivePath, archivePath+".gz"); err == nil {

- **Fact:** kai.log lives in `<data dir>/logs/` and History in `<data dir>/data/history.db`, with the release data dir `~/.kai`: the gap tool's defaults.
  **Source:** `main.go:145-146` and `main.go:187`
  **Verbatim excerpt:**
  > // Database files (config.db / history.db / httplog.db) all live in the data/ subdirectory
  > // of DataDir, i.e. ~/.kai/data/ (or ~/.kai.dev/data/ for dev). buildinfo.DBDir owns the layout.
  >
  > // Main log: day-rotated writes to dataDir/logs/kai.log (tail -f anytime),

- **Fact:** The window declines an automatic commit when the request is no longer its current one or the text on screen changed, which is the decision `ReportHistorySkipped(id, 'auto_not_committed')` now reports.
  **Source:** `frontend/src/utils/autoTranslate.ts:108-114`
  **Verbatim excerpt:**
  > export function commitStillValid(i: {
  >   requestText: string;
  >   currentText: string;
  >   current: boolean;
  > }): boolean {
  >   return i.current && i.requestText.trim() !== '' && i.requestText === i.currentText;
  > }
