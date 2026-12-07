import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #175 item 5: a failed simulated copy (Go's TriggerInput copy-key branch captured nothing)
// used to be silent on the frontend: the translate window still comes to the front, but with no
// EventInputFill the input box keeps showing whatever text a previous session left in it (issue
// #81's retained session), reading exactly like the old text being the new, correct selection. The
// fix is EventCopyKeyFailed (Go) -> a toast (frontend), so a failed capture is visibly a failure.
// Issue #139: the REAL TranslateWindow is mounted; only the Wails boundary is faked
// (testing/wailsHarness.ts).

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
import { EventCopyKeyFailed } from '../utils/events';
import {
  advance,
  fire,
  flush,
  listeners,
  mountComponent,
  unmountAll,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const toast = (target: HTMLElement) =>
  target.querySelector('.u-toast')?.textContent?.trim() ?? null;

describe('EventCopyKeyFailed shows a toast in the translate window (issue #175 item 5)', () => {
  it('the event named by the shared events module shows the copyKeyFailed toast, then it goes', async () => {
    const target = await mountComponent(TranslateWindow);
    expect(toast(target)).toBeNull();
    fire(EventCopyKeyFailed, null);
    await flush();
    expect(toast(target)).toBe(en.translate.copyKeyFailed);
    // A longer toast than "Copied": it stays readable for a few seconds, then goes.
    await advance(3300);
    expect(toast(target)).toBeNull();
  });

  it('the old text stays in the source pane: the failure is the toast, nothing is translated', async () => {
    localStorage.setItem(
      'kai:translate:session',
      JSON.stringify({ input: 'Texto viejo', results: {}, requestedTo: '', requested: false }),
    );
    const target = await mountComponent(TranslateWindow);
    fire(EventCopyKeyFailed, null);
    await flush();
    expect((target.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Texto viejo');
    expect(wails.translate).not.toHaveBeenCalled();
  });

  it('unsubscribes when the window goes, like every other subscription', async () => {
    await mountComponent(TranslateWindow);
    expect(listeners(EventCopyKeyFailed)).toBe(1);
    unmountAll();
    expect(listeners(EventCopyKeyFailed)).toBe(0);
  });
});

describe('translate.copyKeyFailed copy (issue #175 item 5)', () => {
  it('exists, is non-empty, and differs between locales', () => {
    expect(en.translate.copyKeyFailed).toBeTruthy();
    expect(zh.translate.copyKeyFailed).toBeTruthy();
    expect(en.translate.copyKeyFailed).not.toBe(zh.translate.copyKeyFailed);
  });
});
