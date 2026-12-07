import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #109: the no-time-limit rework. Issue #139: the REAL translate window, screenshot window and
// TranslateCard are mounted, with only the Wails boundary faked (testing/wailsHarness.ts); the
// retirement sweeps stay source checks. Pinned elsewhere on the mounted window: the request-level
// and per-engine Cancel, the Cancelled toast and dot, and a cancelled payload never landing or
// reading as failed (mountedStop.test.ts); the Translate button held by the open request, not the
// first result (resultPaneSettle.test.ts); Cancel all and Esc in the screenshot window
// (mountedScreenshotStop.test.ts).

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
import TranslateCard from './TranslateCard.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import { EventScreenshotOCR, EventTranslateProgress, EventWindowClosing } from '../utils/events';
import {
  advance,
  buttonLabelled,
  click,
  fill,
  fire,
  flush,
  land,
  lastRequest,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const dir = __dirname;
const SYSTEM = en.engine.apple;
const GOOGLE = en.engine.google;
let target: HTMLElement;
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
const text = () => target.textContent ?? '';
const progress = (engine: string, data: Record<string, unknown> = {}) =>
  fire(EventTranslateProgress, {
    engine,
    request_id: lastRequest().request_id,
    phase: 'started',
    ...data,
  });

// Needles are assembled at run time so that this file itself never contains the literals the
// criterion says must not appear anywhere under frontend/src.
const FIFTEEN_SECONDS = '150' + '00';
const OLD_FALLBACK = 'any' + 'Pending';

function walk(d: string, out: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules') continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|svelte)$/.test(n)) out.push(p);
  }
  return out;
}

beforeEach(() => autoTranslateOn.set(false));

