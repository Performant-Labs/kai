import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #165:
// - the source/result pane headers share a fixed height (u-pane-header), so they match regardless
//   of which controls each one happens to render;
// - the pin and auto-clipboard buttons get an instant, visible tooltip (u-tooltip/data-tooltip),
//   not just the native `title` (long hover delay in the Wails webview); see app.css's .u-tooltip.
// Issue #139: the markup is read off the REAL mounted window (only the Wails boundary is faked);
// the app.css rules stay source checks.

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
import { buttonLabelled, click, mountComponent, useWailsHarness } from './testing/wailsHarness';

useWailsHarness();

const css = readFileSync(resolve(__dirname, '../app.css'), 'utf8');

describe('source/result pane headers share a fixed height (issue #165)', () => {
  it('exactly two headers carry u-pane-header, the source and the result pane, each with u-border-b', async () => {
    const target = await mountComponent(TranslateWindow);
    const headers = [...target.querySelectorAll('.u-pane-header')];
    expect(headers).toHaveLength(2);
    for (const h of headers) expect(h.classList.contains('u-border-b')).toBe(true);
    expect(headers[0].textContent).toContain(en.translate.from);
    expect(headers[1].textContent).toContain(en.translate.result);
  });

  // Source: a CSS value. jsdom does not apply app.css, so a render cannot see a height.
  it('app.css defines .u-pane-header with a fixed height', () => {
    const m = css.match(/\.u-pane-header\s*\{([^}]*)\}/);
    expect(m, '.u-pane-header rule not found in app.css').not.toBeNull();
    expect(m![1]).toMatch(/height:\s*[\d.]+(rem|px)/);
  });
});

describe('pin and auto-clipboard buttons get an instant custom tooltip (issue #165)', () => {
  // Source: the tooltip is a ::after pseudo-element, which jsdom does not compute.
  it('app.css defines .u-tooltip driven by a data-tooltip attribute', () => {
    expect(css).toMatch(/\.u-tooltip::after\s*\{[^}]*content:\s*attr\(data-tooltip\)/);
  });

  // PR #166 review finding: both buttons sit at the very top of a `.u-card--panel overflow-hidden`
  // pane, so a tooltip opening upward (`bottom: ...`) is clipped by that ancestor before it becomes
  // visible. It must open downward instead, into the pane body.
  // Source: the ::after position is CSS, which jsdom does not lay out.
  it('the tooltip opens below its trigger, not above (would be clipped by the pane’s overflow-hidden top edge)', () => {
    const m = css.match(/\.u-tooltip::after\s*\{([^}]*)\}/);
    expect(m, '.u-tooltip::after rule not found in app.css').not.toBeNull();
    expect(m![1]).toMatch(/top:\s*calc\(100% \+ [\d.]+(rem|px)\)/);
    expect(m![1]).not.toMatch(/\bbottom:/);
  });

  it('the pin button carries u-tooltip, and its data-tooltip follows its label as it toggles', async () => {
    const target = await mountComponent(TranslateWindow);
    const pin = buttonLabelled(target, en.translate.pin);
    expect(pin, 'pin button not found').not.toBeNull();
    expect(pin!.classList.contains('u-tooltip')).toBe(true);
    expect(pin!.getAttribute('data-tooltip')).toBe(en.translate.pin);
    await click(pin);
    expect(pin!.getAttribute('aria-label')).toBe(en.translate.unpin);
    expect(pin!.getAttribute('data-tooltip')).toBe(en.translate.unpin);
  });

  it('the auto-clipboard button carries u-tooltip and a data-tooltip matching its label', async () => {
    const target = await mountComponent(TranslateWindow);
    const btn = buttonLabelled(target, en.translate.autoClipboard);
    expect(btn, 'auto-clipboard button not found').not.toBeNull();
    expect(btn!.classList.contains('u-tooltip')).toBe(true);
    expect(btn!.getAttribute('data-tooltip')).toBe(en.translate.autoClipboard);
  });
});
