import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #161, frontend half. (Issue #200 later reversed "never changes" for a pinned source: see
// autoSourceSwitch.test.ts; what stays is that the Auto entry is a constant label and this note is
// display only.) The source dropdown's Auto entry always reads the constant translate.sourceAuto
// ("Detected"), and #11's relabeling helper is deleted. What the engine actually translated from is
// shown instead by a persistent, muted note in the result pane, rendered from the backend-decided
// activeResult.detected_from whenever it is non-empty and the result is not an identity result. The
// frontend compares nothing itself, and the note never teaches the variant store, never persists
// the pair, never toasts and never assigns a select. Issue #139: the REAL window is mounted with
// only the Wails boundary faked (testing/wailsHarness.ts); the retirement sweeps stay source checks.
// The General tab's lang.auto is in settings/generalTabSourceSwitch.test.ts.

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
import { langName } from '../i18n';
import {
  advance,
  click,
  fill,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;
const toSel = () =>
  target.querySelector(`select[aria-label="${en.translate.to}"]`) as HTMLSelectElement;
const optionText = (value: string) =>
  fromSel().querySelector(`option[value="${value}"]`)?.textContent?.trim() ?? null;
const note = () => target.querySelector('[data-testid="detected-from-note"]') as HTMLElement | null;
const resultArea = () => target.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
const SENTENCE = (code: string) =>
  en.translate.translatedFromDetected.replace('{lang}', langName(code));

beforeEach(() => autoTranslateOn.set(false));

async function start(config: Record<string, unknown> = {}) {
  wails.config = { ...wails.config, ...config };
  target = await mountComponent(TranslateWindow);
}

describe('source dropdown: the Auto entry is a constant label', () => {
  it('Auto reads translate.sourceAuto and every other entry its language name', async () => {
    await start({ default_from: 'auto' });
    expect(optionText('auto')).toBe(en.translate.sourceAuto);
    expect(optionText('es')).toBe(langName('es'));
    expect(optionText('en')).toBe(langName('en'));
  });

  it('a result that detected a language does not relabel it', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es', detected_from: 'es' });
    expect(optionText('auto')).toBe(en.translate.sourceAuto);
    expect(fromSel().value).toBe('auto');
  });
});

describe('the relabeling helper is deleted', () => {
  // Assembled at run time so this file does not itself mention the retired names.
  const retired = [
    ['detected', 'Lang'],
    ['detected', 'SourceLabel'],
  ].map((p) => p.join(''));

  function walk(dir: string, out: string[] = []): string[] {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|svelte|js)$/.test(e)) out.push(p);
    }
    return out;
  }

  // Source: retirement guard; a render cannot see that a deleted module is gone.
  it('the module and its test are gone', () => {
    expect(existsSync(resolve(__dirname, '../utils/', `${retired[0]}.ts`))).toBe(false);
    expect(existsSync(resolve(__dirname, '../utils/', `${retired[0]}.test.ts`))).toBe(false);
  });

  // Source: retirement guard; a render cannot see that a deleted name is absent from every file.
  it('no source under frontend/src names it (imports and the three precedent comments included)', () => {
    const self = resolve(__dirname, 'detectedSourceNote.test.ts');
    const hits: string[] = [];
    for (const f of walk(resolve(__dirname, '..'))) {
      if (f === self) continue;
      const body = readFileSync(f, 'utf8');
      for (const s of retired) if (body.includes(s)) hits.push(`${f}: ${s}`);
    }
    expect(hits).toEqual([]);
  });

  // Source: retirement guard; a render shows what is rendered, not that a retired key is never used.
  it('the superseded toast/relabel keys are not used', () => {
    const win = readFileSync(resolve(__dirname, 'TranslateWindow.svelte'), 'utf8');
    for (const k of ['translate.detected', 'translate.sourceCorrected', 'translate.autoDetected']) {
      expect(win, k).not.toContain(`'${k}'`);
    }
  });
});

describe('the swap reads the result From, not the note (unchanged)', () => {
  it('an Auto source swaps in the language the result reports as its From', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    // The note's field names another language than the result's From: the swap takes the From.
    await land('apple', 'Hello', { from: 'es', detected_from: 'en' });
    await click(target.querySelector(`button[aria-label="${en.translate.swap}"]`));
    expect([fromSel().value, toSel().value]).toEqual(['en', 'es']);
  });
});

