# [Run E: native macOS behaviour (#155, #176)](https://github.com/Performant-Labs/kai/issues/215)

Run E of epic #198 (wave 1). One pipeline run, one PR.

**Area:** `main.go` window options, hotkey capture

**Needs from the owner:** a hand reproduction on the installed app; both stories are linked with Refs and closed after that check.

## Stories

- [ ] #155 Settings window disappears on app focus loss (menu-bar/accessory app)
- [ ] #176 Alt-A in WhatsApp translates stale clipboard text instead of the highlighted text

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #155: Settings window disappears on app focus loss (menu-bar/accessory app)

_From the story's **Suggested next step** section:_

Reproduce while watching whether the window still exists (e.g. via Mission Control / `wmctrl`-equivalent, or logging `WindowClosing`/any available focus event) rather than assuming it was destroyed, then check `translateWindow` for the same symptom before concluding this is settings-specific.

## #176: Alt-A in WhatsApp translates stale clipboard text instead of the highlighted text

_From the story's **Wanted** section:_

- Alt-A never translates text that was not the current selection. If the copy did not arrive, show that it failed (as the empty-clipboard case does today) instead of translating old clipboard content.
- A test that reproduces the stale-clipboard case with a fake clipboard that never changes after the simulated copy.
- Checked in WhatsApp on a real Mac.

Refs #198

## Source material read

- main.go
