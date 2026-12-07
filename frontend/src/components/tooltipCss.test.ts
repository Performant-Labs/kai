import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// The tooltip's geometry is CSS, and jsdom does not compute the cascade for pseudo-elements
// (getComputedStyle(el, '::after') is not implemented), so this parses app.css and applies the
// cascade rule by hand: among rules that match the same element/state, the higher specificity
// wins, and for equal specificity the LATER one wins. Issue #139: every app.css assertion stays a
// source check for that reason; which class the buttons and the pane carry is read off the REAL
// mounted window (only the Wails boundary is faked, testing/wailsHarness.ts).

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
import { buttonLabelled, mountComponent, useWailsHarness } from './testing/wailsHarness';

useWailsHarness();

const css = readFileSync(resolve(__dirname, '../app.css'), 'utf8');

interface Rule {
  selector: string;
  body: string;
  order: number;
  spec: [number, number, number];
}

function specificity(sel: string): [number, number, number] {
  const pseudoEls = (sel.match(/::[\w-]+/g) ?? []).length;
  const rest = sel.replace(/::[\w-]+/g, '');
  const classes = (rest.match(/\.[\w-]+|:[\w-]+(\([^)]*\))?|\[[^\]]*\]/g) ?? []).length;
  const types = (rest.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) ?? []).length;
  return [(rest.match(/#[\w-]+/g) ?? []).length, classes, types + pseudoEls];
}

function rules(): Rule[] {
  const out: Rule[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  let order = 0;
  while ((m = re.exec(css))) {
    const body = m[2];
    for (const sel of m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',')) {
      const selector = sel.trim();
      if (selector) out.push({ selector, body, order: order++, spec: specificity(selector) });
    }
  }
  return out;
}

const cmp = (a: Rule, b: Rule) =>
  a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order;

/** Winning `transform` on a `.u-tooltip.u-tooltip--start` element in the given state. */
function winningTransform(
  state: ':hover' | ':focus-visible',
  variant: 'start' | 'end' = 'start',
): string | undefined {
  const matching = rules().filter(
    (r) =>
      /^\.u-tooltip(\.u-tooltip--start|--start|\.u-tooltip--end|--end)?(:hover|:focus-visible)?::after$/.test(
        r.selector,
      ) &&
      !(variant === 'start' ? /--end/ : /--start/).test(r.selector) &&
      (!/:(hover|focus-visible)/.test(r.selector) || r.selector.includes(state)) &&
      /transform:/.test(r.body),
  );
  const winner = matching.sort(cmp).at(-1);
  return winner?.body.match(/transform:\s*([^;]+);/)?.[1].trim();
}

describe('tooltip CSS (duplicate/clipped tooltip fix)', () => {
  for (const state of [':hover', ':focus-visible'] as const) {
    // Source: the winning ::after transform is the CSS cascade, which jsdom does not compute.
    it(`the start variant is not shifted left by translateX(-50%) on ${state}`, () => {
      const t = winningTransform(state);
      expect(t, 'no transform rule found').toBeDefined();
      expect(t).not.toMatch(/translateX\(-50%\)/);
      expect(t).toMatch(/translateY\(0\)/);
    });
  }

  // Source: a ::after transform in app.css, which jsdom does not compute.
  it('the centred variant still centres on hover (translateX(-50%) is applied to plain .u-tooltip)', () => {
    const plain = rules()
      .filter((r) => /^\.u-tooltip(:hover|:focus-visible)::after$/.test(r.selector))
      .map((r) => r.body)
      .join(' ');
    expect(plain).toMatch(/translateX\(-50%\)\s*translateY\(0\)/);
  });

  // Source: ::after geometry and font size in app.css, which jsdom does not lay out.
  it('opens below, wraps at a max-width, and uses the text-scale font size', () => {
    const base = css.match(/\.u-tooltip::after\s*\{([^}]*)\}/)![1];
    expect(base).toMatch(/top:\s*calc\(100% \+ 6px\)/);
    expect(base).toContain('font-size: max(0.625rem, calc(0.6875rem * var(--kai-text-scale)))');
    const start = css.match(/\.u-tooltip--start::after\s*\{([^}]*)\}/)![1];
    expect(start).toMatch(/left:\s*0/);
    expect(start).toMatch(/white-space:\s*normal/);
    expect(start).toMatch(/max-width:\s*min\(24rem, 90vw\)/);
  });

  // Issue #52: a trigger at the RIGHT end of a pane (the pin and auto-clipboard buttons in the FROM
  // header) opens its tooltip leftwards, from the button's right edge; centred, it ran past the
  // pane and was cut off.
  for (const state of [':hover', ':focus-visible'] as const) {
    // Source: the winning ::after transform is the CSS cascade, which jsdom does not compute.
    it(`the end variant is not shifted by translateX(-50%) on ${state}`, () => {
      const t = winningTransform(state, 'end');
      expect(t, 'no transform rule found for the end variant').toBeDefined();
      expect(t).not.toMatch(/translateX\(-50%\)/);
      expect(t).toMatch(/translateY\(0\)/);
    });
  }

  // Source: ::after geometry in app.css, which jsdom does not lay out.
  it('the end variant anchors at the right edge, wraps, and is bounded like the start variant', () => {
    const end = css.match(/\.u-tooltip--end::after\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(end).toMatch(/left:\s*auto/);
    expect(end).toMatch(/right:\s*0/);
    expect(end).toMatch(/white-space:\s*normal/);
    expect(end).toMatch(/width:\s*max-content/);
    expect(end).toMatch(/max-width:\s*min\(24rem, 90vw\)/);
  });

  it('the pin and auto-clipboard buttons in the FROM header use the end variant', async () => {
    const target = await mountComponent(TranslateWindow);
    for (const label of [en.translate.pin, en.translate.autoClipboard]) {
      const btn = buttonLabelled(target, label);
      expect(btn, `${label} button not found`).not.toBeNull();
      expect(btn!.classList.contains('u-tooltip--end')).toBe(true);
    }
  });

  // A pane can be narrower than a tooltip: the left pane shrinks to a quarter of the window (the
  // divider's minimum) and the window itself to about 780 px. The tooltip must never be wider than
  // the room left of its trigger in the pane it opens in (the pin button sits left of the clipboard
  // button, so about 5rem of the pane's width is not available to it), or the pane clips it; container query units measure the pane.
  // Source: an @supports container-query rule in app.css, which jsdom neither evaluates nor lays out.
  it('the end variant is bounded by the width of its pane (container query units), not only by the viewport', () => {
    const supports =
      css.match(
        /@supports\s*\(width:\s*1cqw\)\s*\{[^@]*?\.u-tooltip--end::after\s*\{([^}]*)\}/,
      )?.[1] ?? '';
    expect(supports, 'no @supports (width: 1cqw) rule for .u-tooltip--end::after').toMatch(
      /max-width:\s*min\(24rem,\s*calc\(100cqw - 5rem\)\)/,
    );
    // The plain rule stays as the fallback for a webview without container queries.
    const base = css.match(/\.u-tooltip--end::after\s*\{([^}]*)\}/)![1];
    expect(base).toMatch(/max-width:\s*min\(24rem, 90vw\)/);
  });

  // Source: container-type is CSS, which jsdom does not apply.
  it('the pane container is a container of inline size', () => {
    expect(css).toMatch(/\.u-pane-container\s*\{[^}]*container-type:\s*inline-size/);
  });

  it('the FROM pane, where the end-variant tooltips open, is a pane container', async () => {
    const target = await mountComponent(TranslateWindow);
    const section = buttonLabelled(target, en.translate.pin)!.closest('section');
    expect(section, 'the pin button is not inside a pane section').not.toBeNull();
    expect(section!.classList.contains('u-pane-container')).toBe(true);
  });
});
