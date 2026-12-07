import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #245 (run K: #232, #129, ADR-0001 #163), T RED: the grammar correction has a Stop. The REAL
// TranslateWindow.svelte is mounted in jsdom with real localStorage; only the Wails boundary is
// faked (the runtime and the generated bindings). What the backend does with the cancel (ending
// the model's context, writing no History row, logging cancelled) is tested in Go
// (internal/translate/stop_everywhere_test.go). This pins what the window does (wireframe B1-B3):
// - while the model works (`correcting`), the footer's request-level Cancel shows, with the status
//   line "Correcting grammar and wording…" (translate.correcting); Cancel and Esc both stop it;
// - the stop cancels the correction through CancelTranslate with the request id the window sent
//   in CorrectSource's request_id, shows the "Cancelled" toast and ends the wait at once;
// - the source stays exactly as typed, the previous result stays, and nothing is translated, even
//   when the model's answer lands after the Stop (the window drops an answer for a stopped id).

const h = vi.hoisted(() => {
  const handlers = new Map<string, Array<(e: { data: unknown }) => void>>();
  return {
    handlers,
    fire(name: string, data: unknown) {
      for (const cb of handlers.get(name) ?? []) cb({ data });
    },
    plan: vi.fn(),
    translate: vi.fn(),
    cancel: vi.fn(async (_id: string, _engine: string) => true),
    correct: vi.fn(),
    config: {} as Record<string, unknown>,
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
  Window: { SetAlwaysOnTop: vi.fn(async () => {}), Name: async () => 'translate' },
  Clipboard: { SetText: vi.fn(async () => {}) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', () => ({
  TranslateMulti: (req: unknown) => h.translate(req),
  CancelTranslate: (id: string, engine: string) => h.cancel(id, engine),
  PlanSourceSwitch: (req: unknown) => h.plan(req),
  ReportSourceSwitchSkipped: vi.fn(async () => {}),
  ReportHistorySkipped: vi.fn(async () => {}),
  CorrectSource: (req: unknown) => h.correct(req),
  CommitAutoHistory: vi.fn(async () => 1),
  CorrectionAvailability: async () => ({ available: true, reason: '' }),
  RetranslateWithContext: vi.fn(async () => {}),
  BackTranslate: vi.fn(async () => null),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: vi.fn(),
  ShowHistory: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/enginewrapper.ts', () => ({
  GetEngines: async () => [{ value: 'google', name: 'Google', kind: 'translate', supported: true }],
  GetAllEngines: async () => [
    {
      id: 0,
      value: 'google',
      name: 'Google',
      kind: 'translate',
      enabled: true,
      supported: true,
      target_languages: ['en', 'es-MX'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'es-MX'].map((v) => ({ value: v, name: v })),
  GetConfig: async () => ({ ...h.config }),
  SaveConfig: vi.fn(async () => {}),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));

import TranslateWindow from './TranslateWindow.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import { backTranslateOn } from '../stores/backTranslate';

const FIRST = 'Necesito hablar con el gerente mañana temprano';
const ORIGINAL = 'Necesito hacer el follow up con el cliente antes del deadline';
const FIXED = 'Necesito hacer el seguimiento con el cliente antes de la fecha límite';
const CORRECTED = {
  corrected: true,
  status: 'corrected',
  reason: '',
  text: FIXED,
  original: ORIGINAL,
  language: 'es-MX',
  changes: [{ before: 'follow up', after: 'seguimiento' }],
};
const unchanged = (text: string) => ({
  corrected: false,
  status: 'unchanged',
  reason: '',
  text,
  original: text,
  language: 'es-MX',
  changes: null,
});
const cancelled = (text: string) => ({
  corrected: false,
  status: 'cancelled',
  reason: '',
  text,
  original: text,
  language: '',
  changes: null,
});

let app: Record<string, unknown> | undefined;
let target: HTMLElement;

const settle = async () => {
  for (let i = 0; i < 8; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
  flushSync();
};
const buttons = () => [...target.querySelectorAll('button')];
const labelOf = (b: HTMLButtonElement) => (b.textContent ?? '').replace('✕', '').trim();
/** The request-level Stop: the source footer's Cancel. */
const stopBtn = () => buttons().find((b) => labelOf(b) === en.translate.cancel) ?? null;
const translateBtn = () => target.querySelector('button.u-btn--primary') as HTMLButtonElement;
const source = () => target.querySelector('textarea') as HTMLTextAreaElement;
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
const toast = () => target.querySelector('.u-toast')?.textContent?.trim() ?? null;
const note = () => target.querySelector('[data-testid="source-corrected-note"]');
const type = (text: string) => {
  source().value = text;
  source().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
};
const esc = async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle();
};
/** The request_id the window sent with its last CorrectSource call. */
const correctionId = () => {
  const req = h.correct.mock.calls.at(-1)![0] as { request_id?: unknown };
  expect(typeof req.request_id, 'CorrectSource must be sent a request_id').toBe('string');
  expect(req.request_id).not.toBe('');
  return req.request_id as string;
};
/** The model works until the test answers for it. */
const holdCorrection = () => {
  let answer: (v: unknown) => void = () => {};
  h.correct.mockImplementationOnce(
    () =>
      new Promise((r) => {
        answer = r;
      }),
  );
  return (v: unknown) => answer(v);
};

async function start() {
  app = mount(TranslateWindow, { target });
  await settle();
}

/** An earlier text, translated: the result pane shows R0. */
async function seedPreviousResult() {
  h.correct.mockResolvedValueOnce(unchanged(FIRST));
  h.fire('kai:input:fill', { text: FIRST, source: 'copy_key' });
  await settle();
  const req = h.translate.mock.calls.at(-1)![0] as { request_id: string };
  h.fire('kai:translate:result', {
    engine: 'google',
    request_id: req.request_id,
    result: 'R0',
    from: 'es-MX',
    to: 'en',
  });
  await settle();
  expect(resultText()).toBe('R0');
  expect(stopBtn()).toBeNull();
  h.cancel.mockClear();
}

beforeEach(() => {
  localStorage.clear();
  autoTranslateOn.set(false);
  backTranslateOn.set(false);
  h.handlers.clear();
  for (const f of [h.plan, h.translate, h.cancel, h.correct]) f.mockReset();
  h.cancel.mockImplementation(async () => true);
  h.plan.mockResolvedValue({ switched: false, from: '', to: '' });
  h.correct.mockResolvedValue(CORRECTED);
  h.translate.mockImplementation(async (req: { request_id: string }) => ({
    engines: ['google'],
    request_id: req.request_id,
  }));
  h.config = {
    default_from: 'es-MX',
    default_to: 'en',
    default_engine: 'google',
    auto_clipboard: false,
    correct_source_text: true,
  };
  target = document.createElement('div');
  document.body.appendChild(target);
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
});

describe('the grammar Stop (#232, #129)', () => {
  it('shows Cancel and the correcting line while the model works; Cancel stops it by its request id and nothing is translated', async () => {
    await start();
    await seedPreviousResult();
    const translatesBefore = h.translate.mock.calls.length;

    const answer = holdCorrection();
    h.fire('kai:input:fill', { text: ORIGINAL, source: 'copy_key' });
    await settle();
    const id = correctionId();
    const correctingLine = (en.translate as Record<string, unknown>).correcting;
    expect(typeof correctingLine, 'en-US must have translate.correcting').toBe('string');
    expect(target.textContent).toContain(correctingLine as string);
    expect(stopBtn(), 'no Cancel while the model works').not.toBeNull();

    stopBtn()!.click();
    await settle();
    expect(h.cancel).toHaveBeenCalledWith(id, '');
    expect(toast()).toBe(en.translate.cancelled);
    expect(stopBtn()).toBeNull();
    expect(target.textContent).not.toContain(correctingLine as string);
    expect(translateBtn().disabled).toBe(false);
    expect(source().value).toBe(ORIGINAL);

    // The backend answers the stopped request as cancelled.
    answer(cancelled(ORIGINAL));
    await settle();
    expect(h.translate.mock.calls.length).toBe(translatesBefore);
    expect(resultText()).toBe('R0');
    expect(note()).toBeNull();
    expect(source().value).toBe(ORIGINAL);
  });

  it('Esc stops a correction of typed text; an answer that lands after the Stop is dropped, and the next Translate asks again', async () => {
    await start();
    const answer = holdCorrection();
    type(ORIGINAL);
    await settle();
    translateBtn().click();
    await settle();
    const id = correctionId();

    await esc();
    expect(h.cancel).toHaveBeenCalledWith(id, '');
    expect(toast()).toBe(en.translate.cancelled);
    expect(stopBtn()).toBeNull();
    expect(translateBtn().disabled).toBe(false);

    // The model had already answered when the Stop reached the backend: the window still drops it.
    answer(CORRECTED);
    await settle();
    expect(h.translate).not.toHaveBeenCalled();
    expect(note()).toBeNull();
    expect(source().value).toBe(ORIGINAL);

    // Nothing of the stopped correction was kept: Translate asks the model again, under a new id.
    translateBtn().click();
    await settle();
    expect(h.correct).toHaveBeenCalledTimes(2);
    expect(correctionId()).not.toBe(id);
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(h.translate.mock.calls[0][0]).toMatchObject({ text: FIXED });
  });
});
