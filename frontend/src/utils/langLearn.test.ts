import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { learnFromSelection } from './langLearn.ts';

// issue #53: an explicit language selection must reach the backend preference store. The contract
// is pinned in two parts: the shared helper's behavior, and the wiring in the two windows whose
// selects call it. Issue #139: the wiring part used to regex the .svelte sources; it now mounts the
// REAL TranslateWindow and ScreenshotWindow in jsdom (only the Wails boundary faked) and changes
// their selects, so a select that stops teaching, or a swap / saved default that starts, fails here.

const h = vi.hoisted(() => {
  const handlers = new Map<string, Array<(e: { data: unknown }) => void>>();
  return {
    handlers,
    fire(name: string, data?: unknown) {
      for (const cb of handlers.get(name) ?? []) cb({ data });
    },
    learn: vi.fn(async (_l: string) => {}),
    translate: vi.fn(async (req: { request_id: string }) => ({
      engines: ['google'],
      request_id: req.request_id,
    })),
    config: { default_from: 'en', default_to: 'fr', auto_clipboard: false } as Record<
      string,
      unknown
    >,
  };
});

vi.mock('@wailsio/runtime', () => ({
  Events: {
    On: (name: string, cb: (e: { data: unknown }) => void) => {
      h.handlers.set(name, [...(h.handlers.get(name) ?? []), cb]);
      return () =>
        h.handlers.set(
          name,
          (h.handlers.get(name) ?? []).filter((x) => x !== cb),
        );
    },
    Emit: vi.fn(),
  },
  Window: {
    SetAlwaysOnTop: vi.fn(async () => {}),
    Name: async () => 'translate',
    Close: vi.fn(),
  },
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', () => ({
  TranslateMulti: (req: { request_id: string }) => h.translate(req),
  CancelTranslate: vi.fn(async () => true),
  PlanSourceSwitch: vi.fn(async () => ({ switched: false, from: '', to: '' })),
  ReportSourceSwitchSkipped: vi.fn(async () => {}),
  CorrectSource: vi.fn(),
  CommitAutoHistory: vi.fn(),
  CorrectionAvailability: async () => ({ available: true, reason: '' }),
  BackTranslate: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: (l: string) => h.learn(l),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: vi.fn(),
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
      target_languages: ['en', 'es-MX', 'fr', 'de'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'es-MX', 'fr', 'de'].map((v) => ({ value: v, name: v })),
  GetConfig: async () => ({ ...h.config }),
  SaveConfig: vi.fn(async () => {}),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));

import TranslateWindow from '../components/TranslateWindow.svelte';
import ScreenshotWindow from '../components/ScreenshotWindow.svelte';
import { EventScreenshotOCR } from './events';
import { en } from '../i18n/en-US.ts';

describe('learnFromSelection', () => {
  it('passes the picked value to the learn function, exactly once', async () => {
    const seen: string[] = [];
    await learnFromSelection(
      'es-MX',
      async (lang) => {
        seen.push(lang);
      },
      () => {},
    );
    expect(seen).toEqual(['es-MX']);
  });

  it('reports a failing learn call through onError and does not throw', async () => {
    const boom = new Error('binding failed');
    const errors: unknown[] = [];
    await expect(
      learnFromSelection(
        'pt-BR',
        async () => {
          throw boom;
        },
        (e) => errors.push(e),
      ),
    ).resolves.toBeUndefined();
    expect(errors).toEqual([boom]);
  });
});

// Wiring on the mounted windows: a pick in either select teaches the picked value, exactly once.
// The TranslateWindow's "swap and saved defaults never teach" is pinned on the mounted window in
// mountedSourceSwitch.test.ts (and the mount itself teaches nothing, below).
describe('language select wiring, mounted', () => {
  let app: Record<string, unknown> | undefined;
  let target: HTMLElement;

  const flush = async () => {
    for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(0);
    flushSync();
  };
  const select = (label: string) =>
    target.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement;
  const pick = async (label: string, value: string) => {
    const el = select(label);
    expect(el, `select "${label}"`).not.toBeNull();
    el.value = value;
    expect(el.value, `option ${value} in "${label}"`).toBe(value);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
  };
  const swapBtn = () =>
    target.querySelector(`button[aria-label="${en.translate.swap}"]`) as HTMLButtonElement;

  async function mountWindow(component: typeof TranslateWindow | typeof ScreenshotWindow) {
    target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(component, { target });
    await flush();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    localStorage.clear();
    h.handlers.clear();
    h.learn.mockClear();
    h.translate.mockClear();
  });

  afterEach(() => {
    if (app) unmount(app);
    app = undefined;
    target?.remove();
    vi.useRealTimers();
  });

  it('TranslateWindow: picking a source and then a target teaches each pick, once', async () => {
    await mountWindow(TranslateWindow);
    expect(h.learn).not.toHaveBeenCalled(); // loading the saved pair teaches nothing
    await pick(en.translate.from, 'es-MX');
    expect(h.learn.mock.calls).toEqual([['es-MX']]);
    await pick(en.translate.to, 'de');
    expect(h.learn.mock.calls).toEqual([['es-MX'], ['de']]);
  });

  it('ScreenshotWindow: the source and target selects teach; loading defaults and swapping do not', async () => {
    await mountWindow(ScreenshotWindow);
    // The language bar renders once OCR has produced text.
    h.fire(EventScreenshotOCR, {
      request_id: 'r1',
      image: '',
      text: 'hola',
      to: 'fr',
      translations: [],
    });
    await flush();
    expect(select(en.translate.from).value).toBe('en'); // the saved defaults were loaded
    expect(h.learn).not.toHaveBeenCalled();

    await pick(en.translate.from, 'es-MX');
    expect(h.learn.mock.calls).toEqual([['es-MX']]);
    await pick(en.translate.to, 'de');
    expect(h.learn.mock.calls).toEqual([['es-MX'], ['de']]);

    swapBtn().click();
    await flush();
    expect(select(en.translate.from).value).toBe('de'); // the swap happened
    expect(select(en.translate.to).value).toBe('es-MX');
    expect(h.learn).toHaveBeenCalledTimes(2); // and taught nothing
  });
});