describe('result-pane note: translated from the auto-detected language', () => {
  it('shows when the result carries detected_from, and not for an identity result or without it', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es', detected_from: 'es' });
    expect(note()).not.toBeNull();
    await fill('Hola');
    await land('apple', 'Hola', { from: 'es', to: 'es', detected_from: 'es', identity: true });
    expect(note()).toBeNull();
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es' });
    expect(note()).toBeNull();
  });

  it('makes no frontend comparison and applies no length floor: the backend decides', async () => {
    // The pinned source and the detected language are the same, and the text is two letters.
    await start({ default_from: 'es' });
    await fill('Ho');
    await land('apple', 'Hi', { detected_from: 'es' });
    expect(note()?.textContent?.trim()).toBe(SENTENCE('es'));
  });

  it('renders the localized sentence naming the language, muted and small', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es-MX', detected_from: 'es-MX' });
    expect(note()!.textContent?.trim()).toBe(SENTENCE('es-MX'));
    for (const c of ['u-muted', 'px-4', 'text-2xs', 'first:pt-4']) {
      expect(note()!.classList.contains(c), c).toBe(true);
    }
  });

  it('sits first in the result pane note stack, outside and before the result textarea, once', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es', detected_from: 'es', phonetic: 'ˈo.la' });
    const stack = [...resultArea().parentElement!.children];
    const phonetic = stack.find((e) => e.textContent?.trim() === 'ˈo.la')!;
    expect(stack.indexOf(note()!)).toBeLessThan(stack.indexOf(phonetic));
    expect(stack.indexOf(note()!)).toBeLessThan(stack.indexOf(resultArea()));
    expect(target.querySelectorAll('[data-testid="detected-from-note"]')).toHaveLength(1);
  });

  it('is display only: no teaching, persisting, toast or select change', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    wails.saveConfig.mockClear();
    await land('apple', 'Hello', { from: 'es', detected_from: 'es' });
    await advance(2000);
    expect(note()).not.toBeNull();
    expect(wails.learn).not.toHaveBeenCalled();
    expect(wails.saveConfig).not.toHaveBeenCalled();
    expect(target.querySelector('.u-toast')).toBeNull();
    expect([fromSel().value, toSel().value]).toEqual(['auto', 'en']);
  });

  it('is never part of the copied or displayed result text', async () => {
    await start({ default_from: 'auto' });
    await fill('Hola');
    await land('apple', 'Hello', { from: 'es', detected_from: 'es' });
    expect(resultArea().value).toBe('Hello');
    await click(target.querySelector(`button[aria-label="${en.translate.copy}"]`));
    expect(wails.setText).toHaveBeenCalledWith('Hello');
  });
});

describe('i18n', () => {
  const enT = en.translate as Record<string, string>;
  const zhT = zh.translate as Record<string, string>;

  it('the Auto entry reads "Detected" / "自动检测"', () => {
    expect(enT.sourceAuto).toBe('Detected');
    expect(zhT.sourceAuto).toBe('自动检测');
  });

  it('the note reads "Translated from auto-detected {lang}" / "译自自动识别的{lang}"', () => {
    expect(enT.translatedFromDetected).toBe('Translated from auto-detected {lang}');
    expect(zhT.translatedFromDetected).toBe('译自自动识别的{lang}');
  });

  it('translate.detected is removed from both catalogs', () => {
    expect('detected' in enT).toBe(false);
    expect('detected' in zhT).toBe(false);
  });

  // Source: retirement guard on a type; keys.ts is type-only and erased at run time.
  it('translate.detected is removed from the Dict type', () => {
    expect(readFileSync(resolve(__dirname, '../i18n/keys.ts'), 'utf8')).not.toMatch(
      /^\s+detected:\s*string;/m,
    );
  });

  it('the shared lang.auto is unchanged', () => {
    expect((en.lang as Record<string, string>).auto).toBe('Auto');
    expect((zh.lang as Record<string, string>).auto).toBe('自动');
  });
});
