import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #116 (found in the #115 hand test): the window opened with "Translation failed" before any
// translation was made in that run. The persisted `requested` marker survives a restore whenever
// one engine's result survived, so an engine that had failed last time (its failure payload is
// dropped on restore) read as failed for a request the user does not remember. Failure is decided
// from a run-local marker set only by a request made in this window run. Issue #139: the REAL
// window is mounted on a restored session; only the Wails boundary is faked.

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
  buttonLabelled,
  click,
  fill,
  land,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const SYSTEM = en.engine.apple;
let target: HTMLElement;
const dot = (name: string) =>
  target.querySelector(`span[aria-label^="${name}"]`)?.getAttribute('aria-label') ?? null;
const failed = () => (target.textContent ?? '').includes(en.translate.failed);

beforeEach(() => autoTranslateOn.set(false));

describe('a restored session never shows a failure for a request of a previous run', () => {
  it('a stored request whose active engine has no result opens idle, not failed', async () => {
    // Google's result survived the last run; System (the active engine) had failed and its failure
    // payload is not kept, so the stored request reads requested: true with no System entry.
    localStorage.setItem(
      'kai:translate:session',
      JSON.stringify({
        input: 'Hola',
        results: { google: { engine: 'google', result: 'Hello', from: 'es', to: 'en' } },
        requestedTo: 'en',
        requested: true,
      }),
    );
    target = await mountComponent(TranslateWindow);
    expect((target.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Hola');
    expect(failed()).toBe(false);
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });

  it('a request made in this run that the active engine never answers is failed; Clear makes the window idle again', async () => {
    // The backend starts only Google, so the request settles when Google reports.
    wails.translate.mockImplementation(async (req: { request_id: string }) => ({
      engines: ['google'],
      request_id: req.request_id,
    }));
    target = await mountComponent(TranslateWindow);
    await fill('Hola');
    await land('google', 'Hello');
    expect(failed()).toBe(true);
    expect(dot(SYSTEM)).toBe(`${SYSTEM} · ${en.translate.engineFailed}`);
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(failed()).toBe(false);
    expect(dot(SYSTEM)).toBe(SYSTEM);
  });
});
