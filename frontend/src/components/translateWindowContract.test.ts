import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #211 (Run A): the parts of the brief the mounted tests (mountedStop.test.ts,
// mountedTextAreas.test.ts, mountedBackTranslationCopy.test.ts) do not already pin:
// - the window cites the ADR it follows as "ADR-0001 (#163)";
// - Esc and Cmd+A answer exactly their pure matchers' keys (isStopShortcut, isSelectAllShortcut):
//   a modified Esc is not the Stop, a modified Cmd+A selects nothing (issue #139: run on the mounted
//   window; the plain keys are pinned in mountedStop.test.ts and mountedTextAreas.test.ts);
// - the new strings exist in both catalogs, with their placeholders.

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
  buttonLabelled,
  fill,
  flush,
  keydown,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

describe('ADR-0001 (#163) is cited where the window follows it', () => {
  // Source: a documentation contract. The citation is a comment, which no render can see.
  it('the translate window cites "ADR-0001 (#163)"', () => {
    const src = readFileSync(resolve(__dirname, 'TranslateWindow.svelte'), 'utf8');
    expect(src).toContain('ADR-0001 (#163)');
  });
});

describe('Esc and Cmd+A answer only their own keys (#129, #132)', () => {
  it('Esc with a modifier is not the Stop: the request keeps running', async () => {
    autoTranslateOn.set(false);
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    for (const mod of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey'] as const) {
      keydown({ key: 'Escape', [mod]: true });
      await flush();
    }
    expect(wails.cancel).not.toHaveBeenCalled();
    expect(buttonLabelled(target, en.translate.cancel)).not.toBeNull();
    // The plain Esc is the Stop (mountedStop.test.ts): the control here is that it still is.
    keydown({ key: 'Escape' });
    await flush();
    expect(wails.cancel).toHaveBeenCalledTimes(1);
  });

  it('Cmd+A with another modifier selects nothing in the result field', async () => {
    autoTranslateOn.set(false);
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('apple', 'Hello there');
    const result = target.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
    result.setSelectionRange(2, 2);
    const e = keydown({ key: 'a', metaKey: true, shiftKey: true }, result);
    expect(e.defaultPrevented).toBe(false);
    expect([result.selectionStart, result.selectionEnd]).toEqual([2, 2]);
    const plain = keydown({ key: 'a', metaKey: true }, result);
    expect(plain.defaultPrevented).toBe(true);
    expect([result.selectionStart, result.selectionEnd]).toEqual([0, 'Hello there'.length]);
  });
});

describe('the new copy exists in en-US and zh-CN (#168, #170 section 2, #133)', () => {
  const get = (o: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);

  it('translate.counts: the count line, with both numbers as placeholders', () => {
    for (const cat of [en, zh]) {
      const v = get(cat, 'translate.counts');
      expect(typeof v, 'translate.counts').toBe('string');
      expect(v as string).toContain('{characters}');
      expect(v as string).toContain('{words}');
    }
    expect(get(en, 'translate.counts')).toBe('{characters} characters · {words} words');
  });

  it('translate.useBack: the use-as-source tooltip, non-empty and its own wording', () => {
    for (const cat of [en, zh]) {
      const v = get(cat, 'translate.useBack');
      expect(typeof v, 'translate.useBack').toBe('string');
      expect((v as string).length).toBeGreaterThan(0);
      expect(v).not.toBe(get(cat, 'translate.copyBack'));
    }
  });
});
