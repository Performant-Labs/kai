import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #56: how TranslateWindow wires the back-translation. Issue #139: the REAL window is
// mounted and only the Wails boundary is faked (testing/wailsHarness.ts). The decisions (engine,
// cancel, history) are the backend's, tested in Go; the pure state is in
// utils/backTranslation.test.ts. The two copy controls (the pane Copy copies only the translation,
// the block's own copies only the back-translation) are pinned in
// mountedBackTranslationCopy.test.ts.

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
import { backTranslateOn } from '../stores/backTranslate';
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
const checkbox = () =>
  target.querySelector('[data-testid="back-translate-checkbox"]') as HTMLInputElement;
const block = () => target.querySelector('[data-testid="back-translation"]');
const resultArea = () => target.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
const backReq = (i = -1) =>
  wails.backTranslate.mock.calls.at(i)![0] as {
    text: string;
    from: string;
    to: string;
    engine: string;
    request_id: string;
  };
const ok = (req: { request_id: string }, result: string) => ({
  status: 'ok',
  result,
  engine: 'apple',
  request_id: req.request_id,
});
/** The back-translation answers only when the test releases it. */
function held() {
  const waiting: Array<() => void> = [];
  wails.backTranslate.mockImplementation(
    (req: { request_id: string }) =>
      new Promise((r) => waiting.push(() => r(ok(req, `back of ${req.request_id}`)))),
  );
  return { release: (i: number) => waiting[i]() };
}
const edit = async (value: string) => {
  resultArea().value = value;
  resultArea().dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
};

beforeEach(async () => {
  autoTranslateOn.set(false);
  backTranslateOn.set(true);
});

async function translated(result = 'Hello') {
  target = await mountComponent(TranslateWindow);
  await fill('Hola');
  await land('apple', result);
}

describe('the back-translation is wired into the translate window (issue #56)', () => {
  it('has a toolbar switch that shows the remembered store and sets it, described by its tip', async () => {
    backTranslateOn.set(false);
    target = await mountComponent(TranslateWindow);
    expect(checkbox().checked).toBe(false);
    await click(checkbox());
    expect(get(backTranslateOn)).toBe(true);
    await click(checkbox());
    expect(get(backTranslateOn)).toBe(false);
    const tip = target.querySelector(`#${checkbox().getAttribute('aria-describedby')}`);
    expect(tip?.textContent).toBe(en.translate.backTranslateTip);
  });

  it('asks the backend through the binding for the displayed text, with the pair swapped and its own request id', async () => {
    wails.backTranslate.mockImplementation(async (req: { request_id: string }) => ok(req, 'Hola'));
    await translated('Hello');
    expect(wails.backTranslate).toHaveBeenCalledTimes(1);
    const req = backReq();
    expect(req).toMatchObject({ text: 'Hello', from: 'en', to: 'es', engine: 'apple' });
    expect(req.request_id).not.toBe('');
    expect(block()?.textContent).toContain('Hola');
  });

  it('ignores an answer that arrives after it was stopped (the switch turned off)', async () => {
    const back = held();
    await translated();
    const id = backReq().request_id;
    await click(checkbox());
    expect(wails.cancel).toHaveBeenCalledWith(id, '');
    back.release(0);
    await flush();
    expect(block()).toBeNull();
  });

  it('a newer request cancels the running one, and the replaced answer never shows', async () => {
    const back = held();
    await translated('Hello');
    const first = backReq().request_id;
    await edit('Hello again');
    expect(wails.backTranslate).toHaveBeenCalledTimes(2);
    expect(backReq().text).toBe('Hello again');
    expect(wails.cancel).toHaveBeenCalledWith(first, '');
    back.release(0);
    await flush();
    expect(block()).toBeNull();
    back.release(1);
    await flush();
    expect(block()?.textContent).toContain(`back of ${backReq().request_id}`);
  });

  it('asks once per text and engine: its own answer, or a failed one, never sets off another request', async () => {
    wails.backTranslate.mockImplementation(async (req: { request_id: string }) => ({
      status: 'failed',
      result: '',
      engine: 'apple',
      request_id: req.request_id,
    }));
    await translated();
    for (let i = 0; i < 5; i++) await flush();
    expect(wails.backTranslate).toHaveBeenCalledTimes(1);
    expect(block()).toBeNull();
  });

  it('shows the back-translation under the result, only while that text and engine are displayed', async () => {
    wails.backTranslate.mockImplementation(async (req: { request_id: string }) => ok(req, 'Hola'));
    await translated('Hello');
    expect(block()).not.toBeNull();
    expect(
      resultArea().compareDocumentPosition(block()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    wails.backTranslate.mockImplementation(() => new Promise(() => {}));
    await edit('Hello, edited');
    expect(block()).toBeNull();
  });
});
