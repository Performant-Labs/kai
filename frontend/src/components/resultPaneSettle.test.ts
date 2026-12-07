import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// The two result-pane fixes found while hand-testing #82 (the pure rules are in
// utils/resultPaneSettle.test.ts), plus the engine-pick fix. Issue #139: the REAL window is mounted;
// only the Wails boundary is faked (testing/wailsHarness.ts).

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
  advance,
  buttonLabelled,
  click,
  fill,
  land,
  mountComponent,
  pick,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const SYSTEM = en.engine.apple;
const GOOGLE = en.engine.google;
let target: HTMLElement;
const dot = (name: string) =>
  target.querySelector(`span[aria-label^="${name}"]`)?.getAttribute('aria-label') ?? null;
const loadingBar = () => target.querySelector('.kai-loading-bar');
const translateBtn = () => target.querySelector('button.u-btn--primary') as HTMLButtonElement;
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
const engineSelect = () =>
  target.querySelector(`select[aria-label="${en.translate.engineActive}"]`) as HTMLSelectElement;
const failed = () => (target.textContent ?? '').includes(en.translate.failed);

beforeEach(() => autoTranslateOn.set(false));

describe('a fast engine answering first does not make the active engine read as failed', () => {
  it('the wait ends only when every started engine reported: until then the active engine is loading, its dot pending', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('google', 'G1');
    expect(loadingBar()).not.toBeNull();
    expect(failed()).toBe(false);
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.enginePending}`);
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineDone}`);
    expect(translateBtn().disabled).toBe(true);
    expect(translateBtn().textContent).toContain(en.common.loading);
    await land('apple', 'A1');
    expect(loadingBar()).toBeNull();
    expect(resultText()).toBe('A1');
    expect(translateBtn().disabled).toBe(false);
  });

  it('a request opens the wait and only Clear (or a report) closes it: no timer ends it (#109)', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await advance(10 * 60_000);
    expect(loadingBar()).not.toBeNull();
    expect(buttonLabelled(target, en.translate.cancel)).not.toBeNull();
    expect(failed()).toBe(false);
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(loadingBar()).toBeNull();
    expect(buttonLabelled(target, en.translate.cancel)).toBeNull();
    expect(failed()).toBe(false);
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });
});

describe('the engine dropdown does not show every engine as disabled', () => {
  it('options are disabled from the GetAllEngines list, not from the enabled field GetEngines lacks', async () => {
    target = await mountComponent(TranslateWindow);
    expect([...engineSelect().options].map((o) => o.disabled)).toEqual([false, false]);
  });

  it('an engine GetAllEngines reports disabled is listed disabled, with the localized word', async () => {
    wails.engines = wails.engines.map((e) => (e.value === 'google' ? { ...e, enabled: false } : e));
    target = await mountComponent(TranslateWindow);
    const google = [...engineSelect().options].find((o) => o.value === 'google')!;
    const apple = [...engineSelect().options].find((o) => o.value === 'apple')!;
    expect(google.disabled).toBe(true);
    expect(google.textContent?.trim()).toBe(`${GOOGLE} (${en.translate.engineDisabled})`);
    expect(apple.disabled).toBe(false);
  });
});

// Hand test of #82 (2026-09-26): picking another engine in the result-pane dropdown did not switch
// the pane; the next render snapped it back to the old engine.
describe('picking an engine in the result-pane dropdown switches the pane', () => {
  it('the pane follows each pick, and the pick stays after the next result lands', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('google', 'G1');
    await land('apple', 'A1');
    expect(resultText()).toBe('A1');
    await pick(engineSelect(), 'google');
    expect(resultText()).toBe('G1');
    expect(engineSelect().value).toBe('google');
    await click(translateBtn());
    await land('apple', 'A2');
    await land('google', 'G2');
    expect(engineSelect().value).toBe('google');
    expect(resultText()).toBe('G2');
  });
});
