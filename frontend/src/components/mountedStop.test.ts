import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #211 (Run A: #129, #170 section 7, ADR-0001 (#163)): stopping a running translation, with
// the REAL TranslateWindow.svelte mounted in jsdom with real localStorage and fake timers. Only the
// Wails boundary is faked (the runtime and the generated bindings); what the backend does with a
// cancel (stopping the engine call, writing no History row) is tested in Go. This pins what the
// window does:
// - the Stop is the existing request-level Cancel (and Esc); it ends the wait at once, cancels the
//   request through the request-id path, shows the "Cancelled" toast and never shows a failure;
// - one per-engine restore serves both Stops: a stopped engine gets back what it showed before the
//   request (or the blank pane), an engine that reported before the Stop keeps what it reported;
// - the request-wide inputs come back only when no engine of the request had reported;
// - the cancel record: a stopped engine is the hollow "Cancelled" dot, its late payloads (partial
//   chunks included) never land, and the record lasts until the next request, Clear or history Use;
// - a request that replaces a running one (ADR-0001 decision 4) snapshots what a Stop of the
//   running one would have left.
// Two engines: Google answers fast, System (apple) is the active engine (default_engine).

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
    commit: vi.fn(async (_id: string) => 1),
    learn: vi.fn(),
    saveConfig: vi.fn(async (_c: unknown) => {}),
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
  ReportSourceSwitchSkipped: (reason: string) => h.reportSkip(reason),
  ReportHistorySkipped: vi.fn(async () => {}),
  CorrectSource: vi.fn(),
  CommitAutoHistory: (id: string) => h.commit(id),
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
  GetEngines: async () => [
    { value: 'google', name: 'Google', kind: 'translate', supported: true },
    { value: 'apple', name: 'System', kind: 'translate', supported: true },
  ],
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
    {
      id: 2,
      value: 'apple',
      name: 'System',
      kind: 'translate',
      enabled: true,
      supported: true,
      target_languages: ['en', 'es'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'es'].map((v) => ({ value: v, name: v })),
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

// The engines' display names (the dots and the per-engine Stop are labelled with them).
const SYSTEM = en.engine.apple;
const GOOGLE = en.engine.google;

const buttons = () => [...target.querySelectorAll('button')];
const labelOf = (b: HTMLButtonElement) => (b.textContent ?? '').replace('✕', '').trim();
/** The request-level Stop: the existing Cancel in the source footer (#109), shown while a request runs. */
const stopBtn = () => buttons().find((b) => labelOf(b) === en.translate.cancel) ?? null;
/** The per-engine Stop: the existing "Cancel {engine}" in the active engine's loading pane. */
const stopEngineBtn = (name: string) =>
  buttons().find((b) => labelOf(b) === en.translate.cancelEngine.replace('{engine}', name)) ?? null;
const translateBtn = () => target.querySelector('button.u-btn--primary') as HTMLButtonElement;
const clearBtn = () => buttons().find((b) => labelOf(b) === en.translate.clearInput)!;
const engineSelect = () =>
  target.querySelector(`select[aria-label="${en.translate.engineActive}"]`) as HTMLSelectElement;
const source = () => target.querySelector('textarea') as HTMLTextAreaElement;
/** The result pane's text, or null when the pane shows no result (idle, loading or failed). */
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
/** A status dot's accessible label ("System · Cancelled"; the bare name when idle). */
const dot = (name: string) =>
  target.querySelector(`span[aria-label^="${name}"]`)?.getAttribute('aria-label') ?? null;
const toast = () => target.querySelector('.u-toast')?.textContent?.trim() ?? null;
const session = () =>
  JSON.parse(localStorage.getItem('kai:translate:session') ?? 'null') as {
    input: string;
    results: Record<string, { result?: string }>;
    requestedTo: string;
    requested: boolean;
  };
const lastReq = () =>
  h.translate.mock.calls.at(-1)![0] as { request_id: string; text: string; auto?: boolean };

/** A text arrives (the hotkey fill): it is put in the source pane and translated at once. */
const fill = async (text: string) => {
  h.fire('kai:input:fill', { text, source: 'copy_key' });
  await flush();
};
/** An engine reports for the request the window made last. */
const land = async (engine: string, result: string, extra: Record<string, unknown> = {}) => {
  h.fire('kai:translate:result', {
    engine,
    request_id: lastReq().request_id,
    result,
    from: 'es',
    to: 'en',
    ...extra,
  });
  await flush();
};
/** A finished earlier request: both engines answered, so each has a previous translation. */
const seed = async () => {
  await fill('Hola');
  await land('google', 'G0');
  await land('apple', 'A0');
  expect(stopBtn()).toBeNull();
  h.cancel.mockClear();
};
const click = async (b: HTMLButtonElement | null | undefined) => {
  expect(b, 'control not found').toBeTruthy();
  b!.click();
  await flush();
};
const pick = async (engine: string) => {
  engineSelect().value = engine;
  engineSelect().dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
};

async function start() {
  app = mount(TranslateWindow, { target });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  h.handlers.clear();
  for (const f of [h.plan, h.translate, h.cancel, h.commit, h.learn, h.saveConfig]) f.mockClear();
  h.plan.mockReset();
  h.plan.mockResolvedValue({ switched: false, from: '', to: '' });
  h.translate.mockReset();
  h.translate.mockImplementation(async (req: { request_id: string }) => ({
    engines: ['google', 'apple'],
    request_id: req.request_id,
  }));
  h.config = {
    default_from: 'es',
    default_to: 'en',
    default_engine: 'apple',
    auto_clipboard: false,
  };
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

describe('the request-level Stop (#129, #170 section 7)', () => {
  it('ends the wait at once, cancels the request through its id and shows the Cancelled toast', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    const id = lastReq().request_id;
    // System is part-way through a chunked translation.
    h.fire('kai:translate:progress', {
      engine: 'apple',
      request_id: id,
      phase: 'chunk',
      done: 1,
      total: 3,
    });
    await flush();
    expect(stopBtn()).not.toBeNull();
    await click(stopBtn());
    // No payload from the backend was needed: the wait is over in the window right away.
    expect(h.cancel).toHaveBeenCalledWith(id, '');
    expect(stopBtn()).toBeNull();
    expect(target.querySelector('.kai-loading-bar')).toBeNull();
    expect(translateBtn().disabled).toBe(false);
    expect(translateBtn().textContent).toContain(en.translate.button);
    expect(toast()).toBe(en.translate.cancelled);
  });

  it('gives every engine that had not reported its previous translation back, and shows no failure', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await click(stopBtn());
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineCancelled}`);
    expect(target.textContent).not.toContain(en.translate.failed);
    const s = session();
    expect(s.results.apple?.result).toBe('A0');
    expect(s.results.google?.result).toBe('G0');
  });

  it('keeps what an engine reported before the Stop', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await land('google', 'G1');
    await click(stopBtn());
    // The active engine (System) had not reported: its previous translation is back.
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    // Google answered before the Stop: its new translation stays (#170 section 7).
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineDone}`);
    const s = session();
    expect(s.results.google?.result).toBe('G1');
    expect(s.results.apple?.result).toBe('A0');
    await pick('google');
    expect(resultText()).toBe('G1');
  });

  it('the request-wide state stays the new one when an engine reported: nothing restores it beside a visible result', async () => {
    // A fresh window (no seed): a snapshot restore here would persist requested false / requestedTo ''.
    await start();
    await fill('Primer texto');
    await land('google', 'G1');
    await click(stopBtn());
    const s = session();
    expect(s.results.google?.result).toBe('G1');
    expect(s.requested).toBe(true);
    expect(s.requestedTo).toBe('en');
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineDone}`);
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
  });

  it('with no engine reported, the request-wide state comes back too: a fresh window is idle again, not failed', async () => {
    await start();
    await fill('Primer texto');
    expect(session().requested).toBe(true);
    await click(stopBtn());
    const s = session();
    expect(s.requested).toBe(false);
    expect(s.requestedTo).toBe('');
    expect(s.results).toEqual({});
    // The idle pane: no result text, no placeholder, no failure.
    expect(resultText()).toBeNull();
    expect(target.querySelector('.kai-loading-bar')).toBeNull();
    expect(target.textContent).not.toContain(en.translate.failed);
  });

  it('a late payload of the stopped request never lands, a partial chunked result included', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    const id = lastReq().request_id;
    await click(stopBtn());
    h.fire('kai:translate:result', {
      engine: 'apple',
      request_id: id,
      result: 'parte uno',
      cancelled: true,
      from: 'es',
      to: 'en',
    });
    await flush();
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
  });

  it('a Stop before the backend call returned restores every enabled engine, and the late return changes nothing', async () => {
    await start();
    await seed();
    let release: () => void = () => {};
    h.translate.mockImplementationOnce(
      (req: { request_id: string }) =>
        new Promise((r) => {
          release = () => r({ engines: ['google', 'apple'], request_id: req.request_id });
        }),
    );
    await fill('Segundo texto');
    expect(stopBtn()).not.toBeNull();
    await click(stopBtn());
    expect(stopBtn()).toBeNull();
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.engineCancelled}`);
    release();
    await flush();
    expect(stopBtn()).toBeNull();
    expect(resultText()).toBe('A0');
  });

  it('a cancelled payload for an engine the window did not stop is recorded: it never lands and never reads as failed', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await land('apple', 'parte uno', { cancelled: true });
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    expect(target.textContent).not.toContain(en.translate.failed);
  });

  it('a stopped automatic translation ends its wait and is never written to the history', async () => {
    autoTranslateOn.set(true);
    await start();
    source().value = 'Hola amigo mío';
    source().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await advance(600);
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(lastReq().auto).toBe(true);
    await click(stopBtn());
    expect(translateBtn().disabled).toBe(false);
    // Long past the quiet moment an automatic translation waits for before its history write.
    await advance(5000);
    await flush();
    expect(h.commit).not.toHaveBeenCalled();
  });
});

