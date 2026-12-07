import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../i18n/en-US.ts';

// Issue #48: the clear-context shortcut is configured in Settings > Shortcuts: a field, a Record
// button and a Reset button; validated before anything is saved, kept in localStorage, broadcast to
// the translate window. Issue #139: the REAL ShortcutsTab.svelte is mounted with this folder's fakes
// (moved here from contextChatWiring.test.ts, which read the tab's source). The translate window's
// side of the broadcast is in contextChatWiring.test.ts.

const h = vi.hoisted(() => ({
  emit: vi.fn(),
  error: vi.fn(async (_o: unknown): Promise<void> => {}),
}));

vi.mock('@wailsio/runtime', () => ({
  Events: { On: () => () => {}, Emit: (...a: unknown[]) => h.emit(...a) },
  Window: { Name: async () => 'settings' },
  Dialogs: { Info: vi.fn(), Error: (o: unknown) => h.error(o) },
  System: { IsMac: () => true, IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetConfig: async () => ({ double_copy_translate: false }),
  SaveConfig: vi.fn(async () => {}),
  GetDoubleCopyStatus: async () => 'off',
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/appservice.ts', () => ({
  CheckAccessibility: async () => true,
  OpenAccessibilitySettings: vi.fn(async () => {}),
  CheckScreenRecording: async () => true,
  OpenScreenRecordingSettings: vi.fn(async () => {}),
  CheckInputMonitoring: async () => true,
  OpenInputMonitoringSettings: vi.fn(async () => {}),
}));
vi.mock('../../utils/analytics', () => ({ track: vi.fn() }));

import ShortcutsTab from './ShortcutsTab.svelte';
import { historyShortcut } from '../../stores/historyShortcut';
import { clearContextShortcut } from '../../stores/clearContextShortcut';

let app: Record<string, unknown> | undefined;
let target: HTMLElement;
const flush = async () => {
  for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(0);
  flushSync();
};
const byId = (id: string) => target.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const field = () => byId('clear-context-key') as HTMLInputElement | null;
const type = (v: string) => {
  field()!.value = v;
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
};
const save = async () => {
  const b = [...target.querySelectorAll('button')].find((x) =>
    x.className.includes('u-btn--primary'),
  ) as HTMLButtonElement;
  b.click();
  await flush();
};
const stored = () => {
  let v = '';
  clearContextShortcut.subscribe((x) => (v = x))();
  return v;
};

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  h.emit.mockClear();
  h.error.mockClear();
  historyShortcut.set('Cmd+Y');
  clearContextShortcut.set('Cmd+Shift+K');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(ShortcutsTab, { target });
  await flush();
});
afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
  vi.useRealTimers();
});

describe('Settings > Shortcuts: the clear-context shortcut (issue #48)', () => {
  it('has a field showing the shortcut in use, and Reset brings back Cmd+Shift+K', async () => {
    expect(field()!.value).toBe('Cmd+Shift+K');
    type('Cmd+Shift+J');
    await flush();
    (byId('clear-context-reset') as HTMLButtonElement).click();
    await flush();
    expect(field()!.value).toBe('Cmd+Shift+K');
  });

  it('Record writes the pressed combination into the field, like the other shortcuts', async () => {
    (byId('clear-context-record') as HTMLButtonElement).click();
    await flush();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', altKey: true, bubbles: true }));
    await flush();
    expect(field()!.value).toBe('Alt+J');
  });

  it('saves a valid combo canonically, stores it and broadcasts it to the translate window', async () => {
    type('cmd+shift+j');
    await save();
    expect(h.error).not.toHaveBeenCalled();
    expect(stored()).toBe('Cmd+Shift+J');
    expect(h.emit).toHaveBeenCalledWith('kai:clear-context-shortcut:changed', 'Cmd+Shift+J');
  });

  it.each([
    ['j', en.settings.hkClearContextNeedsModifier],
    ['Cmd+', en.settings.hkClearContextNoKey],
    ['Cmd+Z', en.settings.hkClearContextReserved],
  ])('refuses %s with its own message before saving anything', async (combo, message) => {
    type(combo);
    await save();
    expect(h.error).toHaveBeenCalledTimes(1);
    expect(h.error.mock.calls[0][0]).toMatchObject({ Message: message });
    expect(h.emit).not.toHaveBeenCalled();
    expect(stored()).toBe('Cmd+Shift+K');
  });
});
