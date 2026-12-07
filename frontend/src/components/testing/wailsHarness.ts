// Test support, not production code (issue #139, run N #248). The one shared fake of the Wails
// boundary for the component-render tests: the runtime (@wailsio/runtime) and the generated
// binding wrappers that TranslateWindow.svelte and ScreenshotWindow.svelte import, plus a mount
// helper that takes the component to mount. Only the boundary is faked; the component, its stores
// and its utils run for real in jsdom (frontend/vitest.config.ts).
//
// This module is a leaf: it imports only vitest and svelte (and binding types), never a component,
// src/runtime, @wailsio/runtime or a wrapper, so loading it can never pull in the real boundary
// before a test file's own mocks apply. vi.mock calls are hoisted per file, so each test file keeps
// its own vi.mock lines and reaches the factories here lazily:
//
//   vi.mock('@wailsio/runtime', async () => (await import('./testing/wailsHarness')).runtimeModule());
//
// The factories return functions that call into the `wails` spies at call time, so a test re-stubs
// or inspects one spy (`wails.translate.mockImplementationOnce(...)`) without copying a factory.
// Every wrapper fake exports the whole surface the windows import from that wrapper.
import { afterEach, beforeEach, vi } from 'vitest';
import { flushSync, mount, unmount, type Component } from 'svelte';
import type { AllEngineItem } from '@bindings/cnb.cool/dtapp/kai/internal/service/models.ts';

type Handler = (e: { data: unknown }) => void;

/** The two engines the window tests use: Google answers, System (apple) is the default engine. */
export const DEFAULT_ENGINES: AllEngineItem[] = [
  {
    id: 1,
    value: 'google',
    name: 'Google',
    kind: 'translate',
    enabled: true,
    supported: true,
    target_languages: ['en', 'es'],
  } as AllEngineItem,
  {
    id: 2,
    value: 'apple',
    name: 'System',
    kind: 'translate',
    enabled: true,
    supported: true,
    target_languages: ['en', 'es'],
  } as AllEngineItem,
];

/** The config a window reads on mount unless a test changes it. */
export const DEFAULT_CONFIG: Record<string, unknown> = {
  default_from: 'es',
  default_to: 'en',
  default_engine: 'apple',
  auto_clipboard: false,
};

/** The faked boundary's state and spies. Reset before every test by useWailsHarness. */
export const wails = {
  /** Events.On registrations, by event name. */
  handlers: new Map<string, Handler[]>(),
  /** What Window.Name() answers. */
  windowName: 'translate',
  /** What GetConfig returns (a copy). SaveConfig replaces it with what was saved. */
  config: { ...DEFAULT_CONFIG } as Record<string, unknown>,
  /** GetAllEngines; GetEngines is the same list without the enabled field. */
  engines: DEFAULT_ENGINES.map((e) => ({ ...e })) as AllEngineItem[],
  /** GetLanguages' values. */
  languages: ['auto', 'en', 'es'],

  // @wailsio/runtime
  emit: vi.fn(),
  setAlwaysOnTop: vi.fn(async (_on: boolean) => {}),
  closeWindow: vi.fn(),
  setText: vi.fn(async (_text: string) => {}),

  // translatewrapper.ts
  translate: vi.fn(),
  cancel: vi.fn(async (_id: string, _engine: string) => true),
  plan: vi.fn(),
  reportSkip: vi.fn(async (_reason: string) => {}),
  reportHistorySkipped: vi.fn(async (_id: string, _reason: string) => {}),
  correct: vi.fn(),
  correctionAvailability: vi.fn(async () => ({ available: true, reason: '' })),
  commit: vi.fn(async (_id: string) => 1),
  retranslate: vi.fn(),
  backTranslate: vi.fn(),

  // langprefwrapper.ts, configwrapper.ts, windowwrapper.ts
  learn: vi.fn(async (_lang: string) => {}),
  saveConfig: vi.fn(async (_c: Record<string, unknown>) => {}),
  showSettings: vi.fn(async () => {}),
  showHistory: vi.fn(async () => {}),
};

/** Delivers a backend event to every handler the component registered for it. */
export function fire(name: string, data: unknown): void {
  for (const cb of [...(wails.handlers.get(name) ?? [])]) cb({ data });
}