describe('Esc stops the running translation (#129)', () => {
  it('is the request-level Stop; not while an IME composition is open, and nothing when idle', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    const id = lastReq().request_id;
    const esc = (init: KeyboardEventInit = {}) =>
      source().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }),
      );
    // While an IME composition is open, Esc belongs to the IME.
    esc({ isComposing: true });
    await flush();
    expect(h.cancel).not.toHaveBeenCalled();
    expect(stopBtn()).not.toBeNull();
    esc();
    await flush();
    expect(h.cancel).toHaveBeenCalledWith(id, '');
    expect(stopBtn()).toBeNull();
    expect(resultText()).toBe('A0');
    expect(toast()).toBe(en.translate.cancelled);
    // Nothing is running any more: another Esc asks the backend for nothing.
    esc();
    await flush();
    expect(h.cancel).toHaveBeenCalledTimes(1);
  });
});

describe('the per-engine Stop (#129, #170 section 7)', () => {
  it('marks the engine at once: its previous translation is back and its dot is Cancelled, the others keep running', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    const id = lastReq().request_id;
    await click(stopEngineBtn(SYSTEM));
    expect(h.cancel).toHaveBeenCalledWith(id, 'apple');
    // No payload from the backend was needed.
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    expect(dot(GOOGLE)).toBe(`${GOOGLE} · ${en.translate.enginePending}`);
    expect(stopBtn()).not.toBeNull();
  });

  it('its late payload, partial chunks included, never replaces the restored result; the last report ends the wait', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await click(stopEngineBtn(SYSTEM));
    await land('apple', 'parte uno', { cancelled: true });
    expect(resultText()).toBe('A0');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
    await land('google', 'G1');
    expect(stopBtn()).toBeNull();
    expect(translateBtn().disabled).toBe(false);
  });

  it('stopping the last running engine ends the wait, with no payload from it', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await land('google', 'G1');
    expect(stopBtn()).not.toBeNull();
    await click(stopEngineBtn(SYSTEM));
    expect(stopBtn()).toBeNull();
    expect(translateBtn().disabled).toBe(false);
    expect(resultText()).toBe('A0');
  });

  it('an engine with nothing to restore shows the idle pane, never the failure or the loading placeholder', async () => {
    await start();
    await fill('Primer texto');
    await click(stopEngineBtn(SYSTEM));
    expect(resultText()).toBeNull();
    expect(target.querySelector('.kai-loading-bar')).toBeNull();
    expect(target.textContent).not.toContain(en.translate.failed);
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
  });
});

