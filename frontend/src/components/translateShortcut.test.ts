import { beforeEach, describe, expect, it, vi } from 'vitest';

// Issue #165: Cmd+Enter translates, only while this window has focus (the keydown reaches the
// window). Issue #173 item 4: the Translate button shows a muted ⌘⏎ hint while it is actionable.
// Issue #139: the REAL window is mounted; only the Wails boundary is faked
// (testing/wailsHarness.ts). That Cmd+Enter goes through the switch flow is pinned in
// mountedSourceSwitch.test.ts, its trigger in translateTrigger.test.ts.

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
  fill,
  flush,
  keydown,
  land,
  mountComponent,
  typeInto,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const source = () => target.querySelector('textarea') as HTMLTextAreaElement;
const translateBtn = () => target.querySelector('button.u-btn--primary') as HTMLButtonElement;
const hint = () => translateBtn().querySelector('.u-shortcut-hint');

beforeEach(async () => {
  autoTranslateOn.set(false);
  target = await mountComponent(TranslateWindow);
});

async function typed(text: string) {
  typeInto(source(), text);
  await flush();
}

describe('Cmd+Enter translates while the window has focus (issue #165)', () => {
  it('Cmd+Enter translates; Ctrl+Enter, and Cmd+Enter with another modifier, do not (Mac-only)', async () => {
    await typed('Hola');
    for (const init of [
      { key: 'Enter', ctrlKey: true },
      { key: 'Enter', metaKey: true, ctrlKey: true },
      { key: 'Enter', metaKey: true, shiftKey: true },
      { key: 'Enter', metaKey: true, altKey: true },
    ]) {
      keydown(init);
      await flush();
    }
    expect(wails.translate).not.toHaveBeenCalled();
    keydown({ key: 'Enter', metaKey: true });
    await flush();
    expect(wails.translate).toHaveBeenCalledTimes(1);
  });

  it('always prevents the default (no newline in the source), even when it does not translate', async () => {
    // Empty input: nothing to translate, the key is still taken.
    const empty = keydown({ key: 'Enter', metaKey: true }, source());
    await flush();
    expect(empty.defaultPrevented).toBe(true);
    expect(wails.translate).not.toHaveBeenCalled();
    expect(source().value).toBe('');
  });

  it('translates only when the button would: not on blank input, not while a request is open', async () => {
    await typed('   ');
    keydown({ key: 'Enter', metaKey: true });
    await flush();
    expect(wails.translate).not.toHaveBeenCalled();
    await fill('Hola');
    expect(wails.translate).toHaveBeenCalledTimes(1);
    const open = keydown({ key: 'Enter', metaKey: true });
    await flush();
    expect(open.defaultPrevented).toBe(true);
    expect(wails.translate).toHaveBeenCalledTimes(1);
  });

  it('works from the source textarea and from anywhere else in the window (window-level keydown)', async () => {
    await typed('Hola');
    keydown({ key: 'Enter', metaKey: true }, source());
    await flush();
    expect(wails.translate).toHaveBeenCalledTimes(1);
    expect(source().value).toBe('Hola');
    // The request settles, so the button would be actionable again.
    await land('google', 'Hello');
    await land('apple', 'Hello');
    // A new text, then the key pressed with the focus on no field.
    await typed('Adiós');
    keydown({ key: 'Enter', metaKey: true }, document.body);
    await flush();
    expect(wails.translate).toHaveBeenCalledTimes(2);
  });
});

describe('Translate button shows a Cmd+Enter hint (issue #173 item 4)', () => {
  it('a muted ⌘⏎ hint inside the button, only while it is actionable', async () => {
    expect(hint(), 'no hint on an empty input').toBeNull();
    await typed('Hola');
    expect(hint()).not.toBeNull();
    expect(hint()!.textContent).toContain('⌘');
    expect(hint()!.textContent).toContain('⏎');
    expect(hint()!.classList.contains('opacity-70')).toBe(true);
    await fill('Hola');
    expect(hint(), 'no hint while the request is open').toBeNull();
  });
});
