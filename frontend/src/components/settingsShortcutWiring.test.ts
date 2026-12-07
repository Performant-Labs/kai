import { describe, expect, it, vi } from 'vitest';

// Issue #8 (collector item, quoted): "Cmd+, opens the Settings window, the standard macOS shortcut
// for an app's settings. Today Settings opens from the gear button in the translate window and from
// the tray menu (both end in `windowSvc.ShowSettings`, which also lowers a pinned translate window).
// Wire the shortcut like Cmd+Y for History …, keep the pinned-window levelling …". Routing through
// ShowSettings is what keeps the pinned-window levelling (the Go side lowers a pinned translate
// window on that path, #69). The key semantics are behaviour-tested in
// utils/settingsShortcut.test.ts. Issue #139: the REAL translate and screenshot windows are mounted
// and only the Wails boundary is faked (testing/wailsHarness.ts); the Settings window, which mounts
// the settings tabs, is in settings/settingsWindowShortcut.test.ts with that folder's fakes.

vi.mock('@wailsio/runtime', async () => (await import('./testing/wailsHarness')).runtimeModule());
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', async () =>
  (await import('./testing/wailsHarness')).translateWrapperModule(),
);
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', async () =>
  (await import('./testing/wailsHarness')).configWrapperModule(),
);
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/enginewrapper.ts', async () =>
  (await import('./testing/wailsHarness')).engineWrapperModule(),
);
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', async () =>
  (await import('./testing/wailsHarness')).langprefWrapperModule(),
);
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', async () =>
  (await import('./testing/wailsHarness')).windowWrapperModule(),
);

import TranslateWindow from './TranslateWindow.svelte';
import ScreenshotWindow from './ScreenshotWindow.svelte';
import { flush, keydown, mountComponent, useWailsHarness, wails } from './testing/wailsHarness';

useWailsHarness();

const CMD_COMMA = { key: ',', metaKey: true };

for (const [name, component, windowName] of [
  ['the translate window', TranslateWindow, 'translate'],
  ['the screenshot window', ScreenshotWindow, 'screenshot'],
] as const) {
  describe(`Cmd+, opens Settings in ${name} (issue #8)`, () => {
    async function start() {
      wails.windowName = windowName;
      await mountComponent(component);
    }

    it('Cmd+, anywhere in the window opens Settings through ShowSettings, once, and takes the key', async () => {
      await start();
      const e = keydown(CMD_COMMA, document.body);
      await flush();
      expect(e.defaultPrevented).toBe(true);
      expect(wails.showSettings).toHaveBeenCalledTimes(1);
    });

    it('never through another path: no event is emitted for it (the levelling comes from ShowSettings)', async () => {
      await start();
      wails.emit.mockClear();
      keydown(CMD_COMMA);
      await flush();
      expect(wails.emit).not.toHaveBeenCalled();
    });

    it('not while an IME composition is open', async () => {
      await start();
      keydown({ ...CMD_COMMA, isComposing: true });
      await flush();
      expect(wails.showSettings).not.toHaveBeenCalled();
    });

    it('a non-match falls through untouched: Ctrl+, Alt+Cmd+, Shift+Cmd+, and a plain comma do nothing', async () => {
      await start();
      for (const init of [
        { key: ',', ctrlKey: true },
        { key: ',', metaKey: true, altKey: true },
        { key: ',', metaKey: true, shiftKey: true },
        { key: ',' },
      ]) {
        const e = keydown(init);
        await flush();
        expect(e.defaultPrevented, JSON.stringify(init)).toBe(false);
      }
      expect(wails.showSettings).not.toHaveBeenCalled();
    });
  });
}