/** How many handlers are registered for an event (0 once the component unsubscribed). */
export function listeners(name: string): number {
  return wails.handlers.get(name)?.length ?? 0;
}

const SPIES = [
  'emit',
  'setAlwaysOnTop',
  'closeWindow',
  'setText',
  'translate',
  'cancel',
  'plan',
  'reportSkip',
  'reportHistorySkipped',
  'correct',
  'correctionAvailability',
  'commit',
  'retranslate',
  'backTranslate',
  'learn',
  'saveConfig',
  'showSettings',
  'showHistory',
] as const;

/** Back to the defaults: no handlers, default config, engines and languages, fresh spies. */
export function resetWails(windowName = 'translate'): void {
  wails.handlers.clear();
  wails.windowName = windowName;
  wails.config = { ...DEFAULT_CONFIG };
  wails.engines = DEFAULT_ENGINES.map((e) => ({ ...e }));
  wails.languages = ['auto', 'en', 'es'];
  for (const k of SPIES) wails[k].mockReset();
  wails.setAlwaysOnTop.mockImplementation(async () => {});
  wails.setText.mockImplementation(async () => {});
  // A request starts every enabled translate engine, as the backend does.
  wails.translate.mockImplementation(async (req: { request_id: string }) => ({
    engines: wails.engines.filter((e) => e.enabled && e.kind === 'translate').map((e) => e.value),
    request_id: req.request_id,
  }));
  wails.cancel.mockImplementation(async () => true);
  wails.plan.mockImplementation(async () => ({ switched: false, from: '', to: '' }));
  wails.reportSkip.mockImplementation(async () => {});
  wails.reportHistorySkipped.mockImplementation(async () => {});
  wails.correctionAvailability.mockImplementation(async () => ({ available: true, reason: '' }));
  wails.commit.mockImplementation(async () => 1);
  wails.backTranslate.mockImplementation(async () => null);
  wails.learn.mockImplementation(async () => {});
  wails.saveConfig.mockImplementation(async () => {});
  wails.showSettings.mockImplementation(async () => {});
  wails.showHistory.mockImplementation(async () => {});
}

// ---- The module factories (call them from each test file's own vi.mock) ----

export function runtimeModule() {
  return {
    Events: {
      On: (name: string, cb: Handler) => {
        wails.handlers.set(name, [...(wails.handlers.get(name) ?? []), cb]);
        return () =>
          wails.handlers.set(
            name,
            (wails.handlers.get(name) ?? []).filter((x) => x !== cb),
          );
      },
      Emit: (...a: unknown[]) => wails.emit(...a),
    },
    Window: {
      SetAlwaysOnTop: (on: boolean) => wails.setAlwaysOnTop(on),
      Name: async () => wails.windowName,
      Close: () => wails.closeWindow(),
    },
    Clipboard: { SetText: (text: string) => wails.setText(text) },
    System: { IsDarkMode: async () => false, IsMac: () => true },
  };
}

export function translateWrapperModule() {
  return {
    TranslateMulti: (req: unknown) => wails.translate(req),
    CancelTranslate: (id: string, engine: string) => wails.cancel(id, engine),
    PlanSourceSwitch: (req: unknown) => wails.plan(req),
    ReportSourceSwitchSkipped: (reason: string) => wails.reportSkip(reason),
    ReportHistorySkipped: (id: string, reason: string) => wails.reportHistorySkipped(id, reason),
    CorrectSource: (req: unknown) => wails.correct(req),
    CorrectionAvailability: () => wails.correctionAvailability(),
    CommitAutoHistory: (id: string) => wails.commit(id),
    RetranslateWithContext: (req: unknown) => wails.retranslate(req),
    BackTranslate: (req: unknown) => wails.backTranslate(req),
  };
}

export function configWrapperModule() {
  return {
    GetLanguages: async () => wails.languages.map((v) => ({ value: v, name: v })),
    GetConfig: async () => ({ ...wails.config }),
    SaveConfig: async (c: Record<string, unknown>) => {
      await wails.saveConfig(c);
      wails.config = { ...c };
    },
    GetTheme: async () => 'light',
    SetTheme: async () => {},
  };
}

