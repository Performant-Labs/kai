import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #48: the result pane's context chat. The decisions (engine choice, fallback order, prompt)
// are the backend's and are tested in Go; contextChat.test.ts covers the pure state. Issue #139:
// the REAL TranslateWindow and ContextChatPanel are mounted with only the Wails boundary faked
// (testing/wailsHarness.ts); the app.css rules the send button's look relies on stay source checks.
// The Settings > Shortcuts field is in settings/shortcutsTabClearContext.test.ts.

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
import ContextChatPanel from './ContextChatPanel.svelte';
import { autoTranslateOn } from '../stores/autoTranslate';
import { clearContextShortcut } from '../stores/clearContextShortcut';
import { emptyChat } from '../utils/contextChat';
import { EventClearContextShortcutChanged } from '../utils/events';
import {
  buttonLabelled,
  click,
  fill,
  fire,
  flush,
  keydown,
  land,
  listeners,
  mountComponent,
  typeInto,
  unmountAll,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const byId = (id: string) => target.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const resultText = () =>
  (target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined)?.value ?? null;
const retransReq = (i = -1) =>
  wails.retranslate.mock.calls.at(i)![0] as {
    text: string;
    engine: string;
    previous: string;
    context: string[];
    request_id: string;
  };
const answer = (req: { request_id: string }, result: string) => ({
  status: 'ok',
  result,
  engine: 'apple',
  fallback: false,
  reason: '',
  error: '',
  request_id: req.request_id,
});

beforeEach(() => {
  autoTranslateOn.set(false);
  clearContextShortcut.set('Cmd+Shift+K');
  wails.retranslate.mockImplementation(async (req: { request_id: string; context: string[] }) =>
    answer(req, `In context: ${req.context.join(' / ')}`),
  );
});

/** A translated text, then the user tells the chat the context. */
async function withContext(message = 'it is about banking') {
  target = await mountComponent(TranslateWindow);
  await fill('Hola banco');
  await land('google', 'Hello bench G');
  await land('apple', 'Hello bench');
  await click(byId('context-toggle'));
  const input = byId('context-input') as HTMLTextAreaElement;
  typeInto(input, message);
  await flush();
  keydown({ key: 'Enter' }, input);
  await flush();
}

describe('the context chat is wired into the translate window (issue #48)', () => {
  it('asks the backend through the binding with the context, the text, the engine and the translation said to be wrong', async () => {
    await withContext();
    expect(wails.retranslate).toHaveBeenCalledTimes(1);
    expect(retransReq()).toMatchObject({
      text: 'Hola banco',
      engine: 'apple',
      previous: 'Hello bench',
      context: ['it is about banking'],
    });
  });

  it('shows the retranslation the way a manual edit is shown, and can go back to the engine result', async () => {
    await withContext();
    expect(resultText()).toBe('In context: it is about banking');
    await click(target.querySelector(`button[aria-label="${en.translate.copy}"]`));
    expect(wails.setText).toHaveBeenLastCalledWith('In context: it is about banking');
    await click(byId('context-show-original'));
    expect(resultText()).toBe('Hello bench');
    expect(byId('context-active')).not.toBeNull();
  });

  it('keeps the context across texts: a new text, Clear and a swap leave it; it applies to the next translation', async () => {
    await withContext();
    await fill('Otro banco');
    expect(byId('context-active')).not.toBeNull();
    // The kept context is applied to the new text at once, with no translation said to be wrong.
    expect(wails.retranslate).toHaveBeenCalledTimes(2);
    expect(retransReq()).toMatchObject({
      text: 'Otro banco',
      previous: '',
      context: ['it is about banking'],
    });
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(byId('context-active')).not.toBeNull();
    await fill('Hola');
    await land('apple', 'Hello');
    await click(target.querySelector(`button[aria-label="${en.translate.swap}"]`));
    expect(byId('context-active')).not.toBeNull();
  });

  it('a new translation drops the old retranslation: the new engine result shows', async () => {
    await withContext();
    wails.retranslate.mockImplementation(() => new Promise(() => {}));
    await fill('Otro banco');
    await land('google', 'Another bench G');
    await land('apple', 'Another bench');
    expect(resultText()).toBe('Another bench');
  });

  it('clearing cancels a request in flight, forgets the retranslation and the context', async () => {
    await withContext();
    expect(resultText()).toBe('In context: it is about banking');
    // A second message whose answer is still on its way.
    wails.retranslate.mockImplementation(() => new Promise(() => {}));
    const input = byId('context-input') as HTMLTextAreaElement;
    typeInto(input, 'formal register');
    await flush();
    keydown({ key: 'Enter' }, input);
    await flush();
    const running = retransReq().request_id;
    await click(byId('context-clear'));
    expect(wails.cancel).toHaveBeenCalledWith(running, '');
    expect(resultText()).toBe('Hello bench');
    expect(byId('context-active')).toBeNull();
  });

  it('the clear shortcut clears the context from anywhere in the window', async () => {
    await withContext();
    const e = keydown({ key: 'k', metaKey: true, shiftKey: true }, document.body);
    await flush();
    expect(e.defaultPrevented).toBe(true);
    expect(byId('context-active')).toBeNull();
    expect(resultText()).toBe('Hello bench');
  });

  it('picks up a shortcut saved in Settings without being reopened, and lets it go on unmount', async () => {
    await withContext();
    fire(EventClearContextShortcutChanged, 'Cmd+Shift+L');
    await flush();
    keydown({ key: 'k', metaKey: true, shiftKey: true });
    await flush();
    expect(byId('context-active')).not.toBeNull();
    keydown({ key: 'l', metaKey: true, shiftKey: true });
    await flush();
    expect(byId('context-active')).toBeNull();
    expect(listeners(EventClearContextShortcutChanged)).toBe(1);
    unmountAll();
    expect(listeners(EventClearContextShortcutChanged)).toBe(0);
  });
});

describe('the chat panel (issue #48)', () => {
  const calls = {
    ontoggle: vi.fn(),
    onsend: vi.fn(),
    onclear: vi.fn(),
    oncancel: vi.fn(),
    onshoworiginal: vi.fn(),
  };
  async function panel(props: Record<string, unknown> = {}) {
    for (const f of Object.values(calls)) f.mockReset();
    target = await mountComponent(ContextChatPanel, {
      chat: emptyChat,
      open: true,
      busy: false,
      active: false,
      shortcutLabel: 'Cmd+Shift+K',
      note: '',
      canShowOriginal: false,
      ...calls,
      ...props,
    } as never);
  }
  const draft = async (text: string) => {
    typeInto(byId('context-input') as HTMLTextAreaElement, text);
    await flush();
  };

  it('has a clear button only while a context is active, with the shortcut in its tooltip', async () => {
    await panel({ active: false });
    expect(byId('context-clear')).toBeNull();
    unmountAll();
    await panel({ active: true });
    const clear = byId('context-clear')!;
    expect(clear.getAttribute('title')).toBe(
      en.translate.contextClearHint.replace('{shortcut}', 'Cmd+Shift+K'),
    );
    await click(clear);
    expect(calls.onclear).toHaveBeenCalledTimes(1);
  });

  it('shows that a context is active even while the chat is closed', async () => {
    await panel({ open: false, active: true });
    expect(byId('context-active')).not.toBeNull();
    expect(byId('context-input')).toBeNull();
  });

  it('sends on Enter, not on Shift+Enter or Cmd+Enter (which translates)', async () => {
    await panel();
    await draft('formal register');
    for (const init of [
      { key: 'Enter', shiftKey: true },
      { key: 'Enter', metaKey: true },
    ]) {
      keydown(init, byId('context-input')!);
      await flush();
    }
    expect(calls.onsend).not.toHaveBeenCalled();
    keydown({ key: 'Enter' }, byId('context-input')!);
    await flush();
    expect(calls.onsend).toHaveBeenCalledWith('formal register');
  });

  it('can cancel a running request', async () => {
    await panel({ busy: true });
    await click(byId('context-cancel'));
    expect(calls.oncancel).toHaveBeenCalledTimes(1);
  });
});

// Issue #127: the "Translate again in this context" control (context-send) read as plain text. A
// bare `.u-btn` has no background or border in app.css (only the variants paint one), and the
// button is disabled most of the time (`.u-btn:disabled` → opacity 0.5), so it looked like faded
// text. The variant is u-btn--primary: it is how the codebase marks a pane's main action, and with
// a filled background the existing disabled rule already yields "clearly a button, just dimmed".
describe('the send button looks like a button, not text (issue #127)', () => {
  const css = readFileSync(resolve(__dirname, '../app.css'), 'utf8');
  const calls = { ontoggle: vi.fn(), onsend: vi.fn(), onclear: vi.fn(), oncancel: vi.fn() };
  async function panel(props: Record<string, unknown> = {}) {
    target = await mountComponent(ContextChatPanel, {
      chat: emptyChat,
      open: true,
      busy: false,
      active: true,
      shortcutLabel: 'Cmd+Shift+K',
      note: '',
      canShowOriginal: false,
      onshoworiginal: vi.fn(),
      ...calls,
      ...props,
    } as never);
  }
  const send = () => byId('context-send') as HTMLButtonElement | null;

  it('carries the primary variant in both states: disabled while empty or busy, enabled with a draft', async () => {
    await panel();
    expect(send()!.disabled).toBe(true);
    expect([...send()!.classList]).toEqual(expect.arrayContaining(['u-btn', 'u-btn--primary']));
    typeInto(byId('context-input') as HTMLTextAreaElement, 'formal register');
    await flush();
    expect(send()!.disabled).toBe(false);
    expect([...send()!.classList]).toEqual(expect.arrayContaining(['u-btn', 'u-btn--primary']));
    expect(send()!.getAttribute('title')).toBe(en.translate.contextSend);
    await click(send());
    expect(calls.onsend).toHaveBeenCalledWith('formal register');
    unmountAll();
    await panel({ busy: true });
    typeInto(byId('context-input') as HTMLTextAreaElement, 'formal register');
    await flush();
    expect(send()!.disabled).toBe(true);
    expect(send()!.classList.contains('u-btn--primary')).toBe(true);
  });

  it('stays behind the chat-open gate, so the closed chat adds no second primary button', async () => {
    await panel({ open: false });
    expect(send()).toBeNull();
  });

  // Source: a CSS value. jsdom does not apply app.css, so a render cannot see the background.
  it('app.css paints .u-btn--primary with a visible background', () => {
    const primary = css.match(/\.u-btn--primary\s*\{([^{}]*)\}/)?.[1] ?? '';
    const bg = primary.match(/(?:^|;)\s*background(?:-color)?:\s*([^;]+);/)?.[1].trim() ?? '';
    expect(bg, '.u-btn--primary must keep a visible background').not.toMatch(
      /^(transparent|none)$/i,
    );
  });

  // Source: a CSS value. jsdom does not apply app.css, so a render cannot see the dimming.
  it('app.css only dims a disabled .u-btn, never strips its background or border', () => {
    const disabledRule = css.match(/\.u-btn:disabled\s*\{([^{}]*)\}/)?.[1] ?? '';
    expect(disabledRule, '.u-btn:disabled rule must exist').not.toBe('');
    expect(disabledRule).toMatch(/opacity:/);
    expect(disabledRule).not.toMatch(
      /(?:background|border)(?:-color)?\s*:\s*(?:transparent|none|0)\b/,
    );
  });
});
