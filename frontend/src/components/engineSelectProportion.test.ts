import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #165, item 6: the result-pane engine dropdown ("System" is the on-device engine,
// `t('engine.apple')`) was "out of proportion". Root cause (verified against the built CSS):
// `.u-select` (app.css, `@layer components`) reserves `padding-right: 2.25rem` for its dropdown
// arrow, and Tailwind v4's utilities layer always wins over the components layer, so a `px-3`
// utility on the same element (padding-inline, both sides) collapsed that reserved padding and let
// "System" sit under the arrow. Fix: `pl-3` (left only). Issue #139: the classes are read off the
// REAL rendered select; the CSS rule stays a source check.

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
import { mountComponent, useWailsHarness } from './testing/wailsHarness';

useWailsHarness();

async function engineSelect(): Promise<HTMLSelectElement> {
  const target = await mountComponent(TranslateWindow);
  const select = target.querySelector(
    `select[aria-label="${en.translate.engineActive}"]`,
  ) as HTMLSelectElement | null;
  expect(select, 'the result-pane engine select was not rendered').not.toBeNull();
  return select!;
}

describe('the result-pane engine dropdown ("System" + whichever engines are enabled) is not squeezed under its arrow (issue #165)', () => {
  it('carries u-select and its own left padding (pl-3), never px-3, which would collapse the arrow padding', async () => {
    const classes = (await engineSelect()).classList;
    expect(classes.contains('u-select')).toBe(true);
    expect(classes.contains('pl-3')).toBe(true);
    expect(classes.contains('px-3')).toBe(false);
  });

  // Source: a CSS rule's value. jsdom does not apply app.css or compute the @layer cascade, so a
  // render cannot see the padding the arrow needs.
  it('app.css still reserves padding-right: 2.25rem on .u-select for the arrow icon', () => {
    const css = readFileSync(resolve(__dirname, '../app.css'), 'utf8');
    const m = css.match(/\.u-select\s*\{([^}]*)\}/);
    expect(m, '.u-select rule not found in app.css').not.toBeNull();
    expect(m![1]).toMatch(/padding-right:\s*2\.25rem/);
  });
});
