import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { EventScreenshotOCR, EventTranslateProgress } from '../utils/events';

// Issue #245 (run K: #232, #129, ADR-0001 #163), T RED: screenshot OCR can be stopped. The REAL
// ScreenshotWindow.svelte is mounted in jsdom (the #217 harness, frontend/vitest.config.ts) with fake
// timers; only the Wails boundary is faked (the runtime and the generated bindings). What the
// backend does with the cancel (ending the OCR engine's context, pushing nothing more, writing no
// History row, logging cancelled) is tested in Go (internal/translate/stop_everywhere_test.go).
// This pins what the window does (wireframe A1, A2, A4):
// - while OCR runs (the image is pushed, text still empty), a Cancel shows under "Recognizing
//   text…"; Cancel and Esc both cancel the run through CancelTranslate with the id the image push
//   carried; Esc does nothing while nothing runs;
// - after the Stop the "Cancelled" toast shows and the previous result comes back (image, text and
//   cards); with no previous result the captured image stays with the cancelled pane
//   (screenshot.cancelled + screenshot.retryHint), never the "Recognition failed" error;
// - late pushes of the stopped run are ignored;
// - Esc in the translating phase is Cancel all, and both show the "Cancelled" toast (wireframe A4).

const h = vi.hoisted(() => {
  const handlers = new Map<string, Array<(e: { data: unknown }) => void>>();
  return {
    handlers,
    fire(name: string, data: unknown) {
      for (const cb of handlers.get(name) ?? []) cb({ data });
    },
    cancel: vi.fn(async (_id: string, _engine: string) => true),
  };
});

vi.mock('@wailsio/runtime', () => ({
  Events: {
    On: (name: string, cb: (e: { data: unknown }) => void) => {
      h.handlers.set(name, [...(h.handlers.get(name) ?? []), cb]);
      return () =>
        h.handlers.set(
          name,
          (h.handlers.get(name) ?? []).filter((x) => x !== cb),
        );
    },
    Emit: vi.fn(),
  },
  Window: {
    SetAlwaysOnTop: vi.fn(async () => {}),
    Close: vi.fn(),
    Name: async () => 'screenshot',
  },
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', () => ({
  CancelTranslate: (id: string, engine: string) => h.cancel(id, engine),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetConfig: async () => ({ default_from: 'auto', default_to: 'en' }),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/enginewrapper.ts', () => ({
  GetAllEngines: async () => [
    {
      id: 1,
      value: 'google',
      name: 'Google',
      kind: 'translate',
      enabled: true,
      supported: true,
      target_languages: ['en', 'es'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: vi.fn(),
}));

import ScreenshotWindow from './ScreenshotWindow.svelte';

const IMG0 = 'data:image/png;base64,UFJFVklPVVM=';
const IMG1 = 'data:image/png;base64,TkVXQ0FQVFVSRQ==';
const PREV_TEXT = 'Texto de la captura anterior';
const PREV_RESULT = 'Text of the earlier capture';

let app: Record<string, unknown> | undefined;
let target: HTMLElement;

const flush = async () => {
  for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(0);
  flushSync();
};
const advance = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  flushSync();
};

const push = async (data: Record<string, unknown>) => {
  h.fire(EventScreenshotOCR, { text: '', translations: null, to: 'en', error: '', ...data });
  await flush();
};
/** The image push that opens a run: OCR is running. */
const ocrRunning = (id: string, image = IMG1) => push({ image, request_id: id });
const esc = async () => {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  );
  await flush();
};
const text = () => target.textContent ?? '';
const imgSrc = () => target.querySelector('img')?.getAttribute('src') ?? null;
const labelOf = (b: HTMLButtonElement) => (b.textContent ?? '').replace('✕', '').trim();
const cancelBtn = () =>
  [...target.querySelectorAll('button')].find((b) => labelOf(b) === en.translate.cancel) ?? null;
/** Elements whose own text is exactly s (the toast, a pane heading). */
const showing = (s: string) =>
  [...target.querySelectorAll('*')].filter(
    (e) => e.children.length === 0 && (e.textContent ?? '').trim() === s,
  ).length;

/** A transient "Cancelled" toast: one more "Cancelled" now than after its 1.5 s are up. */
async function expectCancelledToast() {
  const now = showing(en.translate.cancelled);
  expect(now, 'no "Cancelled" toast').toBeGreaterThan(0);
  await advance(1600);
  expect(showing(en.translate.cancelled), 'the "Cancelled" toast did not go away').toBe(now - 1);
}

async function start() {
  app = mount(ScreenshotWindow, { target });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  h.handlers.clear();
  h.cancel.mockClear();
  target = document.createElement('div');
  document.body.appendChild(target);
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
  vi.useRealTimers();
});

