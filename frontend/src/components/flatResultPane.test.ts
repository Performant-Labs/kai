import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #95: the translate window's result pane drops the multi-engine card chrome (the
// u-result-card frame and the engine badge) and renders flat, like the source pane. Issue #139:
// the classes and the order are read off the REAL mounted window in each pane state (only the Wails
// boundary is faked, testing/wailsHarness.ts); the visual alignment is a manual check.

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
  flush,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const source = () => target.querySelectorAll('textarea')[0] as HTMLTextAreaElement;
const resultArea = () => target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined;
/** The result pane's body: the scrolling wrapper the pane-state chain renders into. */
const body = () => {
  const sections = target.querySelectorAll('section');
  const wrapper = sections[1]?.querySelector(':scope > .overflow-y-auto');
  expect(wrapper, 'the result pane body was not found').toBeTruthy();
  return wrapper as HTMLElement;
};
const has = (el: Element, ...classes: string[]) => classes.every((c) => el.classList.contains(c));

beforeEach(async () => {
  autoTranslateOn.set(false);
  target = await mountComponent(TranslateWindow);
});

describe('flat result pane (#95)', () => {
  it('a result renders with no u-result-card frame and no engine badge', async () => {
    await fill('Hola');
    await land('apple', 'Hello');
    expect(target.querySelector('.u-result-card')).toBeNull();
    // The dropdown names the engine; the body shows the text only, no accent badge with the name.
    expect(body().textContent).not.toContain(en.engine.apple);
    expect(body().querySelector('.rounded-full')).toBeNull();
  });

  // Source: retirement guard; jsdom does not apply app.css, so a render cannot see a deleted rule.
  it('the u-result-card class is removed from app.css', () => {
    expect(readFileSync(resolve(__dirname, '../app.css'), 'utf8')).not.toMatch(/u-result-card/);
  });

  it('the pane body does not pad the text (no double padding) and is a flex column that fills the section', () => {
    expect(has(body(), 'overflow-y-auto', 'flex', 'flex-col', 'flex-1')).toBe(true);
    expect(body().classList.contains('p-4')).toBe(false);
  });

  // #144 (Decision E1): the result is one textarea carrying the source textarea's exact class set.
  it('the result textarea fills the pane with the source text classes and keeps whitespace', async () => {
    await fill('Hola');
    await land('apple', 'Hello');
    const r = resultArea()!;
    expect(r.parentElement).toBe(body());
    expect(has(r, 'p-4', 'text-base', 'leading-relaxed', 'min-h-0', 'flex-1', 'resize-none')).toBe(
      true,
    );
    expect(has(r, 'bg-transparent', 'outline-none', 'whitespace-pre-wrap')).toBe(true);
    expect(r.classList.contains('min-h-[120px]')).toBe(false);
    expect([...r.classList].sort()).toEqual([...source().classList].sort());
  });

  it('phonetic and the identity notice are small muted lines above the text, phonetic first, inset like it', async () => {
    await fill('Hola');
    await land('apple', 'Hola', { phonetic: 'ˈo.la', identity: true });
    const phonetic = [...body().children].find((e) => e.textContent?.trim() === 'ˈo.la')!;
    const identity = body().querySelector('[data-testid="identity-result"]')!;
    expect(phonetic, 'no phonetic line').toBeTruthy();
    const order = [...body().children];
    expect(order.indexOf(phonetic)).toBeLessThan(order.indexOf(identity));
    expect(order.indexOf(identity)).toBeLessThan(order.indexOf(resultArea()!));
    for (const el of [phonetic, identity]) {
      expect(has(el, 'u-muted', 'text-xs', 'px-4', 'first:pt-4')).toBe(true);
    }
  });

  it('loading is flat: no card, the loading copy with its dots and bar, padded by itself', async () => {
    await fill('Hola');
    const loading = body().firstElementChild as HTMLElement;
    expect(loading.classList.contains('p-4')).toBe(true);
    expect(loading.textContent).toContain(en.common.loading);
    expect(loading.querySelector('.kai-dots')).not.toBeNull();
    expect(loading.querySelector('.kai-loading-bar')).not.toBeNull();
    expect(target.querySelector('.u-result-card')).toBeNull();
  });

  it('an edit of the result is committed per engine: Copy copies the edited text', async () => {
    await fill('Hola');
    await land('apple', 'Hello');
    resultArea()!.value = 'Hello, edited';
    resultArea()!.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    await click(target.querySelector(`button[aria-label="${en.translate.copy}"]`));
    expect(wails.setText).toHaveBeenLastCalledWith('Hello, edited');
  });

  it('the failed pane shows the failure headline in the danger colour', async () => {
    wails.translate.mockImplementation(async (req: { request_id: string }) => ({
      engines: ['google'],
      request_id: req.request_id,
    }));
    await fill('Hola');
    await land('google', 'Hello');
    const headline = [...body().querySelectorAll('span')].find(
      (s) => s.textContent?.trim() === en.translate.failed,
    );
    expect(headline, 'no failure headline').toBeTruthy();
    expect(headline!.getAttribute('style')).toContain('var(--app-danger)');
  });

  it('with no enabled engine the pane says so', async () => {
    wails.engines = [];
    target = await mountComponent(TranslateWindow);
    expect(body().textContent).toContain(en.translate.noActiveEngine);
  });
});
