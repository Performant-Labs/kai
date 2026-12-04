# Evidence: Run T (#213), test infrastructure

Source facts that the #186 change (`settings.Service.Close`) depends on and that live outside the diff. The dependency paths are in the Go module cache (`$(go env GOMODCACHE)`), at the versions pinned in `go.mod:11` (fsnotify v1.10.1) and `go.mod:17` (viper v1.21.0).

## F (Phase 5)

- **Fact:** viper's `WatchConfig`, which the new `watchLoop` replaces, re-reads the file and then calls the change handler on a Write or Create of the config file, or when the file's symlink target changes. Its loop ends when the config file is removed.
  **Source:** `github.com/spf13/viper@v1.21.0/viper.go:350-368`
  **Verbatim excerpt:**
  > 					currentConfigFile, _ := filepath.EvalSymlinks(filename)
  > 					// we only care about the config file with the following cases:
  > 					// 1 - if the config file was modified or created
  > 					// 2 - if the real path to the config file changed (eg: k8s ConfigMap replacement)
  > 					if (filepath.Clean(event.Name) == configFile &&
  > 						(event.Has(fsnotify.Write) || event.Has(fsnotify.Create))) ||
  > 						(currentConfigFile != "" && currentConfigFile != realConfigFile) {
  > 						realConfigFile = currentConfigFile
  > 						err := v.ReadInConfig()
  > 						if err != nil {
  > 							v.logger.Error(fmt.Sprintf("read config file: %s", err))
  > 						}
  > 						if v.onConfigChange != nil {
  > 							v.onConfigChange(event)
  > 						}
  > 					} else if filepath.Clean(event.Name) == configFile && event.Has(fsnotify.Remove) {
  > 						eventsWG.Done()
  > 						return
  > 					}

- **Fact:** viper's watch loop also ends on any watcher error, and on a closed Errors channel.
  **Source:** `github.com/spf13/viper@v1.21.0/viper.go:370-375`
  **Verbatim excerpt:**
  > 				case err, ok := <-watcher.Errors:
  > 					if ok { // 'Errors' channel is not closed
  > 						v.logger.Error(fmt.Sprintf("watcher error: %s", err))
  > 					}
  > 					eventsWG.Done()
  > 					return

- **Fact:** when viper cannot create the watcher, it ends the whole process. The new code logs the error and runs without hot reload instead (a deliberate deviation; see handoff-F.md).
  **Source:** `github.com/spf13/viper@v1.21.0/viper.go:322-327`
  **Verbatim excerpt:**
  > 		watcher, err := fsnotify.NewWatcher()
  > 		if err != nil {
  > 			v.logger.Error(fmt.Sprintf("failed to create watcher: %s", err))
  > 			os.Exit(1)
  > 		}
  > 		defer watcher.Close()

- **Fact:** fsnotify's (kqueue) `Close` is idempotent. A second call returns nil, so the deferred `watcher.Close()` in `watchLoop` and the one in `Service.Close` can both run.
  **Source:** `github.com/fsnotify/fsnotify@v1.10.1/backend_kqueue.go:244-247`
  **Verbatim excerpt:**
  > func (w *kqueue) Close() error {
  > 	if w.shared.close() {
  > 		return nil
  > 	}

- **Fact:** fsnotify's kqueue reader goroutine closes `Events` and `Errors` when it exits, then closes its fds. That lets `watchLoop` end on `!ok`, and lets `Service.Close` wait for it through `watchDone`.
  **Source:** `github.com/fsnotify/fsnotify@v1.10.1/backend_kqueue.go:440-446`
  **Verbatim excerpt:**
  > func (w *kqueue) readEvents() {
  > 	defer func() {
  > 		close(w.Events)
  > 		close(w.Errors)
  > 		_ = unix.Close(w.kq)
  > 		unix.Close(w.closepipe[0])
  > 	}()

- **Fact:** `NewService` still starts the watcher as its last step, after the startup write-back, so the watcher never sees the service's own startup save. That line is unchanged.
  **Source:** `internal/settings/service.go:492`
  **Verbatim excerpt:**
  > 	s.startWatching()