describe('no timer decides a translation is over (criterion 12)', () => {
  // Source: retirement guard; a render cannot see that a deleted literal is absent from every file.
  it('neither the 15 s timer literal nor the old fallback predicate exists anywhere under frontend/src', () => {
    const offenders: string[] = [];
    for (const f of walk(resolve(dir, '..'))) {
      const s = readFileSync(f, 'utf8');
      if (s.includes(FIFTEEN_SECONDS) || s.includes(OLD_FALLBACK)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});

describe('translate window request lifecycle (criteria 12, 14)', () => {
  it('names each request itself, sends it as request_id, and takes the results that carry it', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    const first = lastRequest().request_id;
    expect(first).not.toBe('');
    await fill('Hola otra vez');
    expect(lastRequest().request_id).not.toBe(first);
    await land('apple', 'Hello again');
    expect(resultText()).toBe('Hello again');
  });

  it('a result or a progress event of another request is ignored', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    fire('kai:translate:result', {
      engine: 'apple',
      request_id: 'another-request',
      result: 'Not mine',
      from: 'es',
      to: 'en',
    });
    fire(EventTranslateProgress, {
      engine: 'apple',
      request_id: 'another-request',
      phase: 'started',
    });
    await flush();
    expect(resultText()).toBeNull();
    expect(text()).toContain(en.common.loading);
    expect(text()).not.toContain('Not mine');
  });

  it('a rejected TranslateMulti closes the wait at once', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    wails.translate.mockRejectedValueOnce(new Error('backend down'));
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    err.mockRestore();
    expect(buttonLabelled(target, en.translate.cancel)).toBeNull();
    expect(target.querySelector('.kai-loading-bar')).toBeNull();
    expect((target.querySelector('button.u-btn--primary') as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('the progress line names the engine and the elapsed time, a part, and still-waiting; its clock stops when the request settles', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    progress('apple');
    await flush();
    expect(text()).toContain(
      en.translate.workingOn.replace('{engine}', SYSTEM).replace('{time}', '00:00'),
    );
    await advance(3000);
    expect(text()).toContain(
      en.translate.workingOn.replace('{engine}', SYSTEM).replace('{time}', '00:03'),
    );
    await advance(30_000);
    expect(text()).toContain(
      en.translate.stillWaiting.replace('{engine}', SYSTEM).replace('{seconds}', '33'),
    );
    progress('apple', { phase: 'chunk', done: 1, total: 3 });
    await flush();
    expect(text()).toContain(en.translate.part.replace('{done}', '1').replace('{total}', '3'));
    await land('google', 'Hello G');
    await land('apple', 'Hello A');
    // Nothing keeps ticking once the request is over: no interval or timer is left behind.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closing the translate window does not cancel the request (D10)', async () => {
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    fire(EventWindowClosing, 'translate');
    await flush();
    expect(wails.cancel).not.toHaveBeenCalled();
    expect(buttonLabelled(target, en.translate.cancel)).not.toBeNull();
    await land('apple', 'Hello');
    expect(resultText()).toBe('Hello');
  });
});

describe('cancelled is not failed in the screenshot card (criterion 13)', () => {
  it('TranslateCard shows a muted cancelled badge instead of the failed badge', async () => {
    target = await mountComponent(TranslateCard, {
      tr: { engine: 'google', from: 'es', to: 'en', result: '', cancelled: true } as never,
    });
    const badge = [...target.querySelectorAll('span')].find(
      (s) => s.textContent?.trim() === en.screenshot.cancelled,
    );
    expect(badge, 'no cancelled badge').toBeTruthy();
    expect(badge!.className).toContain('--app-muted');
    expect(badge!.className).not.toContain('--app-danger');
    expect(text()).not.toContain(en.screenshot.translateFailed);
  });
});

describe('screenshot window (criteria 11, 14, 16)', () => {
  async function running() {
    wails.windowName = 'screenshot';
    target = await mountComponent(ScreenshotWindow);
    fire(EventScreenshotOCR, {
      image: 'data:image/png;base64,UFJFVklPVVM=',
      text: 'Hola',
      translations: [],
      to: 'en',
      error: '',
      request_id: 'run-1',
    });
    await flush();
  }

  it('adopts its request id from its own pushes and ignores progress of any other request', async () => {
    await running();
    fire(EventTranslateProgress, {
      engine: 'google',
      request_id: 'translate-window',
      phase: 'started',
    });
    await flush();
    expect(text()).not.toContain(GOOGLE);
    fire(EventTranslateProgress, { engine: 'google', request_id: 'run-1', phase: 'started' });
    await flush();
    expect(text()).toContain(GOOGLE);
    expect(text()).toContain(en.screenshot.translating);
  });

  it("a pending engine's own Cancel cancels that engine of the run", async () => {
    await running();
    fire(EventTranslateProgress, { engine: 'google', request_id: 'run-1', phase: 'started' });
    await flush();
    await click(buttonLabelled(target, en.translate.cancel));
    expect(wails.cancel).toHaveBeenCalledWith('run-1', 'google');
  });

  it('closing the screenshot window cancels its in-flight run; another window closing does not', async () => {
    await running();
    fire(EventWindowClosing, 'translate');
    await flush();
    expect(wails.cancel).not.toHaveBeenCalled();
    fire(EventWindowClosing, 'screenshot');
    await flush();
    expect(wails.cancel).toHaveBeenCalledWith('run-1', '');
  });
});

describe('LLM timeout setting removed (criterion 3)', () => {
  const enginesTab = () => readFileSync(resolve(dir, 'settings/EnginesTab.svelte'), 'utf8');
  // Source: retirement guard; a render cannot see that a deleted widget's state is gone.
  it('EnginesTab has no llm_timeout widget and no llmTimeoutSec state', () => {
    expect(enginesTab()).not.toContain('llm_timeout');
    expect(enginesTab()).not.toContain('llmTimeoutSec');
  });
  it('the catalogs drop both llm_timeout strings', () => {
    const flat = (o: unknown, p = ''): string[] =>
      o && typeof o === 'object'
        ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
            flat(v, p ? `${p}.${k}` : k),
          )
        : [p];
    for (const cat of [en, zh]) {
      expect(flat(cat).filter((k) => k.endsWith('llm_timeout'))).toEqual([]);
    }
  });
});

// Issue #245 (Amendment 1, ADR-0001): the stored or seeded OCR timeout_sec is not a user choice, so
// the OCR timeout field goes from Settings > Engines (both OCR engines' schemas lose the ocr_timeout
// widget in Go, internal/engine/ocr_timeout_removed_test.go) and its two strings go with it.
describe('OCR timeout setting removed (#245)', () => {
  // Source: retirement guard; a render cannot see that a deleted widget's state is gone.
  it('EnginesTab has no ocr_timeout widget and no ocrTimeoutSec state', () => {
    const enginesTab = readFileSync(resolve(dir, 'settings/EnginesTab.svelte'), 'utf8');
    expect(enginesTab).not.toContain('ocr_timeout');
    expect(enginesTab).not.toContain('ocrTimeoutSec');
  });
  it('the catalogs drop both OCR timeout strings', () => {
    const flat = (o: unknown, p = ''): string[] =>
      o && typeof o === 'object'
        ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
            flat(v, p ? `${p}.${k}` : k),
          )
        : [p];
    for (const cat of [en, zh]) {
      expect(flat(cat).filter((k) => /engineOcrTimeout/.test(k))).toEqual([]);
    }
  });
});

describe('i18n copy for the new surface (criterion 17)', () => {
  const get = (o: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);
  const keys = [
    'translate.cancel',
    'translate.cancelEngine',
    'translate.cancelled',
    'translate.workingOn',
    'translate.stillWaiting',
    'translate.part',
    'translate.engineCancelled',
    'screenshot.cancelled',
    // Issue #245 (wireframe B1): the status line beside the correction's Cancel.
    'translate.correcting',
  ];
  it.each(keys)('%s exists, non-empty, in en-US and zh-CN', (k) => {
    for (const cat of [en, zh]) {
      const v = get(cat, k);
      expect(typeof v).toBe('string');
      expect((v as string).length).toBeGreaterThan(0);
    }
  });
  it('the parameterised strings keep their placeholders in both languages', () => {
    for (const cat of [en, zh]) {
      expect(get(cat, 'translate.cancelEngine') as string).toContain('{engine}');
      expect(get(cat, 'translate.workingOn') as string).toContain('{engine}');
      expect(get(cat, 'translate.stillWaiting') as string).toContain('{engine}');
      expect(get(cat, 'translate.part') as string).toContain('{done}');
      expect(get(cat, 'translate.part') as string).toContain('{total}');
    }
  });
});

describe('events mirror (criterion 10)', () => {
  it('utils/events.ts mirrors the progress event name', () => {
    expect(EventTranslateProgress).toBe('kai:translate:progress');
  });
});
