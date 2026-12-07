import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Issue #8 (collector item): Cmd+, opens Settings in every Kai window, the Settings window itself
// included; a press there re-runs the same ShowSettings binding the gear and the tray use, whose
// showAndFocus just refocuses it (and the Go side lowers a pinned translate window, #69).
// Issue #139: the REAL Settings window is mounted (it shows the General tab first), with this
// folder's fakes: the generated bindings and the Wails runtime. The translate and screenshot
// windows are in ../settingsShortcutWiring.test.ts.

const h = vi.hoisted(() => ({
  showSettings: vi.fn(async () => {}),
  emit: vi.fn(),
}));

vi.mock('@wailsio/runtime', () => ({
  Events: { On: () => () => {}, Emit: (...a: unknown[]) => h.emit(...a) },
  Window: {},
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetConfig: async () => ({ language: 'en-US', theme: 'auto' }),
  SaveConfig: vi.fn(async () => {}),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/appservice.ts', () => ({
  GetVersion: async () => '0.5.0',
  IsDevBuild: async () => false,
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: () => h.showSettings(),
}));
vi.mock('../../utils/analytics', () => ({ track: vi.fn() }));

import Settings from '../Settings.svelte';

let app: Record<string, unknown> | undefined;
let target: HTMLElement;
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
  flushSync();
};
const press = (init: KeyboardEventInit) => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
};

beforeEach(async () => {
  localStorage.clear();
  h.showSettings.mockClear();
  h.emit.mockClear();
  target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(Settings, { target });
  await settle();
});
afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
});

describe('Cmd+, in the Settings window (issue #8)', () => {
  it('runs ShowSettings once and takes the key; no event is emitted for it', async () => {
    const e = press({ key: ',', metaKey: true });
    await settle();
    expect(e.defaultPrevented).toBe(true);
    expect(h.showSettings).toHaveBeenCalledTimes(1);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('not while an IME composition is open, and a non-match falls through untouched', async () => {
    for (const init of [
      { key: ',', metaKey: true, isComposing: true },
      { key: ',', ctrlKey: true },
      { key: ',', metaKey: true, altKey: true },
      { key: ',', metaKey: true, shiftKey: true },
      { key: ',' },
    ]) {
      const e = press(init);
      await settle();
      expect(e.defaultPrevented, JSON.stringify(init)).toBe(false);
    }
    expect(h.showSettings).not.toHaveBeenCalled();
  });
});
