import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../i18n/en-US.ts';

// Issue #139: the REAL GeneralTab.svelte, mounted with this folder's fakes (the generated bindings
// and the Wails runtime), for two General-tab assertions that used to read its source:
// - issue #200: the "switch the source language automatically" switch, with its tooltip, is on by
//   default and saves auto_switch_source (from autoSourceSwitch.test.ts);
// - issue #161: the shared lang.auto key keeps serving the interface-language setting (from
//   detectedSourceNote.test.ts), while the translate window's Auto entry reads translate.sourceAuto.

const h = vi.hoisted(() => ({
  config: { language: 'en-US', theme: 'auto' } as Record<string, unknown>,
  saveConfig: vi.fn(),
}));

vi.mock('@wailsio/runtime', () => ({
  Events: { On: () => () => {}, Emit: vi.fn() },
  Window: {},
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetConfig: async () => ({ ...h.config }),
  SaveConfig: async (c: Record<string, unknown>) => {
    await h.saveConfig(c);
    h.config = { ...c };
  },
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/appservice.ts', () => ({
  GetVersion: async () => '0.5.0',
  IsDevBuild: async () => false,
}));
vi.mock('../../utils/analytics', () => ({ track: vi.fn() }));

import GeneralTab from './GeneralTab.svelte';

let app: Record<string, unknown> | undefined;
let target: HTMLElement;
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
  flushSync();
};
const toggle = () =>
  target.querySelector(
    `label[aria-label="${en.settings.autoSwitchSource}"] input`,
  ) as HTMLInputElement;

async function mountTab() {
  target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(GeneralTab, { target, props: { curLang: 'en-US' } });
  await settle();
}

beforeEach(() => {
  h.config = { language: 'en-US', theme: 'auto' };
  h.saveConfig.mockReset();
  h.saveConfig.mockResolvedValue(undefined);
});
afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target?.remove();
});

describe('the automatic source switch setting (issue #200)', () => {
  it('has a switch with its tooltip, on when the config has no value', async () => {
    await mountTab();
    expect(toggle(), 'no switch labelled settings.autoSwitchSource').not.toBeNull();
    expect(toggle().checked).toBe(true);
    expect(toggle().closest('label')!.getAttribute('title')).toBe(en.settings.autoSwitchSourceHint);
  });

  it('is off when the config says off', async () => {
    h.config.auto_switch_source = false;
    await mountTab();
    expect(toggle().checked).toBe(false);
  });

  it('switching it off saves auto_switch_source: false and keeps the rest of the config', async () => {
    await mountTab();
    toggle().click();
    await settle();
    expect(h.saveConfig).toHaveBeenCalledTimes(1);
    expect(h.saveConfig.mock.calls[0][0]).toMatchObject({
      language: 'en-US',
      theme: 'auto',
      auto_switch_source: false,
    });
  });
});

describe('the interface-language setting keeps the shared lang.auto label (issue #161)', () => {
  it('its Auto option reads lang.auto', async () => {
    await mountTab();
    const option = target.querySelector('#lang-sel option[value="auto"]');
    expect(option?.textContent?.trim()).toBe(en.lang.auto);
  });
});
