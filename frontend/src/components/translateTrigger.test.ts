import { mount, unmount, flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Issue #128: every translation request names what started it, so kai.log can say so. All of the
// window's ways in reach one binding (TranslateMulti), so the request itself carries the trigger as
// a fixed word: `trigger` on the TranslateRequest. A fill names its own source in the
// EventInputFill payload ({ text, source }), and the window passes that word on. The REAL
// TranslateWindow.svelte is mounted in jsdom; only the Wails boundary is faked. What the backend
// logs for a trigger is tested in Go (internal/translate/activity_log_test.go).
//
// Also the one history decision only the window makes: an automatic translation whose text
// changed before its commit is not committed (commitAutoNow), and the backend never hears of it.
// The window reports it through ReportHistorySkipped(requestID, 'auto_not_committed').

const h = vi.hoisted(() => {
  const handlers = new Map<string, Array<(e: { data: unknown }) => void>>();
  return {
    handlers,
    fire(name: string, data: unknown) {
      for (const cb of handlers.get(name) ?? []) cb({ data });
    },
    plan: vi.fn(),
    reportSkip: vi.fn(async (_reason: string) => {}),
    reportHistorySkipped: vi.fn(async (_id: string, _reason: string) => {}),
    translate: vi.fn(),
    commit: vi.fn(),
    learn: vi.fn(),
    saveConfig: vi.fn(),
    config: { default_from: 'en', default_to: 'fr', auto_clipboard: false } as Record<
      string,
      unknown
    >,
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
  CancelTranslate: vi.fn(async () => true),
  PlanSourceSwitch: (req: unknown) => h.plan(req),
  ReportSourceSwitchSkipped: (reason: string) => h.reportSkip(reason),
  ReportHistorySkipped: (id: string, reason: string) => h.reportHistorySkipped(id, reason),
  CorrectSource: vi.fn(),
  CommitAutoHistory: (id: string) => h.commit(id),
  CorrectionAvailability: async () => ({ available: true, reason: '' }),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/langprefwrapper.ts', () => ({
  Learn: (l: string) => h.learn(l),
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/windowwrapper.ts', () => ({
  ShowSettings: vi.fn(),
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
      target_languages: ['en', 'fr', 'es-MX'],
    },
  ],
}));
vi.mock('@bindings/cnb.cool/dtapp/kai/internal/service/configwrapper.ts', () => ({
  GetLanguages: async () => ['auto', 'en', 'fr', 'es-MX'].map((v) => ({ value: v, name: v })),
  GetConfig: async () => ({ ...h.config }),
  SaveConfig: (c: unknown) => h.saveConfig(c),
  GetTheme: async () => 'light',
  SetTheme: async () => {},
}));

import TranslateWindow from './TranslateWindow.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';

const TEXT = 'Hello my good friend';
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
const type = (text: string) => {
  source().value = text;
  source().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
};
const reqOf = (n: number) =>
  h.translate.mock.calls[n][0] as { request_id: string; text: string; trigger?: string };
const translateButton = () =>
  [...target.querySelectorAll('button')].find((b) =>
    b.className.includes('u-btn--primary'),
  ) as HTMLButtonElement;
const result = (id: string) =>
  h.fire('kai:translate:result', {
    engine: 'google',
    request_id: id,
    result: 'Bonjour',
    from: 'en',
    to: 'fr',
  });

async function mountWindow(auto: boolean) {
  autoTranslateOn.set(auto);
  target = document.createElement('div');
  document.body.appendChild(target);
  app = mount(TranslateWindow, { target });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  h.handlers.clear();
  h.plan.mockReset();
  h.plan.mockResolvedValue({ switched: false, from: '', to: '' });
  h.translate.mockReset();
  h.translate.mockImplementation(async (req: { request_id: string }) => ({
    engines: ['google'],
    request_id: req.request_id,
  }));
  h.commit.mockReset();
  h.commit.mockResolvedValue(1);
  h.reportHistorySkipped.mockReset();
  h.reportHistorySkipped.mockResolvedValue(undefined);
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target?.remove();
  vi.useRealTimers();
});

describe('TranslateWindow, mounted: each request names its trigger (issue #128)', () => {
  it('the Translate button sends trigger "button"', async () => {
    await mountWindow(false);
    type(TEXT);
    await flush();
    translateButton().click();
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(reqOf(0)).toMatchObject({ text: TEXT, trigger: 'button' });
  });

  it('Cmd+Enter sends trigger "cmd_enter"', async () => {
    await mountWindow(false);
    type(TEXT);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }),
    );
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(reqOf(0)).toMatchObject({ text: TEXT, trigger: 'cmd_enter' });
  });

  it.each(['copy_key', 'auto_clipboard', 'double_copy'])(
    'a fill from %s sends that source as the trigger',
    async (src) => {
      await mountWindow(false);
      h.fire('kai:input:fill', { text: TEXT, source: src });
      await flush();
      expect(source().value).toBe(TEXT);
      expect(h.translate).toHaveBeenCalledTimes(1);
      expect(reqOf(0)).toMatchObject({ text: TEXT, trigger: src });
    },
  );

  it('translate-as-you-type sends trigger "auto", and a button press after it "button"', async () => {
    await mountWindow(true);
    type(TEXT);
    await advance(600);
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(1);
    expect(reqOf(0)).toMatchObject({ text: TEXT, auto: true, trigger: 'auto' });
    result(reqOf(0).request_id);
    await flush();
    // The word is per request: it does not stick to the next one.
    translateButton().click();
    await flush();
    expect(h.translate).toHaveBeenCalledTimes(2);
    expect(reqOf(1).trigger).toBe('button');
  });
});

describe("TranslateWindow, mounted: the window's own history decision reaches the log (issue #128)", () => {
  it('an automatic translation whose text changed before its commit is reported as auto_not_committed', async () => {
    await mountWindow(true);
    type(TEXT);
    await advance(600);
    await flush();
    const id = reqOf(0).request_id;
    result(id);
    await flush();
    // The user types on, and closes the window before the next pause: the pending commit is
    // decided now (commitAutoNow) for a text that is no longer the one on screen.
    type(TEXT + ' and more');
    h.fire('kai:window:closing', 'translate');
    await flush();
    expect(h.commit).not.toHaveBeenCalled();
    expect(h.reportHistorySkipped).toHaveBeenCalledTimes(1);
    expect(h.reportHistorySkipped).toHaveBeenCalledWith(id, 'auto_not_committed');
  });

  it('a commit that goes ahead reports nothing', async () => {
    await mountWindow(true);
    type(TEXT);
    await advance(600);
    await flush();
    const id = reqOf(0).request_id;
    result(id);
    await flush();
    await advance(2500);
    expect(h.commit).toHaveBeenCalledWith(id);
    expect(h.reportHistorySkipped).not.toHaveBeenCalled();
  });
});
