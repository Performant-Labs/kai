import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #173 item 6, added in response to a PR review finding: the recapture button's descriptive
// tooltip (screenshot.recaptureHint) had no test pinning it; tooltipLength.test.ts only checks the
// copy's word count. Issue #139: the REAL ScreenshotWindow is mounted with a capture on screen, and
// only the Wails boundary is faked (testing/wailsHarness.ts).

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

import ScreenshotWindow from './ScreenshotWindow.svelte';
import { EventScreenshotOCR, EventScreenshotRecapture } from '../utils/events';
import {
  buttonLabelled,
  click,
  fire,
  flush,
  mountComponent,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness('screenshot');

async function recaptureButton(): Promise<HTMLButtonElement | null> {
  const target = await mountComponent(ScreenshotWindow);
  fire(EventScreenshotOCR, {
    image: 'data:image/png;base64,UFJFVklPVVM=',
    text: 'Hola',
    translations: [],
    to: 'en',
    error: '',
    request_id: 'r1',
  });
  await flush();
  return buttonLabelled(target, en.screenshot.recapture);
}

describe('screenshot recapture button tooltip (issue #173)', () => {
  it('shows the short label, carries the descriptive recaptureHint as its title, and recaptures', async () => {
    const btn = await recaptureButton();
    expect(btn, 'no button labelled screenshot.recapture').not.toBeNull();
    // The visible label stays the short key; the hint is the tooltip, never the button's text.
    expect(btn!.textContent?.trim()).toBe(en.screenshot.recapture);
    expect(btn!.getAttribute('title')).toBe(en.screenshot.recaptureHint);
    await click(btn);
    expect(wails.emit).toHaveBeenCalledWith(EventScreenshotRecapture, undefined);
  });

  it('recaptureHint is non-empty and distinct from the short recapture label, in both locales', () => {
    expect(en.screenshot.recaptureHint).toBeTruthy();
    expect(en.screenshot.recaptureHint).not.toBe(en.screenshot.recapture);
    expect(zh.screenshot.recaptureHint).toBeTruthy();
    expect(zh.screenshot.recaptureHint).not.toBe(zh.screenshot.recapture);
  });
});
