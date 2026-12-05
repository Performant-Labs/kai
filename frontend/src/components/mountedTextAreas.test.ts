import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #211 (Run A: #132, #170 sections 1, 2 and 11, #168): the translate window's two text areas,
// with the REAL TranslateWindow.svelte mounted in jsdom with real localStorage and fake timers. Only
// the Wails boundary is faked (the runtime and the generated bindings). The pure halves are pinned in
// utils/selectAllShortcut.test.ts, utils/selectOnFocus.test.ts, utils/tokenize.test.ts (countText)
// and utils/sourceHistory.test.ts (the swap step's pair); this pins the wiring:
// - Cmd+A in the source or the result field selects all of that field's text and changes nothing
//   else (the value, the Undo history, a pending auto-translate, the other field);
// - focusing a text area selects all of its text; the focusing click keeps it, a later click or a
//   drag-select behaves normally;
// - one count line per pane ("1,234 characters · 210 words"), updated after the 1 s typing pause
//   and at once on any programmatic change;
// - Undo after a swap restores the text and the language pair, persists the pair and translates
//   nothing; Redo re-applies both.
// jsdom has no default actions for keys or clicks, so a test places the caret itself where the
// browser would have, and dispatches the events the window listens to.

const h = vi.hoisted(() => {
  const handlers = new Map<string, Array<(e: { data: unknown }) => void>>();
  return {
    handlers,
    fire(name: string, data: unknown) {
      for (const cb of handlers.get(name) ?? []) cb({ data });
    },
    plan: vi.fn(),
    reportSkip: vi.fn(async (_reason: string) => {}),
    translate: vi.fn(),
    cancel: vi.fn(async (_id: string, _engine: string) => true),
    learn: vi.fn(),
    saveConfig: vi.fn(async (_c: unknown) => {}),
    setClipboard: vi.fn(async (_text: string) => {}),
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
  Clipboard: { SetText: (text: string) => h.setClipboard(text) },
  System: { IsDarkMode: async () => false },
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/translatewrapper.ts', () => ({
  TranslateMulti: (req: unknown) => h.translate(req),
  CancelTranslate: (id: string, engine: string) => h.cancel(id, engine),
  PlanSourceSwitch: (req: unknown) => h.plan(req),
  ReportSourceSwitchSkipped: (reason: string) => h.reportSkip(reason),
  ReportHistorySkipped: vi.fn(async () => {}),
  CorrectSource: vi.fn(),
  CommitAutoHistory: vi.fn(async () => 1),
  CorrectionAvailability: async () => ({ available: true, reason: '' }),
  RetranslateWithContext: vi.fn(async () => {}),
  BackTranslate: vi.fn(async () => null),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: (l: string) => h.learn(l),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: vi.fn(),
  ShowHistory: vi.fn(),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/enginewrapper.ts', () => ({
  GetEngines: async () => [{ value: 'google', name: 'Google', kind: 'translate', supported: true }],
  GetAllEngines: async () => [
    {
      id: 1,
      value: 'google',
      name: 'Google',
      kind: 'translate',
      enabled: true,
      supported: true,
      target_languages: ['en', 'fr', 'es'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'fr', 'es'].map((v) => ({ value: v, name: v })),
  GetConfig: async () => ({ ...h.config }),
  SaveConfig: (c: unknown) => h.saveConfig(c),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));

import TranslateWindow from './TranslateWindow.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import { backTranslateOn } from '../stores/backTranslate';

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

const source = () => target.querySelector('textarea') as HTMLTextAreaElement;
const result = () => target.querySelectorAll('textarea')[1] as HTMLTextAreaElement;
const button = (label: string) =>
  target.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;
const undoBtn = () => button(en.translate.undo)!;
const redoBtn = () => button(en.translate.redo)!;
const translateBtn = () => target.querySelector('button.u-btn--primary') as HTMLButtonElement;
const clearBtn = () =>
  [...target.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === en.translate.clearInput,
  )!;
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;
const toSel = () =>
  target.querySelector(`select[aria-label="${en.translate.to}"]`) as HTMLSelectElement;
const lastReq = () => h.translate.mock.calls.at(-1)![0] as { request_id: string; text: string };

/** Typing into the source field: the value changes and the input event says how. */
const type = (text: string, inputType = 'insertText') => {
  source().value = text;
  source().dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
};
/** A text arrives (the hotkey fill): a programmatic change of the source text. */
const fill = async (text: string) => {
  h.fire('kai:input:fill', { text, source: 'copy_key' });
  await flush();
};
const land = async (text: string) => {
  h.fire('kai:translate:result', {
    engine: 'google',
    request_id: lastReq().request_id,
    result: text,
    from: 'fr',
    to: 'en',
  });
  await flush();
};
const cmdA = (el: Element) => {
  const e = new KeyboardEvent('keydown', {
    key: 'a',
    metaKey: true,
    bubbles: true,
    cancelable: true,
  });
  el.dispatchEvent(e);
  return e;
};
const mouseup = (el: Element) =>
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
const mousedown = (el: Element) =>
  el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
/** A click that gives the field the focus: the press comes first, then the focus. */
const clickFocus = (el: HTMLTextAreaElement) => {
  mousedown(el);
  el.focus();
};
const selection = (el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd];
const all = (el: HTMLTextAreaElement) => [0, el.value.length];
/** The count line under a pane, as shown. */
const countLine = (pane: 'source' | 'result') => {
  const el = target.querySelector(`[data-testid="${pane}-count"]`);
  expect(el, `no ${pane} count line ([data-testid="${pane}-count"])`).not.toBeNull();
  return (el!.textContent ?? '').replace(/\s+/g, ' ').trim();
};

async function start() {
  app = mount(TranslateWindow, { target });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  h.handlers.clear();
  for (const f of [h.plan, h.translate, h.cancel, h.learn, h.saveConfig, h.setClipboard])
    f.mockClear();
  h.plan.mockReset();
  h.plan.mockResolvedValue({ switched: false, from: '', to: '' });
  h.translate.mockReset();
  h.translate.mockImplementation(async (req: { request_id: string }) => ({
    engines: ['google'],
    request_id: req.request_id,
  }));
  h.config = { default_from: 'fr', default_to: 'en', auto_clipboard: false };
  autoTranslateOn.set(false);
  backTranslateOn.set(false);
  target = document.createElement('div');
  document.body.appendChild(target);
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
  vi.useRealTimers();
});

describe('Cmd+A selects all of the focused field (#132)', () => {
  it('in the source field: the whole text is selected, and the value, the Undo history and a pending auto-translate are untouched', async () => {
    autoTranslateOn.set(true);
    await start();
    type('Bonjour tout le monde'); // a typed run: its auto-translate now waits for the pause
    const el = source();
    el.focus();
    el.setSelectionRange(3, 3);
    cmdA(el);
    await flush();
    expect(selection(el)).toEqual(all(el));
    expect(el.value).toBe('Bonjour tout le monde');
    // The pending auto-translate is neither run early nor dropped.
    expect(h.translate).not.toHaveBeenCalled();
    await advance(600);
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(lastReq().text).toBe('Bonjour tout le monde');
    // Cmd+A added no undo step: one Undo goes back past the typing, and then there is nothing left.
    undoBtn().click();
    await flush();
    expect(source().value).toBe('');
    expect(undoBtn().disabled).toBe(true);
  });

  it('in the result field: the translation is selected and stays as it was; the source field and the rest of the window are left alone', async () => {
    await start();
    type('Bonjour tout le monde');
    await flush();
    translateBtn().click();
    await flush();
    await land('Hello everyone');
    const r = result();
    r.focus();
    r.setSelectionRange(2, 2);
    const sourceBefore = selection(source());
    cmdA(r);
    await flush();
    expect(selection(r)).toEqual(all(r));
    expect(r.value).toBe('Hello everyone');
    expect(selection(source())).toEqual(sourceBefore);
    // Selecting is not an edit: the header Copy still copies the engine's translation.
    button(en.translate.copy)!.click();
    await flush();
    expect(h.setClipboard).toHaveBeenLastCalledWith('Hello everyone');
    // Outside the two fields, Cmd+A keeps its normal behaviour.
    expect(cmdA(document.body).defaultPrevented).toBe(false);
  });
});

describe('focusing a text area selects all of its text (#170 section 1)', () => {
  it('the source field: focus selects all, the focusing click keeps it, a later click places the caret', async () => {
    await start();
    type('Bonjour tout le monde');
    await flush();
    const el = source();
    clickFocus(el);
    await flush();
    expect(selection(el)).toEqual(all(el));
    // The browser finishes the focusing click by placing the caret; its mouseup keeps the select-all.
    el.setSelectionRange(4, 4);
    mouseup(el);
    await flush();
    expect(selection(el)).toEqual(all(el));
    // A click in a field that already has the focus behaves normally.
    el.setSelectionRange(4, 4);
    mouseup(el);
    await flush();
    expect(selection(el)).toEqual([4, 4]);
  });

  it('a drag-select made by the focusing click is left as the user made it', async () => {
    await start();
    type('Bonjour tout le monde');
    await flush();
    const el = source();
    clickFocus(el);
    await flush();
    expect(selection(el)).toEqual(all(el));
    // The user drags across part of the text during the focusing click.
    el.setSelectionRange(2, 9);
    mouseup(el);
    await flush();
    expect(selection(el)).toEqual([2, 9]);
  });

  it('a field focused from the keyboard selects all, but the next click places the caret', async () => {
    await start();
    type('Bonjour tout le monde');
    await flush();
    const el = source();
    el.blur();
    // Tab into the field: a key press, then a focus with no press of the mouse before it.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    el.focus();
    await flush();
    expect(selection(el)).toEqual(all(el));
    // The user's next click is in a field that already has the focus: it places the caret.
    mousedown(el);
    el.setSelectionRange(4, 4);
    mouseup(el);
    await flush();
    expect(selection(el)).toEqual([4, 4]);
  });

  it('focus that comes back with the window keeps the selection the user had', async () => {
    await start();
    type('Bonjour tout le monde');
    await flush();
    const el = source();
    clickFocus(el);
    el.setSelectionRange(4, 4);
    mouseup(el);
    await flush();
    el.setSelectionRange(4, 4);
    mouseup(el);
    await flush();
    expect(selection(el)).toEqual([4, 4]);
    // Another app comes forward: the field loses the focus with no element taking it, and the
    // document no longer has the focus. When the window is active again, the field gets it back.
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    hasFocus.mockReturnValue(true);
    el.dispatchEvent(new FocusEvent('focus'));
    await flush();
    hasFocus.mockRestore();
    expect(selection(el)).toEqual([4, 4]);
  });

  it('the result field: focus selects all of the translation', async () => {
    await start();
    await fill('Bonjour tout le monde');
    await land('Hello everyone');
    const r = result();
    r.focus();
    await flush();
    expect(selection(r)).toEqual(all(r));
    expect(r.value).toBe('Hello everyone');
  });
});

describe('the count line under each pane (#168, #170 section 2)', () => {
  it('a programmatic change updates the source count at once, with grouped thousands', async () => {
    await start();
    await fill('Hello world');
    expect(countLine('source')).toBe('11 characters · 2 words');
    const long = 'ab '.repeat(411) + 'a'; // 1,234 characters, 412 words
    await fill(long);
    expect(countLine('source')).toBe('1,234 characters · 412 words');
  });

  it('shows the count of the restored source text as soon as the window opens', async () => {
    localStorage.setItem(
      'kai:translate:session',
      JSON.stringify({
        input: 'Hello world',
        results: { google: { engine: 'google', result: 'Hola mundo' } },
        requestedTo: 'es',
        requested: true,
      }),
    );
    await start();
    expect((target.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Hello world');
    expect(countLine('source')).toBe('11 characters · 2 words');
  });

  it('typing updates it after the 1 s pause, never per keystroke: each keystroke restarts the pause', async () => {
    await start();
    await fill('Hello world');
    expect(countLine('source')).toBe('11 characters · 2 words');
    type('Hello world a');
    await flush();
    expect(countLine('source')).toBe('11 characters · 2 words');
    await advance(500);
    type('Hello world again');
    await flush();
    await advance(999);
    expect(countLine('source')).toBe('11 characters · 2 words');
    await advance(1);
    await flush();
    expect(countLine('source')).toBe('17 characters · 3 words');
  });

  it('Clear and Undo update it at once', async () => {
    await start();
    await fill('Hello world');
    clearBtn().click();
    await flush();
    expect(countLine('source')).toBe('0 characters · 0 words');
    undoBtn().click();
    await flush();
    expect(countLine('source')).toBe('11 characters · 2 words');
  });

  it('the result pane counts the translation on screen as soon as it arrives', async () => {
    await start();
    await fill('Bonjour tout le monde');
    await land('Hello everyone');
    expect(countLine('result')).toBe('14 characters · 2 words');
  });
});

describe('Undo after a swap restores the languages as well (#170 section 11)', () => {
  it('Undo puts back the text and the pair and persists the pair without translating or teaching; Redo re-applies both', async () => {
    await start();
    type('Bonjour');
    await flush();
    translateBtn().click();
    await flush();
    await land('Hello');
    expect([fromSel().value, toSel().value]).toEqual(['fr', 'en']);
    button(en.translate.swap)!.click();
    await flush();
    expect(source().value).toBe('Hello');
    expect([fromSel().value, toSel().value]).toEqual(['en', 'fr']);
    const requests = h.translate.mock.calls.length;
    h.saveConfig.mockClear();
    h.learn.mockClear();

    undoBtn().click();
    await flush();
    expect(source().value).toBe('Bonjour');
    expect([fromSel().value, toSel().value]).toEqual(['fr', 'en']);
    expect(h.saveConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ default_from: 'fr', default_to: 'en' }),
    );

    redoBtn().click();
    await flush();
    expect(source().value).toBe('Hello');
    expect([fromSel().value, toSel().value]).toEqual(['en', 'fr']);
    expect(h.saveConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ default_from: 'en', default_to: 'fr' }),
    );

    // Neither translated, cancelled anything or taught the variant store.
    expect(h.translate.mock.calls.length).toBe(requests);
    expect(h.cancel).not.toHaveBeenCalled();
    expect(h.learn).not.toHaveBeenCalled();

    // The undo of an ordinary edit leaves the languages alone.
    type('Hello there');
    await flush();
    undoBtn().click();
    await flush();
    expect(source().value).toBe('Hello');
    expect([fromSel().value, toSel().value]).toEqual(['en', 'fr']);
  });
});
