# Evidence: run M (#247)

- **Fact:** CI creates a placeholder `frontend/dist` before `make check`, so the new `check-server` prerequisite of `check` has an embed directory on the ubuntu runner.
  **Source:** `.github/workflows/push.yml:185-186`
  **Verbatim excerpt:**
  > - name: 创建 frontend/dist 占位（供 //go:embed 解析）
  >   run: mkdir -p frontend/dist && touch frontend/dist/index.html

- **Fact:** the ubuntu runner installs the GTK4 / WebKitGTK 6.0 development packages, which are the only C dependencies (via Wails' `internal/assetserver/webview` and `internal/operatingsystem`, `pkg-config: gtk4 webkitgtk-6.0`) that a cgo Linux `-tags server` build of the main package pulls in.
  **Source:** `.github/workflows/push.yml:64-68`
  **Verbatim excerpt:**
  > - name: 安装系统依赖
  >   if: ${{ runner.os == 'Linux' }}
  >   run: |
  >     sudo apt-get update
  >     sudo apt-get install -y libgtk-4-dev libwebkitgtk-6.0-dev jq

- **Fact:** the app data directory is under `os.UserHomeDir()`, so a server started with `HOME` set to a temp dir never touches the real `~/.kai`.
  **Source:** `main.go:137-141`
  **Verbatim excerpt:**
  > homeDir, err := os.UserHomeDir()
  > if err != nil {
  > 	log.Fatalf("failed to get user home directory: %v", err)
  > }
  > dataDir := buildinfo.DataDir(homeDir)

- **Fact:** a build without the release version flags uses `.kai.dev`, not `.kai`, under `HOME` (the guide says so).
  **Source:** `internal/buildinfo/buildinfo.go:80-85`
  **Verbatim excerpt:**
  > func DataHome() string {
  > 	if IsDev() {
  > 		return ".kai.dev"
  > 	}
  > 	return ".kai"
  > }

- **Fact:** the engine results the guide's stub injects arrive as the `kai:translate:result` event, one per started engine, tagged with the request id.
  **Source:** `internal/events/events.go:38-43`
  **Verbatim excerpt:**
  > // EventTranslateResult: multi-engine translations return results one by one, payload:
  > // model.TranslateResult. It is the one terminal event of an engine: a translation, a
  > // failure (Error set) or a cancel (Cancelled set), tagged with the request's RequestID
  > // (issue #109). Exactly one is emitted per started engine, except for a superseded request,
  > // which emits nothing.
  > EventTranslateResult = "kai:translate:result"

- **Fact:** the System (Apple) engine is the config-free translation engine a fresh install has, which is why a fresh `HOME` has no engine that can answer in a server build.
  **Source:** `internal/service/engine_wrapper.go:31-34`
  **Verbatim excerpt:**
  > var builtinEngine = map[string]bool{
  > 	"apple":  true, // macOS system translation
  > 	"vision": true, // macOS system OCR (Vision.framework)
  > }

- **Fact:** `main_about_test.go` reads `main_about.go` by file name, which is why the desktop function stays in that file unchanged and only gains the `!server` tag.
  **Source:** `main_about_test.go:17-19`
  **Verbatim excerpt:**
  > src := ""
  > for _, f := range []string{"main.go", "main_about.go"} {
  > 	b, err := os.ReadFile(f)