describe('Stop while the screenshot window recognizes text (#232)', () => {
  it('first capture: Cancel under the spinner stops OCR by the run id; the image stays with the cancelled pane, not a failure', async () => {
    await start();
    // Nothing runs yet: Esc asks the backend for nothing.
    await esc();
    expect(h.cancel).not.toHaveBeenCalled();

    await ocrRunning('srv-1');
    expect(text()).toContain(en.screenshot.recognizing);
    expect(cancelBtn(), 'no Cancel while OCR runs').not.toBeNull();

    cancelBtn()!.click();
    await flush();
    expect(h.cancel).toHaveBeenCalledWith('srv-1', '');
    expect(text()).not.toContain(en.screenshot.recognizing);
    expect(imgSrc()).toBe(IMG1);
    expect(text()).toContain(en.screenshot.cancelled);
    expect(text()).toContain(en.screenshot.retryHint);
    expect(text()).not.toContain(en.screenshot.ocrError);
    await expectCancelledToast();

    // The stopped run's late push is not shown, and nothing runs any more.
    await push({ image: IMG1, text: 'texto tardío', request_id: 'srv-1' });
    expect(text()).not.toContain('texto tardío');
    await esc();
    expect(h.cancel).toHaveBeenCalledTimes(1);
  });

  it('with an earlier result: Esc stops OCR by the run id and the earlier result comes back', async () => {
    await start();
    await push({
      image: IMG0,
      text: PREV_TEXT,
      request_id: 'srv-0',
      translations: [
        {
          engine: 'google',
          result: PREV_RESULT,
          text: PREV_TEXT,
          from: 'es',
          to: 'en',
          request_id: 'srv-0',
        },
      ],
    });
    expect(text()).toContain(PREV_RESULT);

    await ocrRunning('srv-1');
    expect(text()).toContain(en.screenshot.recognizing);
    await esc();
    expect(h.cancel).toHaveBeenCalledWith('srv-1', '');
    expect(text()).not.toContain(en.screenshot.recognizing);
    expect(imgSrc()).toBe(IMG0);
    expect(text()).toContain(PREV_TEXT);
    expect(text()).toContain(PREV_RESULT);
    expect(text()).not.toContain(en.screenshot.ocrError);
    await expectCancelledToast();
  });
});

describe('Esc while the screenshot window translates (wireframe A4)', () => {
  /** A run in its translating phase: the text is in and one engine is pending. */
  async function translating(id: string) {
    await start();
    await push({ image: IMG1, text: 'Hola', request_id: id, translations: [] });
    h.fire(EventTranslateProgress, {
      request_id: id,
      engine: 'google',
      phase: 'started',
      started_at_ms: Date.now(),
      done: 0,
      total: 0,
    });
    await flush();
    expect(text()).toContain(en.screenshot.cancelAll);
  }

  it('is Cancel all for the run, and the "Cancelled" toast shows', async () => {
    await translating('srv-2');
    expect(showing(en.translate.cancelled), 'a toast before any Stop').toBe(0);
    await esc();
    expect(h.cancel).toHaveBeenCalledWith('srv-2', '');
    expect(h.cancel).toHaveBeenCalledTimes(1);
    await expectCancelledToast();
  });

  it('the Cancel all button cancels the same run and shows the same toast', async () => {
    await translating('srv-3');
    const btn = [...target.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes(en.screenshot.cancelAll),
    );
    expect(btn, 'no Cancel all button').toBeDefined();
    btn!.click();
    await flush();
    expect(h.cancel).toHaveBeenCalledWith('srv-3', '');
    expect(h.cancel).toHaveBeenCalledTimes(1);
    await expectCancelledToast();
  });
});
