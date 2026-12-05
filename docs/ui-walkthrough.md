# UI walkthrough: serving Kai to headless Chromium

How the pipeline's `ui-walkthrough` phase (U) drives Kai's real pages without a native window. On macOS 27 with Wails v3 every native input lane (Accessibility, synthetic clicks and keys) is blocked (#138), so U walks the UI through Wails' **server mode**. In server mode the same Go app, with real bindings, the real event stream, real History and real Cancel, serves the frontend over HTTP. Headless Chromium then opens the pages. Server mode compiles since #242: `main_about_server.go` replaces the application menu, which server builds do not have, with a no-op, and `scripts/server-mode.test.sh` (part of `scripts/test-unit.sh`) keeps the build compiling.

## Build the server binary

Run these from the worktree root. The binary goes to a temp dir, never into the tree.

```bash
(cd pkg/swiftbridge/scripts && bash ./build.sh)          # the Swift bridge the Go code loads
pnpm --dir frontend install --frozen-lockfile             # only if frontend/node_modules is missing
pnpm --dir frontend build:dev                             # writes frontend/dist (gitignored), which main.go embeds
tmpdir="$(mktemp -d)"
go build -tags server -o "$tmpdir/kai-server" .
```

`frontend/dist` must hold the real build: the main package embeds `all:frontend/dist`, and a placeholder dist serves empty pages. Never commit `frontend/dist`.

The repo also has `wails3 task build:server` and `wails3 task run:server` (root `Taskfile.yml`, which calls `build/Taskfile.yml`). U does not use them in a pipeline worktree. `build:server` first regenerates the bindings (`go mod tidy`, `wails3 generate bindings -clean`), so it can change the committed `frontend/bindings` and `go.mod`. It also needs the `wails3` CLI and writes the binary to `bin/` in the tree. `run:server` runs in the foreground with your real `HOME`.

## Run it, and stop it afterwards

Start the binary with `HOME` set to a fresh temp dir, so it never reads or writes your real `~/.kai` (a build without the release version flags uses `~/.kai.dev`, which also lives under `HOME`). Choose a free port:

```bash
mkdir "$tmpdir/home"
port=18247                                                # a free port; for example 18000 + the issue number
if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then echo "port $port is taken"; exit 1; fi
HOME="$tmpdir/home" WAILS_SERVER_PORT="$port" "$tmpdir/kai-server" >"$tmpdir/server.log" 2>&1 &
server=$!
ready=
for _ in $(seq 1 150); do                                 # at most about 30 s
  if curl -fsS -o /dev/null "http://localhost:$port/health" 2>/dev/null; then ready=1; break; fi
  kill -0 "$server" 2>/dev/null || break                  # the server exited: stop waiting
  sleep 0.2
done
if [ -z "$ready" ]; then echo "server not ready; see $tmpdir/server.log"; kill "$server" 2>/dev/null; exit 1; fi
# ... walk the pages ...
kill "$server"; wait "$server"
```

- **Port.** `main.go` sets no `Server` options, so Wails listens on `localhost:8080` by default. `WAILS_SERVER_PORT` (and `WAILS_SERVER_HOST`) override that. Always set `WAILS_SERVER_PORT`, because pipeline runs in different worktrees can overlap and a second server on 8080 fails to start.
- **Stop it.** Always `kill` the server when the walkthrough ends, on the failure path too. Run the whole walkthrough in one guarded command, or start the server as a background task that ends with the walkthrough, so no server outlives the phase.
- The server log (`$tmpdir/server.log`) shows `Server mode starting address=localhost:<port>` and one `AssetFileServerFS` line per page served.

## Open the pages in headless Chromium

The pages are:

- `http://localhost:<port>/translate.html`: the translate window
- `http://localhost:<port>/history.html`: the History window
- `http://localhost:<port>/settings.html`: Settings

Open them in **headless** Chromium only (Playwright with `headless: true`). Never open a visible browser on the operator's screen. Calls to Go bindings go to `POST /wails/runtime`, and events come back over the `/wails/events` WebSocket, so a page behaves as it does in the app: Settings saves to the temp `HOME`, History reads it, and Cancel cancels the real engine call.

## What a server build cannot exercise

Server mode has no native GUI layer. These parts cannot be walked this way, and the report lists them as not exercised (they need a hand test on a Mac):

- global hotkeys (Alt+A, Alt+S) and the double-Cmd+C trigger;
- the pasteboard: copying the selection, reading the clipboard, Copy and Paste through the system clipboard;
- the tray (menu-bar icon) and the application menu, including About;
- native windows: window size and position, pin on top, the Dock icon, and window reactivation (bringing the translate window back to the front, focus on show);
- the System (Apple) engine outside an app bundle: the Translation framework never answers, so a request sent to it stays pending until it is cancelled.

## Getting a result when no engine can succeed

A fresh `HOME` has no API keys, so the only translation engine already set up is the System (Apple) engine, and it never answers in a server build. A walkthrough step that needs a translation result therefore gets it in one of two ways:

1. **A real engine.** If the walkthrough host is online, an engine that needs no key (Google's key-free endpoint) can give a real result once it is enabled in Settings. Those steps are real and need no mark.
2. **A stubbed result.** Otherwise the walkthrough injects the result itself. The translate page sends the request through the real `TranslateMulti` binding (`frontend/bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts`), and the engine results come back one by one as the `kai:translate:result` event (`internal/events/events.go`, payload `model.TranslateResult`). The walkthrough reads the request's `request_id` from the intercepted `POST /wails/runtime` body, then emits `kai:translate:result` through the Wails runtime (`POST /wails/runtime` with `object` 3, Events, `method` 0, Emit) with a `TranslateResult` that carries that `request_id`, one of the engines the call started, and the text to show. The server sends the event to every connected page. Check that the stubbed text actually appears before you judge the step.

Every step that relies on an injected result is marked **"stubbed result"** in the walkthrough report, with what was injected. A stubbed result checks the page's handling of a result (rendering, copy controls, counts, Cancel state). It does not show that an engine works, and the engine-side History write does not run for it. If a stub does not reach the page, report the step as not exercised; do not mark it passed.