describe('the cancel record lasts until the next request, Clear or history Use (#170 section 7)', () => {
  const stopSystem = async () => {
    await seed();
    await fill('Segundo texto');
    await click(stopEngineBtn(SYSTEM));
    await land('google', 'G1');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineCancelled}`);
  };

  it('the next request starts with no engine stopped', async () => {
    await start();
    await stopSystem();
    await fill('Tercer texto');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.enginePending}`);
  });

  it('Clear forgets it: the window is idle again', async () => {
    await start();
    await stopSystem();
    await click(clearBtn());
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });

  it('history Use forgets it: the restored engine reads as done', async () => {
    await start();
    await stopSystem();
    h.fire('kai:history:use', {
      text: 'Texto guardado',
      result: 'Saved text',
      from_lang: 'es',
      to_lang: 'en',
      engine: 'apple',
    });
    await flush();
    expect(resultText()).toBe('Saved text');
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineDone}`);
  });
});

describe('history Use while a request runs (#129, one abandon helper)', () => {
  it('abandons it: the backend is told, the wait ends, and a late payload cannot overwrite the restored entry', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    const id = lastReq().request_id;
    h.fire('kai:history:use', {
      text: 'Texto guardado',
      result: 'Saved text',
      from_lang: 'es',
      to_lang: 'en',
      engine: 'apple',
    });
    await flush();
    expect(h.cancel).toHaveBeenCalledWith(id, '');
    expect(stopBtn()).toBeNull();
    expect(resultText()).toBe('Saved text');
    h.fire('kai:translate:result', {
      engine: 'apple',
      request_id: id,
      result: 'late',
      from: 'es',
      to: 'en',
    });
    await flush();
    expect(resultText()).toBe('Saved text');
  });
});

describe('a request that replaces a running one (ADR-0001 (#163) decision 4)', () => {
  it('snapshots what a Stop of the running request would have left, so a Stop of the new one restores that', async () => {
    await start();
    await seed();
    await fill('Segundo texto');
    await land('google', 'G1');
    // A new text arrives while System is still working on the second one: it replaces that request.
    await fill('Tercer texto');
    await click(stopBtn());
    // System never reported for either request: its translation from before both is back.
    expect(resultText()).toBe('A0');
    // Google reported in the replaced request: its new translation is what it goes back to.
    await pick('google');
    expect(resultText()).toBe('G1');
  });
});
