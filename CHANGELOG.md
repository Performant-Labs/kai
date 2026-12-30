# Changelog

Changes in this repository (`Performant-Labs/kai`) since it diverged from upstream `dtapps/kai`.
Format and release steps: [`docs/releasing.md`](docs/releasing.md). Add a line under
`[Unreleased]` when a change merges; a release moves that section under a version heading.
`scripts/changelog-check.sh` lists merged PRs this section does not cover.

## [Unreleased]

### Added
- Italian can be picked as a source or destination language (#260).

### Bug Fixes
- Translate window: with "Translate as I type" on, picking another destination language now translates the source text again. It used to keep the old translation until you pressed Translate or edited the text.

## [0.7.1] - 2026-12-07

<!-- changelog-skip: #242 #221 #247 (Wails server mode compiles for headless UI walkthroughs, test hygiene and removed orphaned CI files: no change to the app) -->
<!-- changelog-skip: #139 #248 (Internal: the frontend component tests run the rendered components instead of matching source text; no change to the app) -->

### Added
- Screenshot window and grammar correction now have a Stop. While the screenshot window recognizes text, a Cancel shows under "Recognizing text…"; Cancel or Esc stops the recognition itself (Vision or Tesseract), shows "Cancelled" and puts back the result the window showed before, or keeps the captured image with a "Cancelled" pane on a first capture. Esc while the window translates is Cancel all. While "Correct grammar and wording" runs, the translate window shows "Correcting grammar and wording…" with Cancel; Cancel or Esc stops Apple's on-device model, leaves the text as you typed it and translates nothing. Pressing Esc in the region picker is treated as a cancel, not an error. None of these writes a History row, and the log says `cancelled` (#232).
- Every running request can now be stopped: text translation (since 0.7.0), screenshot recognition and translation, grammar correction, the context retranslation and the back-translation all end on Stop or Esc (#129).

### Changed
- No fixed time limit is left on screenshot, OCR and grammar-correction requests (ADR-0001): the 30 s limit on the screenshot flow, the 60 s OCR limit (with its 10 s headroom), Tesseract's own limit, Vision's wait in the Swift bridge, the 30 s correction limit and the bridge's 45 s wait for the model are gone. A request runs until it answers or you stop it. The OCR timeout setting is gone from Settings > Engines for Vision and Tesseract; a value an earlier version saved is ignored (#232).

### Bug Fixes
- History: a double-click on a row's Delete now deletes only that row. The second press used to land on the next row's Delete after the list moved up, so two rows were deleted. A double-click that begins on any row button (Use, Copy, Delete, Show more) now does that button's job once and never also uses a row, wherever the second press lands, in the History window and in Settings > History (#240).
- History: with a row selected, Enter on a focused Use, Copy, Delete or Show more button now presses that button. It used to use the selected row instead, so Enter on the Delete button of another row brought back the selected one and deleted nothing (#240).
- Translate window: an engine that has already failed now shows as failed in its status dot and tooltip at once, instead of "Translating…" until the other engines finish (#241).
- Correction to the 0.7.0 notes: the log records each translation request you ask for at the default Info level. An automatic translation (translate as you type) logs its request, results and History lines only at Debug level; at Info the log shows only whether it was saved to History or dropped (#244).
- Translating again in a context now uses OpenAI, Anthropic and Gemini when their API key is saved. Once a key was saved, the retranslation skipped these engines, both as the selected engine and as the cloud fallback, and asked you to add a cloud engine that was already set up (#220).

### Known Issues
- The HTTP log (on by default) writes each engine request's headers to `~/.kai/data/httplog.db` without redacting them, so the OpenAI, Anthropic and Gemini API keys you save are stored there in plain text for 30 days, although Settings keeps them encrypted. Until it is fixed, turn the HTTP log off if you use those engines, and delete `httplog.db` if a key in it matters ([#255](https://github.com/Performant-Labs/kai/issues/255)).
- Alt+A in WhatsApp can translate what was already on the clipboard instead of the highlighted text. Not yet re-checked on 0.7.1 ([#176](https://github.com/Performant-Labs/kai/issues/176)).
- The Settings window has been reported to disappear when you switch to another app. Part of the original report no longer matches the app, and it has not been reproduced on 0.7.1 ([#155](https://github.com/Performant-Labs/kai/issues/155)).
- Permissions are granted to the app's signing identity. Releases since 0.5.0 are signed with the "Kai Release" certificate, so updating should keep the grants, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)). If Alt+A stops copying after an update, remove Kai from Accessibility and add it again.

## [0.7.0] - 2026-12-05

<!-- changelog-skip: #156 #216 (the fast-mode quality check in the opt-in probe and the batch-API decision: probe and docs only, no change to the app) -->
<!-- changelog-skip: release, CI and pipeline tooling, no change to the app: #125 #134 #161 #162 #173 #175 #180 #183 #189 #197 #205 #222 #223 #235 -->
<!-- changelog-skip: internal shutdown cleanup (the Settings file watcher is now closed when Kai quits, which also stops the updater test flaking) plus a component test harness, no user-visible change: #217 -->

### Added
- Translate window: Stop (the Cancel button, the new Esc key, or an engine's own Cancel) now cancels the engine call itself, keeps the previous result and says "cancelled" instead of showing an error; a stopped automatic translation saves no History row. Cmd+A selects all of the field it is pressed in. A new button beside Copy-back puts the back-translation into the From field as its own undo step. Both text fields select all their text when you click or tab into them, like an address bar, but keep your selection when the window comes back to the front. Each pane shows a characters and words count, correct for Chinese, Japanese, emoji and accented text. Undo after swapping languages restores both the text and the language pair (#231, #133, #163, #170).
- History: double-click a row, in the History window or in Settings > History, to use it, the same as Enter or the Use button (#227, #131).
- The log now records each translation request with an id, its trigger, one result line per engine, and whether it was saved to History (with the row id) or why not. It never records the text, only its length. `scripts/history-gaps.sh` lists requests that have no History row (#227, #128).

### Changed
- Kai now requires macOS 27 or later. The app, its Go code and the Swift bridge are all built for macOS 27.0 as a fixed minimum; the bridge no longer takes its minimum from whichever SDK happens to be installed (#160). A Mac still on macOS 26 cannot open this build, and the in-app updater does not check the macOS version first: on macOS 26, do not update Kai; stay on 0.6.x or upgrade macOS. `make build-assets` now sets the minimum in both Info.plists after Wails regenerates them, because Wails' templates hardcode 12.0.0.

### Bug Fixes
- A failed translation now says why for every engine: OpenAI, Anthropic, Gemini, DeepL, Tencent, Youdao, Baidu and Apple each map their provider's error codes to a clear reason (bad or missing key, out of credits or quota, rate limited, provider down, text too long, language pair not available) instead of a generic engine error. An AI answer that the provider cut off at its output limit is now reported as "text too long" instead of being shown as a complete translation, and Apple's "language pair not available" message no longer depends on the macOS language (#146-#151, #164, #201).
- Baidu translations of text with line breaks now keep every line. Kai used only the first entry of Baidu's response, so a multi-line text came back as its first line; the entries are now joined in order with newlines, and blank lines survive (#158).
- Alt-A no longer translates old clipboard text when the copy of your selection does not arrive. Kai now checks that the clipboard actually changed after it sent the copy key; if it did not, it says the copy failed instead of translating what was there before (#229, #215).
- The "Translate again in this context" button now looks like a button; it read as faded text (#184, #127).
- `scripts/install-release.sh` keeps the Accessibility grant when the new build is signed with the same certificate, instead of resetting it on every update (#192, #126).

### Known Issues
- Faster System translation (Settings > Translation Engines) is off by default, and its label says it is lower quality. It needs the traditional translation language packs for the pair (System Settings > General > Language & Region > Translation Languages); without them Kai says so and uses the standard mode for that translation. A check on real text found no dropped, reordered or repeated text for English to Spanish and Spanish to English at any length up to 18,200 characters, and it was about 11 times faster on long text. A Chinese or Japanese pair has not been checked yet ([#10](https://github.com/Performant-Labs/kai/issues/10)).

## [0.6.2] - 2026-10-21
- The translate window cannot be closed anymore: its close button is gone, and Cmd+W (and any other close path) now hides it instead — the window keeps its text and results and comes back from the tray menu or the translate hotkey, so the app's main window can no longer be lost until Kai quits (#112).
- The "Keep the translate window on top of other apps" setting now governs the window at every moment: the window is created at the level the setting says, and toggling the switch applies to a window that is already open (the window's own 🧷 pin choice still wins). The stored pin choice moved to a new key and starts fresh — a one-time reset, since the previously stored value was usually the auto-written initial state, not a real choice (#113).

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs. The cause is still not found. This build logs every switch decision (the language the detector heard and how sure it was, the pair the window shows, the pair chosen, and why) in `[source switch]` lines that also name the build, so when it happens, send `~/.kai/logs/kai.log` (and that day's `kai-YYYY-MM-DD.log.gz` if it was an earlier day) ([#16](https://github.com/Performant-Labs/kai/issues/16)). A capture of a word or two now switches when the detector names the language at 0.5 or better, so "Nos vemos" switches; one it scores lower, or does not recognize, still does not.
- Log files written by 0.4.1 and earlier still contain the text you selected or copied on the hotkey paths; this build does not write it. Kai keeps logs for 30 days in `~/.kai/logs`: delete the old files if that text was private, and do not paste an old log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Faster System translation (Settings > Translation Engines) is off by default. It needs macOS 26.4 or later and the traditional translation language packs for the pair (System Settings > General > Language & Region > Translation Languages); without them Kai says so and uses the standard mode for that translation. Apple's fast mode reads noticeably worse than the standard one, and its quality has not been checked on real text in several language pairs yet ([#10](https://github.com/Performant-Labs/kai/issues/10)).
- Screen Recording: "Grant access" now makes a real capture request so Kai should appear in Privacy & Security > Screen & System Audio Recording, but that has not been checked on a real Mac yet ([#114](https://github.com/Performant-Labs/kai/issues/114)). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai: macOS only applies the permission after a restart.
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it: install 0.6.2 by hand (the disk image, the zip, or `scripts/install-release.sh`).
- Permissions are granted to the app's signing identity. 0.5.0 and later are signed with the "Kai Release" certificate, so updating should keep the grants, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from Accessibility and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.6.1] - 2026-10-21
- Settings > Shortcuts > Screen Recording: "Grant access" now makes a real capture request, so Kai appears in the Screen & System Audio Recording list without adding it by hand, and the row now says plainly to restart Kai after switching it on (#114).

- A short capture the language detector is less sure of now also switches the language drop-downs: a two-word capture like "Nos vemos" (Spanish at 0.57 confidence, under the 0.8 bar but at the 0.5 lower bar) switches like a confident one such as "Buenos días", instead of being refused as too short (#91).
<!-- changelog-skip: release tooling, no user-facing change: #111 -->
<!-- changelog-skip: build tooling (Go 1.27.3 for the vulnerability check), no user-facing change: #117 -->

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs. The cause is still not found. This build logs every switch decision (the language the detector heard and how sure it was, the pair the window shows, the pair chosen, and why) in `[source switch]` lines that also name the build, so when it happens, send `~/.kai/logs/kai.log` (and that day's `kai-YYYY-MM-DD.log.gz` if it was an earlier day) ([#16](https://github.com/Performant-Labs/kai/issues/16)). A capture of a word or two now switches when the detector names the language at 0.5 or better, so "Nos vemos" switches; one it scores lower, or does not recognize, still does not.
- The translate window can still be closed with the red button or Cmd+W, and it may stay on top of other apps even when Settings > General > "Keep the translate window on top of other apps" is off. Both are fixed in the next release ([#112](https://github.com/Performant-Labs/kai/issues/112), [#113](https://github.com/Performant-Labs/kai/issues/113)). To bring a closed window back, click the tray or Dock icon.
- Log files written by 0.4.1 and earlier still contain the text you selected or copied on the hotkey paths; this build does not write it. Kai keeps logs for 30 days in `~/.kai/logs`: delete the old files if that text was private, and do not paste an old log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Faster System translation (Settings > Translation Engines) is off by default. It needs macOS 26.4 or later and the traditional translation language packs for the pair (System Settings > General > Language & Region > Translation Languages); without them Kai says so and uses the standard mode for that translation. Apple's fast mode reads noticeably worse than the standard one, and its quality has not been checked on real text in several language pairs yet ([#10](https://github.com/Performant-Labs/kai/issues/10)).
- Screen Recording: "Grant access" now makes a real capture request so Kai should appear in Privacy & Security > Screen & System Audio Recording, but that has not been checked on a real Mac yet ([#114](https://github.com/Performant-Labs/kai/issues/114)). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai: macOS only applies the permission after a restart.
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it: install 0.6.1 by hand (the disk image, the zip, or `scripts/install-release.sh`).
- Permissions are granted to the app's signing identity. 0.5.0 and later are signed with the "Kai Release" certificate, so updating should keep the grants, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from Accessibility and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.6.0] - 2026-10-20
<!-- changelog-skip: release tooling, no user-facing change: #74 -->
<!-- changelog-skip: release tooling, no user-facing change: #75 -->
<!-- changelog-skip: release tooling, no user-facing change: #78 -->
<!-- changelog-skip: development pipeline tooling, no user-facing change: #87 #88 #94 #95 -->
<!-- changelog-skip: tests and CI only, no user-facing change: #92 #93 #96 #97 #98 #99 #101 #102 -->
<!-- changelog-skip: release tooling, no user-facing change: #103 #104 -->
- The translate window no longer stays on top of every app by default: a new Settings > General switch, "Keep the translate window on top of other apps" (off by default), is the default a new translate window starts from, while the 🧷 pin button in the window stays the per-window toggle and an explicit pin choice is always respected (#69).
- The History shortcut (Cmd+Y by default) can now be changed in Settings > Shortcuts, like the clear-context key; leave it empty for no shortcut (#79).
- Capturing a word or two with the translate hotkey now also switches the language drop-downs: a short capture the language detector is sure of ("Buenos días") switches the source like a long one, instead of being refused as too short (#8).
- When a captured text does not switch the language drop-downs, the log now tells the whole story — the detected language, the pair the window shows, the pair chosen, and the reason it did not switch — so a miss can be diagnosed from the log alone (#8).
- Every window's title bar now ends with the running version, e.g. "Translate — Kai 0.5.0" (a development build says so), so the build is visible without opening Settings (#69).
- Cmd+, now opens Settings from the translate, screenshot and settings windows — the standard macOS shortcut — and the tray menu's Settings item shows it (#8).
- Windows no longer show a white flash before the dark theme paints, including the window shown at launch and one opened in the app's first moments: every show now re-applies the window's dark background while the page is still loading (#8).
- The back-translation under the result now has its own copy button, same as the result's: click it to copy the back-translation (never the source text) with the same "Copied" confirmation (#8).

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs. The cause is still not found. This build logs every switch decision (the language the detector heard and how sure it was, the pair the window shows, the pair chosen, and why) in `[source switch]` lines that also name the build, so when it happens, send `~/.kai/logs/kai.log` (and that day's `kai-YYYY-MM-DD.log.gz` if it was an earlier day) ([#16](https://github.com/Performant-Labs/kai/issues/16)). A capture of a word or two switches only when the detector is sure of it: "Buenos días" does, "Nos vemos" did not on the test Mac (it scored 0.57 against the 0.8 bar) ([#92](https://github.com/Performant-Labs/kai/issues/92)).
- Log files written by 0.4.1 and earlier still contain the text you selected or copied on the hotkey paths; this build does not write it. Kai keeps logs for 30 days in `~/.kai/logs`: delete the old files if that text was private, and do not paste an old log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Faster System translation (Settings > Translation Engines) is off by default. It needs macOS 26.4 or later and the traditional translation language packs for the pair (System Settings > General > Language & Region > Translation Languages); without them Kai says so and uses the standard mode for that translation. Apple's fast mode reads noticeably worse than the standard one, and its quality has not been checked on real text in several language pairs yet ([#10](https://github.com/Performant-Labs/kai/issues/10)).
- Screen Recording: macOS may not list Kai in Privacy & Security > Screen & System Audio Recording when you click Grant access (it did not for the development build; for this release it is unverified). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai.
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it: install 0.6.0 by hand (the disk image, the zip, or `scripts/install-release.sh`).
- Permissions are granted to the app's signing identity. 0.5.0 and this release are both signed with the "Kai Release" certificate, so updating from 0.5.0 should keep the grants, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from the list in Privacy & Security and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.5.0] - 2026-10-19
<!-- changelog-skip: release PR plumbing, no user-facing change: #45 -->

### Enhancements
- Under the result pane there is now a chat for when the context is wrong: each message translates the text again with the context you give, and earlier messages build on each other. The context stays in force for the next texts until you clear it (a Clear context button, or the window shortcut Cmd+Shift+K, which can be changed in Settings > Shortcuts), an indicator shows while it is active even with the chat closed, and "Show the engine's own translation" brings back the engine's own result. When the selected engine cannot follow a context (System / Translation framework), the retranslation goes to Apple's on-device model, then a configured cloud LLM, and the chat says which one did it (#48).
- A new toolbar switch, "Show a back-translation" (off by default, because it doubles the translation calls), translates the result back into the source language and shows it, labelled, under the result, so a translation can be checked in your own language. Copy copies only the translation, and the switch is remembered (#56).
- Text typed or pasted into the FROM pane is now translated with no click: a new toolbar switch, "Translate as I type", is on by default. Typed text translates after a 600 ms pause (a burst of typing is one request, for the last text, and nothing fires in the middle of an IME composition), pasted or dropped text at once, and fewer than 3 characters start nothing. Turn the switch off to translate only with the button or Cmd+Enter. History keeps one row per typing session instead of one per pause, so half-typed text is never saved (#57).
- Settings > Translation Engines (the System engine's panel) now has a "Faster System translation (lower quality)" switch, off by default. When on, the System engine uses Apple's fast translation mode (about 12x faster, lower quality); while translating, the progress line shows the time left and each finished part, and a text that will take more than a couple of minutes is offered the switch. When the fast mode's language pack is missing, the text is translated with the standard mode instead and the result says how to install the pack (#10) (#66).
- A History screen now opens from the translate window (a History button beside the gear, or Cmd+Y): past translations grouped by day with the time, the language pair, the engine and an OCR mark, searched and filtered by pair and engine, paged as you scroll, with Use (puts the entry's source, result, languages and engine back into the panes without translating anything), Copy and Delete per row, and a confirmed Clear all. The Settings history tab shows the same list (#60; supersedes the history-view part of #9).

### Breaking Changes
- **The signing certificate changed.** The private key of the "Kai Release" certificate that signed 0.4.0 and 0.4.1 was lost, so 0.5.0 is signed with a new certificate that has the same name. To macOS it is a new app for permissions: grant Accessibility (Device Control and Data Access), Screen Recording and Input Monitoring again in Settings > Shortcuts after installing. The old "Kai" rows stay in Privacy & Security, so remove them first. Kai's own settings and history (`~/.kai`) carry over. Later releases are signed with the new certificate, so their permissions should survive updates.

### Bug Fixes
- The automatic source switch now switches shorter texts: the length floor is 12 characters instead of 20 (the confidence bar is unchanged), so "In the meantime," under a pinned Spanish source switches to English -> Spanish. Correct grammar and wording no longer "fixes" a text by dropping its trailing punctuation (#46).
- Correct grammar and wording no longer accepts a correction that changes the meaning: a correction that adds or removes a negation word is rejected (English and Spanish word lists for now), and so is one that drops more than 40% of the input words, for texts of 5 or more words. English loanwords and technical terms ("bullet point", "meeting", "feedback") are kept as written (#49).
- The tooltips of the pin and auto-clipboard buttons at the right end of the FROM pane are no longer cut off at the pane's edge ("Stop keeping this window on top of others" showed as "...on t"): they now open leftwards from the button and their width follows the pane's, so they fit even when the left pane is shrunk to a quarter of the window (#52).
- When the text you send is already in the target language, the automatic source switch now switches at a lower confidence (0.5 instead of 0.8): a Spanish sentence with one misplaced accent, under English -> Spanish (Mexico), switches the pair and translates instead of answering that source and target are the same. Every other case keeps the 0.8 bar (#54).
- The title bar of the Settings and translate windows now follows the theme; it used to stay white while the content was dark in the dark theme, because the window's macOS appearance was set only at launch (#8).
- The About panel (the menu bar's About Kai item) now opens in front of kai's windows, including a pinned always-on-top translate window (#8).
- Kai no longer writes the text you select or copy into its log on the hotkey paths (the Alt+A auto-clipboard and copy-key branches); those lines now carry only the length, like the double Cmd+C path already did, so a log pasted into an issue cannot leak private text (#11).
- Kai is now built with Go 1.27.2 and `golang.org/x/net` 0.60.0, which fix vulnerabilities published against Go 1.27.1's standard library (`net/http`, `crypto/tls`, `net/textproto`) and against x/net 0.59.0; the build's vulnerability scan failed until then (#64, #65).

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs (at least 3 of 20 translations for one user). The cause is not found yet and this build has not shown it again either way. Every `[source switch]` log line names the build, so when it happens, send `~/.kai/logs/kai.log` (and that day's `kai-YYYY-MM-DD.log.gz` if it was an earlier day) ([#16](https://github.com/Performant-Labs/kai/issues/16)).
- Log files written by 0.4.1 and earlier still contain the text you selected or copied on the hotkey paths; this build no longer writes it. Kai keeps logs for 30 days in `~/.kai/logs`: delete the old files if that text was private, and do not paste an old log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Faster System translation (Settings > Translation Engines) is off by default. It needs macOS 26.4 or later and the traditional translation language packs for the pair (System Settings > General > Language & Region > Translation Languages); without them Kai says so and uses the standard mode for that translation. Apple's fast mode reads noticeably worse than the standard one, and its quality has not been checked on real text in several language pairs yet ([#10](https://github.com/Performant-Labs/kai/issues/10)).
- The translate window stays on top of every other app until you hide it (the pin button in its FROM pane turns that off for the session); there is no setting for the default yet ([#69](https://github.com/Performant-Labs/kai/issues/69)).
- Screen Recording: macOS may not list Kai in Privacy & Security > Screen & System Audio Recording when you click Grant access (it did not for the development build; for this release it is unverified). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai.
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it: install 0.5.0 by hand (the disk image, the zip, or `scripts/install-release.sh`). Kai 0.2.0 looks in the archived private repository and cannot offer any update.
- Permissions are granted to the app's signing identity. 0.5.0 is the first release signed with the new "Kai Release" certificate (see Breaking Changes), so later releases should keep the grants, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from the list in Privacy & Security and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.4.1] - 2026-10-05

### Enhancements
- Settings > General now has an About card, the first card of the tab, that shows the installed version, marks a development build, and has a button that copies "Kai <version>" for pasting into an issue (#41).
- Both `[source switch]` log lines (the decision and "skipped by the window") now carry `version=` and `commit=`, so a pasted `kai.log` says which build produced a line, also when the startup line is in another day's file. This is for diagnosing the intermittent Alt-A miss (#16).

### Bug Fixes
- The swap button in the translate window now always swaps for real. After an automatic source switch (a Spanish text moved the source to Spanish and the target to English), it used to undo the switch instead: the dropdowns changed but the source pane kept its Spanish text and the result came back in Spanish. Now the source pane shows the translation, the old text's language becomes the target, and each pane matches its dropdown. The note of the automatic switch no longer says "Swap to undo" (#39).

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs (at least 3 of 20 translations for one user). The cause is not found yet. Every `[source switch]` log line now names the build, so when it happens again, send `~/.kai/logs/kai.log` (and that day's `kai-YYYY-MM-DD.log.gz` if it was an earlier day) ([#16](https://github.com/Performant-Labs/kai/issues/16)).
- Kai's log records the text you select or copy on the hotkey paths (Alt+A and the copy key) at info level, so it can contain private text; do not paste a log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Screen Recording: macOS may not list Kai in Privacy & Security > Screen & System Audio Recording when you click Grant access (it did not for the development build; for this release it is unverified). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai.
- The title bar of the Settings and translate windows is white while the content is dark in the dark theme ([#8](https://github.com/Performant-Labs/kai/issues/8)).
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it: install 0.4.1 by hand (the disk image, the zip, or `scripts/install-release.sh`). Kai 0.2.0 looks in the archived private repository and cannot offer any update.
- Permissions are granted to the app's signing identity. 0.4.1 is signed with the same "Kai Release" certificate as 0.4.0, so the grants should carry over, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from the list in Privacy & Security and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.4.0] - 2026-10-02
<!-- changelog-skip: release PR plumbing, no user-facing change: #33 -->

### Enhancements
- Releases are now signed with a stable self-signed certificate ("Kai Release") instead of ad-hoc, so macOS identifies the app by that certificate and not by the hash of each build (#36). This does not make the app trusted by macOS: Gatekeeper still blocks a browser download (see Known Issues).

### Breaking Changes
- **The app's identifier changed** from `net.dtapp.kai` to `com.performantlabs.kai` (the development app, Kai-dev, from `net.dtapp.kai.dev` to `com.performantlabs.kai.dev`), under Performant Labs' own namespace instead of upstream's (#27). To macOS this is a new app. Grant Accessibility (Device Control and Data Access), Screen Recording and Input Monitoring again in Settings > Shortcuts; the old "Kai" rows stay in Privacy & Security, so remove them. Quit an older Kai before opening this one: the two do not share the single-instance lock, so both would run and fight over the tray and the hotkeys. Kai's own settings and history (`~/.kai`) carry over; the few interface preferences the web view remembers (the last Settings tab, a window's pin) start fresh. Details: `docs/dev-signing.md`.

### Bug Fixes
- The log line Kai writes for each decision of the automatic source switch now shows its words ("[source switch] decision", or "skipped by the window") instead of the raw message key, which 0.3.0 printed because the texts were missing from the language sources. Search the log for `[source switch]` (#29, #30). Nothing else changed since 0.3.0.

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs (at least 3 of 20 translations for one user). The cause is not found yet; Kai logs every decision, so the next miss can be diagnosed ([#16](https://github.com/Performant-Labs/kai/issues/16)).
- Kai's log records the text you select or copy on the hotkey paths (Alt+A and the copy key) at info level, so it can contain private text; do not paste a log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Screen Recording: macOS may not list Kai in Privacy & Security > Screen & System Audio Recording when you click Grant access (it did not for the development build; for this release it is unverified). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai.
- The title bar of the Settings and translate windows is white while the content is dark in the dark theme ([#8](https://github.com/Performant-Labs/kai/issues/8)).
- The in-app updater has not yet been seen to find a release on a real install, so do not count on it, and this release changes the app's identifier: install 0.4.0 by hand (the disk image, the zip, or `scripts/install-release.sh`). Kai 0.2.0 looks in the archived private repository and cannot offer any update.
- Permissions must be granted again once after installing 0.4.0 (the identifier changed). Releases are now signed with a stable certificate, so later updates should keep them, but that is not yet verified on other Macs ([#36](https://github.com/Performant-Labs/kai/issues/36)); if Alt+A stops copying after an update, remove Kai from the list in Privacy & Security and add it again.
- The certificate is self-signed, so macOS still blocks a copy downloaded with a browser as coming from an unidentified developer: install with `gh release download` and `scripts/install-release.sh`, or run `xattr -dr com.apple.quarantine /Applications/Kai.app`.

## [0.3.0] - 2026-10-01

### Enhancements
- **Visible behaviour change, on by default:** Kai now shows the translate window every time you open it from the Dock or Finder, not only on a later click of the tray or Dock icon (#17). The very first launch on a fresh data folder centres the window. Launching at login stays quiet, with no window, and opening Kai a second time while it runs still brings the window forward. Where macOS cannot say how Kai was launched, the window is shown.
- Settings > Shortcuts re-checks the macOS permissions every 3 seconds while the Settings window is showing, so switching Device Control and Data Access, Screen Recording or Input Monitoring on or off in System Settings changes its row within about 3 seconds, without reopening the page (#14). Checking pauses while Settings is hidden or closed. Input Monitoring now has its own row (it is needed for translate on double Cmd+C), and the note under that switch follows the live permission. A Screen Recording grant still needs Kai to be restarted before Kai sees it (macOS applies it to a running app only after a restart).
- Every decision of the automatic source switch now writes one line to Kai's log (the languages, the confidence, the length, who answered, and why it did or did not switch, never the text), so a missed switch can be diagnosed (#16).
- The in-app updater, the installer and the release scripts now point at the public repository Performant-Labs/kai instead of the archived private one, and the release preflight still refuses upstream dtapps/kai (#196, #26).

### Bug Fixes
- The white flash when a window opens in the dark theme is gone (#15, #22). The window's native colour is chosen from the theme before it draws, each page applies the last saved theme before its first paint, and each window's web view no longer draws its own white background when a hidden window is shown again (Settings flashed white on every open, and the translate window at launch). The colours follow the theme when it changes (System follows the Mac's appearance). Checked in the real app.
- The permission rows in Settings > Shortcuts are clearer (#23): the first row is named Device Control and Data Access, as macOS 27 calls it; a Grant access button shows only while that permission is missing (Input Monitoring is already covered by Device Control and Data Access on macOS 27, so its row shows Granted); and a missing Screen Recording permission says to click + in Screen & System Audio Recording to add Kai, then restart Kai.
- A selection that is only a link no longer switches the language drop-downs because of Spanish words in its path (#16).

### Known Issues
- Alt-A sometimes captures the right Mexican Spanish text but does not switch the language drop-downs (at least 3 of 20 translations for one user). The cause is not found yet; this release logs every decision so the next miss can be diagnosed ([#16](https://github.com/Performant-Labs/kai/issues/16)).
- Kai's log records the text you select or copy on the hotkey paths (Alt+A and the copy key) at info level, so it can contain private text; do not paste a log into an issue without checking it ([#11](https://github.com/Performant-Labs/kai/issues/11)).
- Screen Recording: macOS may not list Kai in Privacy & Security > Screen & System Audio Recording when you click Grant access (it did not for the development build; for this release it is unverified). If Kai is not listed, click + in that list, add Kai, switch it on, then restart Kai.
- The title bar of the Settings and translate windows is white while the content is dark in the dark theme ([#8](https://github.com/Performant-Labs/kai/issues/8)).
- Kai 0.2.0 cannot offer this update: it looks for updates in the archived private repository, which it cannot read. Install 0.3.0 by hand (the disk image, the zip, or `scripts/install-release.sh`); from this release on Kai looks in the public repository.
- Every new build is a new identity to macOS, so the Accessibility grant must be removed and added again after installing one.

## [0.2.0] - 2026-09-29

### Enhancements
- **Visible behaviour change, on by default:** all text in Kai is now 20% larger than before (#195, #205). New in Settings > General > "Text size": smaller and larger buttons step through 80%, 100%, 120%, 140%, 160% and 180% of the old size (20 percentage points per step), and a reset returns to 120%, the new default. It applies to every window immediately, without a restart, and is saved with your other settings; a settings file from before this change reads as 120%, so everyone sees the larger text after updating until they pick another size. Only text grows: spacing, icons and pane proportions stay, and the translate and screenshot windows open 20% wider so the toolbars still fit (a window size you saved by resizing is kept, unless it is narrower than the new minimum, when it starts at the default again). The settings window stays fixed at 1280x800. Native macOS menus and system dialogs do not follow the setting.
- **Visible behaviour change, on by default:** when text arrives in a different language than the pinned source dropdown shows, Kai now switches the source dropdown to that language, makes the old source the target and translates, with no click. It applies to the hotkey, tray and auto-clipboard fill, a paste, and Translate on typed text, and a note under the result says the languages were switched; the swap button undoes it (#200, #201). This reverses #161's "the dropdown never changes" for a pinned source; an Auto source still never switches and keeps its "auto-detected" note. Only text of 20 or more characters and a confident detection switch anything, regional variants (Spanish (Mexico)) are kept, and a switch is never saved as your default languages. Language detection is local on macOS (Apple's NaturalLanguage). Turn it off in Settings > General > "Auto-switch source language".
- New, off by default (macOS only): **translate on double Cmd+C** (#199, #202; moved to Settings > Shortcuts in #213, see ADR-0003 / #122). Turn it on in Settings > Shortcuts > "Translate on double Cmd+C", then press Cmd+C twice within half a second in any app: Kai opens with the copied text filled in and translates it, through the same path as the hotkey and auto-clipboard fills (so #200's source switch applies). It needs the Input Monitoring permission, which Kai requests when you switch the option on; if it is missing, Kai says to enable it under System Settings > Privacy & Security > Input Monitoring. The listener only listens (your Cmd+C is never delayed or changed), keeps no other key, fires only when the clipboard really changed (a Cmd+C with nothing selected does nothing), fires once for three or more quick presses, ignores Kai's own simulated copy, and never translates a copy made in a password manager or keychain app (1Password, Bitwarden, Dashlane, LastPass, Keychain Access, Passwords) or one marked concealed/transient. The 500 ms window is fixed for now; an adjustable window and Windows support are follow-ups.
- New, off by default (macOS only, needs Apple Intelligence): **correct grammar and wording** (#208, #210). Tick "Correct grammar and wording" in the translate window's toolbar and, when text arrives with a pinned source language, Apple's on-device model first fixes its grammar, agreement, tense and word choice, keeping the regional variant (Mexican Spanish stays Mexican Spanish), and replaces mixed-in foreign words (Spanish with English in it becomes Spanish). The corrected text is what gets translated; your original stays in the source pane, the result pane lists what changed, and one button translates the original instead. Nothing leaves the Mac, and nothing is remembered as a default. The checkbox is disabled, with the reason as its tooltip, when the model cannot run (Apple Intelligence off, model not ready, unsupported Mac or OS). It does nothing for an Auto source or for text under 8 characters. **Unverified:** how good the model's Mexican Spanish is has not been judged yet; it is the first thing the owner's real use will show (phase 1 of #208).
- When the macOS Accessibility permission is missing (shown as "Device Control and Data Access" on macOS 27), Alt+A and the tray input entry now say so instead of failing like "nothing selected" (#194, #211, #215, #216, #218). Before sending the simulated Cmd+C Kai checks the permission; if it is missing it sends no key and leaves your clipboard untouched, shows the translate window, and shows one short message: "Kai can't copy your selection. Turn on Kai in Privacy & Security > Device Control and Data Access." The message is shown at most once every 3 minutes, so repeated presses do not repeat it; in between the window still opens. Settings > Shortcuts shows a one-line note under the Accessibility row when it is not granted. If the permission is granted but nothing was copied, you still get the usual "couldn't capture the selection" message. Kai never asks for the permission by itself: the "Grant access" button does that. Confirmed on a real build: with Kai removed from the list, Alt+A showed the message, and after granting, Kai read the permission as granted.
- The in-app updater no longer looks at upstream Kai's releases, so it can no longer offer an upstream build over this one. It checks this fork instead (#178, #193). This fork's repository is private, so for now the check finds nothing and stays silent: updates are not available until releases are published somewhere public, and each release is installed by hand.
- The China mirror (cnb.cool) update source is removed. A saved "cnb" update-source setting is reset to the default on the next launch (#178).

- Releases now come with a disk image (.dmg) next to the zip and a `SHA256SUMS` file covering them, and `scripts/install-release.sh` installs a release without the macOS "unidentified developer" quarantine block (#190, #191): run `scripts/install-release.sh vX.Y.Z`, or `--from FILE` for a file you downloaded in a browser. It verifies the checksum and signature, will not replace a running Kai, and clears the stale Accessibility grant only when the code changed.
- Each release also carries `updater-Kai-X.Y.Z-darwin-arm64.zip`, a byte-identical copy of the zip under the file name the in-app updater requires (#196, #212); the installer ignores it. It does not make updates work by itself: installed apps still find no update while the repository is private.
- For developers: a build can be signed with a stable local certificate (`KAI_SIGN_IDENTITY="Kai Dev"`) so macOS permission grants survive rebuilds instead of resetting on every one (#192, #219); see `docs/dev-signing.md`. Release builds are still signed ad-hoc.
- A `LICENSE` file (upstream Kai's MIT text) is now in the repository (#198).

### Bug Fixes
- Settings > Shortcuts: the Screen Recording **Grant access** button now asks macOS for the permission before opening the pane. Before, it only opened the pane, and macOS lists an app there only after the app has asked, so Kai never appeared in the list and there was nothing to switch on. (Screenshot translation needs this permission.) Confirmed on a real build: Kai now appears in the list and can be switched on (#217).
- Settings > Shortcuts showed the Accessibility and Screen Recording rows as "Granted" whatever the real permission was, because Kai read the permission answer wrongly and treated every reply as "granted" (a bug inherited from upstream Kai). The rows now show the real state, and the missing-permission message from #194 (Alt+A and the tray input entry) now appears when the permission is really missing (#215). An answer that cannot be read is never shown as "Granted" in Settings, and never blocks a capture. Confirmed on a real build: the rows show "Not granted" until Kai is granted, and the missing-permission message appears.
- Controls that show Kai's own instant tooltip (the correction checkbox, the pin and auto-clipboard buttons, the three text-size buttons) no longer also show a second, native macOS tooltip, and the correction checkbox's tooltip is no longer pushed off the window's left edge (#214).
- Long toast messages (the missing-permission and double Cmd+C permission messages) are drawn as a rounded box that wraps its text, not as an ellipse with the text spilling out of it (#216).
- The permission messages (the Accessibility row's note, both toasts and the note under the double Cmd+C switch) are one short sentence each instead of four or five lines (#218).

### Known Issues
- Every new build of Kai is a new identity to macOS, and release builds are signed ad-hoc, so after installing one the Accessibility grant (and Screen Recording, and Input Monitoring) must be granted again. Kai says so when Accessibility is missing (#194, #215). Developers can avoid it with a stable local certificate (#192, #219); a downloaded release cannot.
- The in-app updater finds no update, whatever is released, until releases are readable without a login: this fork's repository is private (#196, #178). Install each release by hand or with `scripts/install-release.sh`.
- The Alt+A, tray and auto-clipboard paths write the text you copied or selected into Kai's own log (`~/.kai/logs/kai.log`) at info level. Nothing is sent anywhere, but treat that log as containing what you copied (#203).
- Correct grammar and wording is unproven on real Mexican Spanish. In the one check, Apple's model fixed a missing accent and replaced a mixed-in English phrase, but left a wrong verb tense ("nosotros vamos" for "fuimos") alone, so it does not catch every grammar error (#208).
- Screenshot translation (Alt+S) text does not go through the automatic source switch or the grammar correction (#200, #208).
- Translate on double Cmd+C ignores a real Cmd+C of yours made within half a second of Kai's own copy for Alt+A, and the password-manager list is best effort (Dashlane's bundle IDs are unconfirmed). It was tried once in the owner's testing and not in every app (#199).
- Running an older Kai (for example 0.1.0) against the same `~/.kai` settings folder as 0.2.0 appears to have reset 0.2.0's switches (translate on double Cmd+C, correct grammar). One observation, cause not proven.
- Alt+A can still miss selected text in Chrome (for example a Google Sheets cell). A probe found the simulated Cmd+C fails against a Chrome text field at every key delay tried. Not re-tested on 0.2.0.
- After shrinking the translate window, quitting and relaunching, one report said the window did not appear (possibly behind other windows). It was not reproduced, and not re-tested on 0.2.0 (#175).
- Apple's on-device engine can add blank lines between translated lines of multi-line input. Believed to be Apple's own behavior; not confirmed against another engine, and not re-tested on 0.2.0 (#173).
- The Baidu engine keeps only the first entry of Baidu's response (`internal/engine/baidu.go`), so if Baidu returns one entry per line, multi-line text loses every line after the first. Baidu's real response was not tested (#146).
- The Settings window was reported to disappear when Kai loses focus. That was filed against the old menu-bar-only mode; the Dock icon change (#165) may have fixed it, and it has not been re-tested on 0.2.0 (#154).

## [0.1.0] - 2026-09-29
<!-- changelog-skip: PRs deliberately not listed (CI, test-harness and i18n-key-check plumbing, and a groundwork PR replaced by #147): #4 #21 #27 #37 #71 -->

### Enhancements
- Two-pane, side-by-side translate window (#10).
- The translate window stays above other apps until it is hidden (#39).
- Each engine's failure reason is shown (#42), and a failed translation says why (#96).
- Spanish (Mexico), Portuguese (Brazil) and Portuguese (Portugal) can be chosen as source and target, with each engine's support taken from the backend (#43, #52). Choosing a dialect once makes later auto-detected Spanish or Portuguese use it (#53).
- Swap moves the result into the source and reverse-translates, dialect-aware (#13).
- New installs translate into English by default, and a saved target that cannot be used falls back to it (#44); a target you saved is never rewritten. When source and target language match, the source text is shown with a short note (#80).
- Clicking the tray icon opens the translate window, and a gear icon there opens Settings (#69).
- The translate window keeps the last source and target text and language choices across close and reopen (#81).
- English is the default interface language; "auto" follows the system (#77).
- Long source text is split per engine's input budget and the translation reassembled (#84).
- Per-engine input budgets, plus an opt-in Apple size probe; Apple's input limit measured at 18,200 characters (#83, #119).
- Apple translation no longer waits a fixed 20 seconds and can be cancelled (#111); no engine has a fixed time limit, progress is shown and any request can be cancelled (#109).
- Apple's behavior at large sizes is measured and recorded: output quality by input size and the wait after a cancel (#152, #153, #155, #156, #157, #158; see `docs/engine-limits.md` and `docs/quality-limits.md`).
- Undo and redo for the source text (typing, Clear, swap, fills) (#118).
- The source and result panes show real text: paragraph breaks and spacing kept, selection and caret kept (#95, #144).
- Auto source detection shows what was detected (#11). A pinned source language that does not match the text is corrected from a single call; the dropdown never changes, a note under the result names the detected language, and its Auto entry reads "Detected" (#161). Since #200 a pinned source does change: see Unreleased.
- Language dropdowns lead with English, Spanish (Mexico), Portuguese (Portugal); Cmd+Enter translates; the source and result pane headers match in height; tooltips explain the pin and clipboard buttons (#165).
- Kai has a Dock icon and appears in Cmd+Tab (#165).
- The Translate button shows a Cmd+Enter hint; the translate window's size is remembered across launches; tooltips describe what each button does; the Apple translation session is prepared at launch and reused (#173).
- The settings window is a fixed size (#175).

### Bug Fixes
- Launch no longer aborts because of semicolons in SQL comments (#64).
- An idle translate window no longer shows "Translation failed" (#81), and a restored window no longer shows a failure that belongs to a previous run's request (#116).
- Windows are opted out of macOS window-state restoration so a previously open window should not reappear at launch (#163). Not yet confirmed by a kill-and-relaunch test.
- Launch no longer crashes about a second in on macOS (a regression from #163, fixed in #167).
- Alt+A waits for the clipboard to change instead of reading it once 120 ms after the copy, an overlapping hotkey press no longer races the first on the clipboard, and a copy that fails shows a message instead of translating stale text (#173, #175).

### Known Issues
- Alt+A can still miss selected text in Chrome (for example a Google Sheets cell). A probe found the simulated Cmd+C fails against a Chrome text field at every key delay tried, so the fixes above may not help there. WhatsApp got the race fix but was not tested inside WhatsApp itself (#175).
- After shrinking the translate window, quitting and relaunching, one report said the window did not appear (possibly behind other windows). It was not reproduced (#175).
- Apple's on-device engine can add blank lines between translated lines of multi-line input. Believed to be Apple's own behavior; not confirmed against another engine (#173).
- The Baidu engine keeps only the first entry of Baidu's response (`internal/engine/baidu.go`), so if Baidu returns one entry per line, multi-line text loses every line after the first. Baidu's real response was not tested (#146).
- The Settings window was reported to disappear when Kai loses focus. That was filed against the old menu-bar-only mode; the Dock icon change (#165) may have fixed it, and it has not been re-tested (#154).
- The in-app updater is hardcoded to upstream `dtapps/kai` and can offer an upstream build over this one. Decline the update prompt (#178). Fixed after 0.1.0: see [Unreleased].
- Every new build is a new identity to macOS, so the Accessibility grant must be removed and added again after installing one. Kai now says so when the permission is missing (see #194 under [Unreleased]); the stable-signing fix is #192.
