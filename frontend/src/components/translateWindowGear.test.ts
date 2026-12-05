import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #69: the translate window has a gear that opens Settings. Issue #139: this used to be a
// regex over TranslateWindow.svelte's source; it now mounts the REAL component in jsdom with only
// the Wails boundary faked, so clicking the rendered gear must actually call ShowSettings. (The
// Settings-close re-pin is covered on the mounted window in translateWindowPinDefault.test.ts.)

const h = vi.hoisted(() => ({
  emit: vi.fn(),
  showSettings: vi.fn(async () => {}),
  getConfig: vi.fn(async () => ({ default_from: 'en', default_to: 'fr', auto_clipboard: false })),
}));

vi.mock('@wailsio/runtime', () => ({
  Events: {
    On: () => () => {},
    Emit: (...args: unknown[]) => h.emit(...args),
  },
  Window: {
    SetAlwaysOnTop: vi.fn(async () => {}),
    Name: async () => 'translate',
  },
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', () => ({
  TranslateMulti: vi.fn(),
  CancelTranslate: vi.fn(async () => true),
  PlanSourceSwitch: vi.fn(async () => ({ switched: false, from: '', to: '' })),
  ReportSourceSwitchSkipped: vi.fn(async () => {}),
  CorrectSource: vi.fn(),
  CommitAutoHistory: vi.fn(),
  CorrectionAvailability: async () => ({ available: true, reason: '' }),
  BackTranslate: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: vi.fn(async () => {}),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: () => h.showSettings(),
  ShowHistory: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/enginewrapper.ts', () => ({
  GetEngines: async () => [{ value: 'google', name: 'Google', kind: 'translate', supported: true }],
  GetAllEngines: async () => [
    {
      id: 1,
      value: 'google',
      name: 'Google',
      kind: 'translate',
      enabled: true,
      supported: true,
      target_languages: ['en', 'fr', 'es'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'fr', 'es'].map((v) => ({ value: v, name: v })),
  GetConfig: () => h.getConfig(),
  SaveConfig: vi.fn(async () => {}),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));

import TranslateWindow from './TranslateWindow.svelte';

let app: Record<string, unknown> | undefined;
let target: HTMLElement;

const flush = async () => {
  for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(0);
  flushSync();
};

// The gear is the one button labelled (aria-label) "Settings"; the error panel's Settings button
// carries the word as visible text instead and is not rendered here.
const gears = () =>
  [...target.querySelectorAll('button')].filter(
    (b) => b.getAttribute('aria-label') === en.titlebar.settings,
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  h.emit.mockReset();
  h.showSettings.mockReset();
  target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(TranslateWindow, { target });
  await flush();
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
  vi.useRealTimers();
});

describe('translate window gear button, mounted', () => {
  it('renders once, labelled Settings with the descriptive settingsHint tooltip (issue #173)', () => {
    expect(gears()).toHaveLength(1);
    const gear = gears()[0];
    expect(gear.getAttribute('title')).toBe(en.titlebar.settingsHint);
    expect(en.titlebar.settingsHint).not.toBe(en.titlebar.settings);
  });

  it('a click opens Settings through ShowSettings, once, and emits no event', async () => {
    h.emit.mockReset();
    gears()[0].click();
    await flush();
    expect(h.showSettings).toHaveBeenCalledTimes(1);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it('is a non-draggable icon button at the swap button size (not --sm)', () => {
    const gear = gears()[0];
    expect(gear.classList.contains('u-icon-btn')).toBe(true);
    expect(gear.classList.contains('u-no-drag')).toBe(true);
    expect(gear.classList.contains('u-icon-btn--sm')).toBe(false);
    expect(gear.querySelector('svg')?.getAttribute('width')).toBe('16');
  });
});

describe('translate window gear labels', () => {
  it('has non-empty, distinct en-US and zh-CN labels', () => {
    const enT = (en.titlebar as Record<string, string>).settings;
    const zhT = (zh.titlebar as Record<string, string>).settings;
    expect(enT).toBeTruthy();
    expect(zhT).toBeTruthy();
    expect(zhT).not.toBe(enT);
  });
});
