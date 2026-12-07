import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #81: idle pane + retained session. Issue #139: the REAL window is mounted on real
// localStorage; only the Wails boundary is faked (testing/wailsHarness.ts). The validation rules of
// a stored session are pinned in utils/translateSession.test.ts.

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
import { autoTranslateOn } from '../stores/autoTranslate';
import { EventWindowClosing } from '../utils/events';
import {
  buttonLabelled,
  click,
  fill,
  fire,
  flush,
  land,
  mountComponent,
  pick,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const KEY = 'kai:translate:session';
const SYSTEM = en.engine.apple;
let target: HTMLElement;
const source = () => target.querySelectorAll('textarea')[0] as HTMLTextAreaElement;
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;
const toSel = () =>
  target.querySelector(`select[aria-label="${en.translate.to}"]`) as HTMLSelectElement;
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
const dot = (name: string) =>
  target.querySelector(`span[aria-label^="${name}"]`)?.getAttribute('aria-label') ?? null;
const close = async (name: string) => {
  fire(EventWindowClosing, name);
  await flush();
};
const editResult = async (value: string) => {
  const r = target.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
  r.value = value;
  r.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
};

beforeEach(() => autoTranslateOn.set(false));

async function translated() {
  target = await mountComponent(TranslateWindow);
  await fill('Hola');
  await land('google', 'Hello G');
  await land('apple', 'Hello A');
}

describe('closing the translate window retains the session', () => {
  it('keeps the text, the results, a manual edit and the languages', async () => {
    await translated();
    await editResult('Hello, edited');
    await close('translate');
    expect(source().value).toBe('Hola');
    expect(resultText()).toBe('Hello, edited');
    expect([fromSel().value, toSel().value]).toEqual(['es', 'en']);
    expect(stored()).toMatchObject({ input: 'Hola', requested: true, requestedTo: 'en' });
  });

  it('closing Settings or History puts the pin back; another window closing changes nothing here', async () => {
    await translated();
    wails.setAlwaysOnTop.mockClear();
    await close('settings');
    expect(wails.setAlwaysOnTop).toHaveBeenCalledTimes(1);
    await close('history');
    expect(wails.setAlwaysOnTop).toHaveBeenCalledTimes(2);
    await close('screenshot');
    expect(wails.setAlwaysOnTop).toHaveBeenCalledTimes(2);
    expect(source().value).toBe('Hola');
    expect(resultText()).toBe('Hello A');
  });
});

describe('session retention', () => {
  it('a stored session is shown when the window opens', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        input: 'Hola',
        results: { apple: { engine: 'apple', result: 'Hello', from: 'es', to: 'en' } },
        requestedTo: 'en',
        requested: true,
      }),
    );
    target = await mountComponent(TranslateWindow);
    expect(source().value).toBe('Hola');
    expect(resultText()).toBe('Hello');
  });

  it('a stored value that is not a valid session opens the empty, idle window', async () => {
    localStorage.setItem(KEY, JSON.stringify({ input: 42, results: 'x' }));
    target = await mountComponent(TranslateWindow);
    expect(source().value).toBe('');
    expect(resultText()).toBeNull();
    expect((target.textContent ?? '').includes(en.translate.failed)).toBe(false);
  });

  it('stores the text, the results, the requested target and the marker, under its key, as they change', async () => {
    await translated();
    const s = stored();
    expect(Object.keys(s).sort()).toEqual(['input', 'requested', 'requestedTo', 'results']);
    expect(s.input).toBe('Hola');
    expect(s.requestedTo).toBe('en');
    expect(s.requested).toBe(true);
    expect(s.results.apple.result).toBe('Hello A');
    expect(s.results.google.result).toBe('Hello G');
  });

  it('never stores the loading state or a manual edit', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    expect(Object.keys(stored()).sort()).toEqual(['input', 'requested', 'requestedTo', 'results']);
    await land('google', 'Hello G');
    await land('apple', 'Hello A');
    await editResult('Hello, edited');
    expect(stored().results.apple.result).toBe('Hello A');
    expect(JSON.stringify(stored())).not.toContain('edited');
  });
});

describe('the request marker and Clear', () => {
  it('a fill replaces the text, translates it and marks the session requested', async () => {
    target = await mountComponent(TranslateWindow);
    expect(stored().requested).toBe(false);
    await fill('Hola');
    expect(source().value).toBe('Hola');
    expect(wails.translate).toHaveBeenCalledTimes(1);
    expect(stored().requested).toBe(true);
  });

  it('Clear resets the text, the results, the requested target and the marker, and the pane is idle', async () => {
    await translated();
    await editResult('Hello, edited');
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(source().value).toBe('');
    expect(resultText()).toBeNull();
    expect(stored()).toEqual({ input: '', results: {}, requestedTo: '', requested: false });
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });

  it('a window that was never asked to translate shows no failure and idle dots', async () => {
    target = await mountComponent(TranslateWindow);
    expect((target.textContent ?? '').includes(en.translate.failed)).toBe(false);
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });
});

describe('languages are retained (through the settings file)', () => {
  it('the window opens on the saved default_from / default_to', async () => {
    wails.config = { ...wails.config, default_from: 'en', default_to: 'es' };
    target = await mountComponent(TranslateWindow);
    expect([fromSel().value, toSel().value]).toEqual(['en', 'es']);
  });

  it('a picked language saves both languages to default_from / default_to, keeping the rest', async () => {
    target = await mountComponent(TranslateWindow);
    await pick(fromSel(), 'auto');
    expect(wails.saveConfig).toHaveBeenCalledTimes(1);
    expect(wails.saveConfig.mock.calls[0][0]).toMatchObject({
      default_from: 'auto',
      default_to: 'en',
      default_engine: 'apple',
    });
  });
});
