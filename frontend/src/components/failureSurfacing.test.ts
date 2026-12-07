import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #96: both windows and the failed dot render failures through the one `failureMessage`
// helper, and the frontend reads the generated snake_case field. Issue #139: the REAL translate
// window and TranslateCard are mounted, with only the Wails boundary faked
// (testing/wailsHarness.ts); visual layout is the principal's hand test.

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
import TranslateCard from './TranslateCard.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import {
  buttonLabelled,
  click,
  fill,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const SYSTEM = en.engine.apple;
const AUTH = en.translate.failedAuth.replace('{engine}', SYSTEM);
const NETWORK = en.translate.failedNetwork.replace('{engine}', SYSTEM);
const has = (target: HTMLElement, text: string) => (target.textContent ?? '').includes(text);
const leaf = (target: HTMLElement, text: string) =>
  [...target.querySelectorAll('span, p')].find((e) => e.textContent?.trim() === text) as
    HTMLElement | undefined;

beforeEach(() => autoTranslateOn.set(false));

/** The active engine (System) fails with the given wire fields (snake_case, as generated). */
async function systemFails(fields: Record<string, unknown>) {
  const target = await mountComponent(TranslateWindow);
  await fill('Hola');
  await land('google', 'Hello');
  await land('apple', '', fields);
  return target;
}

describe('translate window failed pane', () => {
  it('renders the failureMessage headline for the error_kind, with the raw detail, not the generic copy', async () => {
    const target = await systemFails({ error: 'HTTP 401: invalid key', error_kind: 'auth' });
    expect(has(target, AUTH)).toBe(true);
    expect(has(target, 'HTTP 401: invalid key')).toBe(true);
    expect(has(target, en.translate.failed)).toBe(false);
  });

  it('shows the headline in --app-danger and the detail muted', async () => {
    const target = await systemFails({ error: 'dial tcp: timeout', error_kind: 'network' });
    expect(leaf(target, NETWORK)!.getAttribute('style')).toContain('--app-danger');
    expect(leaf(target, 'dial tcp: timeout')!.classList.contains('u-muted')).toBe(true);
  });

  it('offers a Settings button for a credential failure, which calls ShowSettings()', async () => {
    const target = await systemFails({ error: 'no key', error_kind: 'not_configured' });
    await click(buttonLabelled(target, en.titlebar.settings));
    expect(wails.showSettings).toHaveBeenCalledTimes(1);
  });

  it('offers no Settings button for any other failure', async () => {
    const target = await systemFails({ error: 'dial tcp: timeout', error_kind: 'network' });
    expect(
      [...target.querySelectorAll('button')].filter(
        (b) => b.textContent?.trim() === en.titlebar.settings,
      ),
    ).toEqual([]);
  });
});

describe('failed status dot', () => {
  const dot = (target: HTMLElement) =>
    target.querySelector(`span[aria-label^="${SYSTEM}"]`) as HTMLElement;

  it('title and aria-label carry the failureMessage headline', async () => {
    const target = await systemFails({ error: 'HTTP 401', error_kind: 'auth' });
    expect(dot(target).getAttribute('aria-label')).toBe(`${SYSTEM} · ${AUTH}`);
    expect(dot(target).getAttribute('title')).toBe(`${SYSTEM} · ${AUTH}`);
  });

  it('an engine that sent no failure payload keeps the bare engineFailed', async () => {
    wails.translate.mockImplementation(async (req: { request_id: string }) => ({
      engines: ['google'],
      request_id: req.request_id,
    }));
    const target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('google', 'Hello');
    expect(dot(target).getAttribute('aria-label')).toBe(`${SYSTEM} · ${en.translate.engineFailed}`);
  });
});

describe('screenshot TranslateCard', () => {
  const card = (tr: Record<string, unknown>) =>
    mountComponent(TranslateCard, {
      tr: { engine: 'apple', from: 'es', to: 'en', result: '', ...tr } as never,
    });

  it('shows the failureMessage headline and detail when tr.error is set', async () => {
    const target = await card({ error: 'HTTP 401', error_kind: 'auth' });
    expect(has(target, AUTH)).toBe(true);
    expect(target.querySelector('[data-testid="failure-detail"]')?.textContent?.trim()).toBe(
      'HTTP 401',
    );
    expect(has(target, en.screenshot.translateFailed)).toBe(false);
  });

  it('keeps the fixed failed badge for a failure without an error', async () => {
    const target = await card({});
    expect(has(target, en.screenshot.translateFailed)).toBe(true);
    expect(target.querySelector('[data-testid="failure-detail"]')).toBeNull();
  });

  it('never offers a Settings button, even for a credential failure', async () => {
    const target = await card({ error: 'no key', error_kind: 'not_configured' });
    expect(target.querySelectorAll('button')).toHaveLength(0);
    expect(wails.showSettings).not.toHaveBeenCalled();
  });
});

describe('wire field name', () => {
  // Built from pieces so this file does not contain the retired name itself.
  const retired = new RegExp('error' + 'Kind');
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|svelte)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
    }
    return out;
  }
  // Source: retirement guard; a render cannot see that a retired field name is read nowhere.
  it('no frontend production source reads the camelCase name (AC10)', () => {
    const offenders = walk(resolve(__dirname, '..')).filter((f) =>
      retired.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});

describe('failure copy (AC14)', () => {
  const newKeys = [
    'failedNotConfigured',
    'failedQuota',
    'failedRateLimit',
    'failedUnavailable',
    'failedTooLong',
    'failedUnsupported',
  ];
  const enT = en.translate as Record<string, string>;
  const zhT = zh.translate as Record<string, string>;

  it('new keys exist in en-US and zh-CN, non-empty, and take {engine}', () => {
    for (const k of newKeys) {
      expect(enT[k], `en ${k}`).toBeTruthy();
      expect(zhT[k], `zh ${k}`).toBeTruthy();
      expect(enT[k], `en ${k} {engine}`).toContain('{engine}');
      expect(zhT[k], `zh ${k} {engine}`).toContain('{engine}');
    }
  });

  it('failedAuth and failedNetwork now take {engine}; failedPair stays apple-only (no {engine})', () => {
    for (const k of ['failedAuth', 'failedNetwork']) {
      expect(enT[k]).toContain('{engine}');
      expect(zhT[k]).toContain('{engine}');
    }
    expect(enT.failedPair).not.toContain('{engine}');
    expect(zhT.failedPair).not.toContain('{engine}');
  });
});