export function engineWrapperModule() {
  return {
    GetEngines: async () =>
      wails.engines.map((e) => ({
        value: e.value,
        name: e.name,
        kind: e.kind,
        supported: e.supported,
      })),
    GetAllEngines: async () => wails.engines.map((e) => ({ ...e })),
  };
}

export function langprefWrapperModule() {
  return { Learn: (lang: string) => wails.learn(lang) };
}

export function windowWrapperModule() {
  return {
    ShowSettings: () => wails.showSettings(),
    ShowHistory: () => wails.showHistory(),
  };
}

// ---- Time and mounting (fake timers: setTimeout, setInterval and Date) ----

/** Lets every pending promise, zero-delay timer and Svelte update run. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(0);
  flushSync();
}

/** Moves the fake clock forward, then lets the updates run. */
export async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

const mounted: Array<{ app: Record<string, unknown>; target: HTMLElement }> = [];

/** Mounts a component into a fresh element in the document and waits for its first loads. */
export async function mountComponent<P extends Record<string, unknown>>(
  component: Component<P>,
  props?: P,
): Promise<HTMLElement> {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const app = mount(component, { target, props: props ?? ({} as P) }) as Record<string, unknown>;
  mounted.push({ app, target });
  await flush();
  return target;
}

/** Unmounts what mountComponent mounted (afterEach does it; a test may do it early). */
export function unmountAll(): void {
  for (const { app, target } of mounted.splice(0)) {
    unmount(app);
    target.remove();
  }
}

/**
 * Registers the per-test setup in the calling file: fake timers, empty localStorage and the
 * boundary back at its defaults before each test; everything unmounted and real timers after.
 */
export function useWailsHarness(windowName = 'translate'): void {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    localStorage.clear();
    resetWails(windowName);
  });
  afterEach(() => {
    unmountAll();
    vi.useRealTimers();
  });
}

// ---- What the backend sends a window, and plain DOM steps ----

/** The last request the window sent through TranslateMulti. */
export function lastRequest(): {
  request_id: string;
  text: string;
  from: string;
  to: string;
  auto?: boolean;
  trigger?: string;
} {
  const call = wails.translate.mock.calls.at(-1);
  if (!call) throw new Error('the window sent no translation request');
  return call[0] as ReturnType<typeof lastRequest>;
}

/** A text arrives (the hotkey fill, kai:input:fill): the window puts it in and translates. */
export async function fill(text: string, source = 'copy_key'): Promise<void> {
  fire('kai:input:fill', { text, source });
  await flush();
}

/** An engine reports a result (kai:translate:result) for the request the window sent last. */
export async function land(
  engine: string,
  result: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  fire('kai:translate:result', {
    engine,
    request_id: lastRequest().request_id,
    result,
    from: 'es',
    to: 'en',
    ...extra,
  });
  await flush();
}

/** Clicks an element (asserting it exists) and lets the updates run. */
export async function click(el: Element | null | undefined): Promise<void> {
  if (!el) throw new Error('control not found');
  (el as HTMLElement).click();
  await flush();
}

/** The button whose aria-label, or else whose text without the ✕ glyph, is `label`. */
export function buttonLabelled(target: ParentNode, label: string): HTMLButtonElement | null {
  const all = [...target.querySelectorAll('button')];
  return (
    all.find((b) => b.getAttribute('aria-label') === label) ??
    all.find((b) => (b.textContent ?? '').replace('✕', '').trim() === label) ??
    null
  );
}

/** A keydown dispatched on `on` (the window by default), returned so a test can read defaultPrevented. */
export function keydown(init: KeyboardEventInit, on: EventTarget = window): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(e);
  return e;
}

/** Puts `value` into a field as the user would, with the input event's inputType. */
export function typeInto(
  el: HTMLTextAreaElement | HTMLInputElement,
  value: string,
  inputType = 'insertText',
  isComposing = false,
): void {
  el.value = value;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, isComposing }));
}

/** Picks an option in a select as the user would (the change event). */
export async function pick(select: HTMLSelectElement | null, value: string): Promise<void> {
  if (!select) throw new Error('select not found');
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
}
