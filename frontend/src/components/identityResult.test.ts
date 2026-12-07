import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #80: same source and target language shows the source text plus one muted line. Issue
// #139: the REAL TranslateCard, TranslateWindow and ScreenshotWindow are mounted, with only the
// Wails boundary faked (testing/wailsHarness.ts). The retired #44 flip stays a source sweep.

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

import TranslateCard from './TranslateCard.svelte';
import TranslateWindow from './TranslateWindow.svelte';
import ScreenshotWindow from './ScreenshotWindow.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import { EventScreenshotOCR } from '../utils/events';
import {
  advance,
  fill,
  fire,
  flush,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const line = (target: HTMLElement) => target.querySelector('[data-testid="identity-result"]');
const card = (tr: Record<string, unknown>) =>
  mountComponent(TranslateCard, {
    tr: { engine: 'google', from: 'es', to: 'es', ...tr } as never,
  });

beforeEach(() => autoTranslateOn.set(false));

describe('identity-result line', () => {
  it('TranslateCard (screenshot window results) renders the muted line with the localised text', async () => {
    const target = await card({ result: 'Hola', identity: true });
    expect(line(target)?.textContent?.trim()).toBe(en.translate.identity);
  });

  it('the card shows it only beside a rendered result, never for an identity flag alone', async () => {
    expect(line(await card({ result: '', identity: true, error: 'boom' }))).toBeNull();
    expect(line(await card({ result: 'Hola', identity: false }))).toBeNull();
  });

  it('TranslateWindow (input window result) renders the muted line with the localised text', async () => {
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('apple', 'Hola', { from: 'es', to: 'es', identity: true });
    expect(line(target)?.textContent?.trim()).toBe(en.translate.identity);
  });

  it('the window line belongs to the result: a failed or empty answer flagged identity shows none', async () => {
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('google', 'Hola', { identity: true });
    await land('apple', '', { identity: true, error: 'boom' });
    expect((target.textContent ?? '').includes(en.translate.failed)).toBe(true);
    expect(line(target)).toBeNull();
  });

  it('is display only in the translate window: the selects stay, nothing is saved or taught', async () => {
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    wails.saveConfig.mockClear();
    await land('apple', 'Hola', { from: 'es', to: 'es', identity: true });
    const selects = [...target.querySelectorAll('select')].slice(0, 2).map((s) => s.value);
    expect(selects).toEqual(['es', 'en']);
    expect(wails.saveConfig).not.toHaveBeenCalled();
    expect(wails.learn).not.toHaveBeenCalled();
  });

  it('is display only in the screenshot window: its selects stay and nothing is re-translated', async () => {
    wails.windowName = 'screenshot';
    wails.config = { default_from: 'auto', default_to: 'en' };
    const target = await mountComponent(ScreenshotWindow);
    fire(EventScreenshotOCR, {
      image: 'data:image/png;base64,UFJFVklPVVM=',
      text: 'Hello',
      to: 'en',
      error: '',
      request_id: 'r1',
      translations: [{ engine: 'google', result: 'Hello', from: 'en', to: 'en', identity: true }],
    });
    await flush();
    expect(line(target)).not.toBeNull();
    await advance(1000);
    expect([...target.querySelectorAll('select')].map((s) => s.value)).toEqual(['auto', 'en']);
    expect(wails.emit).not.toHaveBeenCalled();
    expect(wails.learn).not.toHaveBeenCalled();
  });
});

describe('identity copy', () => {
  it('has the agreed en-US and zh-CN strings', () => {
    expect((en.translate as Record<string, string>).identity).toBe(
      'Source and target language are the same — showing the source text',
    );
    expect((zh.translate as Record<string, string>).identity).toBe(
      '源语言与目标语言相同，已显示原文',
    );
  });
});

// The retired #44 flip. Symbol names are assembled at run time so this file does not contain them.
describe('flip removal sweep', () => {
  const symbols = [
    ['flipped', 'To'],
    ['flipped', 'Target'],
    ['flipped', 'Label'],
    ['flipped', '-target'],
  ].map((p) => p.join(''));

  function walk(dir: string, out: string[] = []): string[] {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|svelte|js)$/.test(e)) out.push(p);
    }
    return out;
  }

  // Source: retirement guard; a render cannot see that a deleted symbol is absent from every file.
  it('no source under frontend/src mentions a flip symbol', () => {
    const src = resolve(__dirname, '..');
    const self = resolve(__dirname, 'identityResult.test.ts');
    const hits: string[] = [];
    for (const f of walk(src)) {
      if (f === self) continue;
      const body = readFileSync(f, 'utf8');
      for (const s of symbols) if (body.includes(s)) hits.push(`${f}: ${s}`);
    }
    expect(hits).toEqual([]);
  });

  // Source: retirement guard; a render cannot see that a deleted module is gone.
  it('the flip helper module is gone', () => {
    expect(existsSync(resolve(__dirname, '../utils/', ['flipped', 'Target.ts'].join('')))).toBe(
      false,
    );
  });

  // Source: retirement guard; Svelte ignores an unknown prop, so a render cannot see one passed.
  it('TranslateCard takes no requestedTo prop and ScreenshotWindow passes none', () => {
    const read = (f: string) => readFileSync(resolve(__dirname, f), 'utf8');
    expect(read('TranslateCard.svelte')).not.toMatch(/requestedTo/);
    expect(read('ScreenshotWindow.svelte')).not.toMatch(/requestedTo/);
  });
});
