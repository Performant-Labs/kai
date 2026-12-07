import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #13: the translate window's swap is dialect-aware and reverse-translates. Issue #139: the
// REAL window is mounted; only the Wails boundary is faked (testing/wailsHarness.ts). The pair
// rules themselves are pinned in utils/swapLangs.test.ts; Undo after a swap in
// mountedTextAreas.test.ts; the swap after an automatic switch in mountedSourceSwitch.test.ts.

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
import {
  click,
  fill,
  land,
  lastRequest,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const swapBtn = () =>
  target.querySelector(`button[aria-label="${en.translate.swap}"]`) as HTMLButtonElement;
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;
const toSel = () =>
  target.querySelector(`select[aria-label="${en.translate.to}"]`) as HTMLSelectElement;
const source = () => target.querySelector('textarea') as HTMLTextAreaElement;

beforeEach(() => autoTranslateOn.set(false));

async function start(config: Record<string, unknown> = {}) {
  wails.config = { ...wails.config, ...config };
  target = await mountComponent(TranslateWindow);
}

describe('translate window swap', () => {
  it('exchanges the pair, moves the displayed result into the input and translates it back', async () => {
    await start({ default_from: 'es', default_to: 'en' });
    await fill('Hola');
    await land('apple', 'Hello');
    wails.translate.mockClear();
    await click(swapBtn());
    expect([fromSel().value, toSel().value]).toEqual(['en', 'es']);
    expect(source().value).toBe('Hello');
    expect(wails.translate).toHaveBeenCalledTimes(1);
    expect(lastRequest()).toMatchObject({ text: 'Hello', from: 'en', to: 'es', trigger: 'swap' });
  });

  it('an Auto source takes the language the engine detected, never a hard-coded Chinese fallback', async () => {
    await start({ default_from: 'auto', default_to: 'en' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es' });
    await click(swapBtn());
    expect([fromSel().value, toSel().value]).toEqual(['en', 'es']);
  });

  it('persists the new pair and never teaches the variant store', async () => {
    await start({ default_from: 'es', default_to: 'en' });
    await fill('Hola');
    await land('apple', 'Hello');
    wails.saveConfig.mockClear();
    await click(swapBtn());
    expect(wails.saveConfig).toHaveBeenCalledTimes(1);
    expect(wails.saveConfig.mock.calls[0][0]).toMatchObject({
      default_from: 'en',
      default_to: 'es',
    });
    expect(wails.learn).not.toHaveBeenCalled();
  });

  it('with no text on screen the input stays as it is', async () => {
    await start({ default_from: 'es', default_to: 'en' });
    await click(swapBtn());
    expect([fromSel().value, toSel().value]).toEqual(['en', 'es']);
    expect(source().value).toBe('');
    expect(wails.translate).not.toHaveBeenCalled();
  });

  it('the swap button is disabled when no swap is possible, keeping its label and title', async () => {
    // Auto source and nothing detected yet: there is nothing to exchange.
    await start({ default_from: 'auto', default_to: 'en' });
    expect(swapBtn().disabled).toBe(true);
    expect(swapBtn().getAttribute('title')).toBe(en.translate.swap);
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es' });
    expect(swapBtn().disabled).toBe(false);
    expect(swapBtn().getAttribute('aria-label')).toBe(en.translate.swap);
    expect(swapBtn().getAttribute('title')).toBe(en.translate.swap);
  });

  it('a detected language the target list does not hold cannot be swapped in (#52)', async () => {
    // 'fr' is detected, but the loaded language list has no 'fr'.
    await start({ default_from: 'auto', default_to: 'en' });
    await fill('Bonjour');
    await land('apple', 'Hello', { from: 'fr' });
    expect(swapBtn().disabled).toBe(true);
  });

  it('a detected language no enabled engine can translate into cannot be swapped in (#52)', async () => {
    // 'es' is in the language list, but neither engine can translate into it.
    wails.engines = wails.engines.map((e) => ({ ...e, target_languages: ['en'] }) as typeof e);
    await start({ default_from: 'auto', default_to: 'en' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es' });
    expect(swapBtn().disabled).toBe(true);
  });
});
