import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';

// Issue #144: both panes of the translate window show the text in one real <textarea> that is
// never swapped for a per-word display (SpanText is deleted), with the same text look and
// whitespace-pre-wrap on both sides, and undo/redo write the restored text into the existing source
// textarea with a computed caret (brief Decisions A, B, C, D; criteria 1-6). Issue #139: the REAL
// window is mounted with only the Wails boundary faked (testing/wailsHarness.ts). What stays a
// source check is a retirement guard (a deleted file, component or variable name) and the import
// hygiene of the click-to-edit removal: a render cannot see that a name is gone. The pure caret rule
// is pinned in utils/sourceHistory.test.ts; focus-selects-all in mountedTextAreas.test.ts; real
// layout and WebKit caret painting are hand-test items (criterion 9).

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
import { backTranslateOn } from '../stores/backTranslate';
import { caretAfterRestore } from '../utils/sourceHistory.ts';
import {
  advance,
  buttonLabelled,
  click,
  fill,
  flush,
  land,
  mountComponent,
  pick,
  typeInto,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const componentPath = resolve(__dirname, 'TranslateWindow.svelte');
const src = readFileSync(componentPath, 'utf8');
const scriptEnd = src.indexOf('</script>');
const blank = (m: string) => m.replace(/[^\n]/g, ' ');
/** The script with JS comments blanked. */
const code = src.slice(0, scriptEnd).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, blank);
/** The markup with HTML comments blanked. */
const markup = src.slice(scriptEnd).replace(/<!--[\s\S]*?-->/g, blank);

/** The one class token set both textareas must carry (criterion 4). */
const TEXT_CLASSES = [
  'min-h-0',
  'flex-1',
  'resize-none',
  'bg-transparent',
  'p-4',
  'text-base',
  'leading-relaxed',
  'outline-none',
  'whitespace-pre-wrap',
];

/** Every non-test source file under frontend/src. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|svelte|js)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p);
  }
  return out;
}

let target: HTMLElement;
const areas = () => [...target.querySelectorAll('textarea')] as HTMLTextAreaElement[];
const source = () => areas()[0];
const result = () => areas()[1] as HTMLTextAreaElement | undefined;
const engineSelect = () =>
  target.querySelector(`select[aria-label="${en.translate.engineActive}"]`) as HTMLSelectElement;
const sorted = (el: Element) => [...el.classList].sort();

/**
 * Gives a textarea the scrolling a browser has and jsdom lacks: a settable scrollTop that a write
 * of a different value resets to 0, as WebKit does.
 */
function scrolling(el: HTMLTextAreaElement) {
  const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!;
  let top = 0;
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (v: number) => (top = v),
  });
  Object.defineProperty(el, 'value', {
    configurable: true,
    get: () => value.get!.call(el),
    set: (v: string) => {
      if (v !== value.get!.call(el)) top = 0;
      value.set!.call(el, v);
    },
  });
}

beforeEach(() => {
  autoTranslateOn.set(false);
  backTranslateOn.set(false);
});

async function translated(text = 'Hello A') {
  target = await mountComponent(TranslateWindow);
  await fill('Hola');
  await land('google', 'Hello G');
  await land('apple', text);
}

describe('no per-word display (criterion 1, Decision C)', () => {
  // Source: retirement guard; a render cannot see that a deleted component file is gone.
  it('SpanText.svelte is deleted', () => {
    expect(existsSync(resolve(__dirname, 'SpanText.svelte'))).toBe(false);
  });

  // Source: retirement guard; a render cannot see that a deleted name is absent from every file.
  it('no non-test source file under frontend/src mentions SpanText, comments included', () => {
    const hits = sourceFiles(resolve(__dirname, '..')).filter((f) =>
      /spantext/i.test(readFileSync(f, 'utf8')),
    );
    expect(hits.map((f) => f.slice(f.indexOf('frontend/src')))).toEqual([]);
  });
});

describe('the source pane is always one textarea (criterion 2, Decision A)', () => {
  it('the same source textarea stays through empty, filled, loading, result and Clear', async () => {
    target = await mountComponent(TranslateWindow);
    const el = source();
    expect(el.value).toBe('');
    await fill('Hola');
    expect(source()).toBe(el);
    expect(el.value).toBe('Hola');
    await land('google', 'Hello G');
    await land('apple', 'Hello A');
    expect(source()).toBe(el);
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(source()).toBe(el);
    expect(el.value).toBe('');
  });

  it('focusing, typing in and leaving the source never swaps it for another view', async () => {
    await translated();
    const el = source();
    el.focus();
    await flush();
    typeInto(el, 'Hola amigo');
    await flush();
    el.blur();
    await flush();
    expect(source()).toBe(el);
    expect(el.value).toBe('Hola amigo');
    expect(areas()).toHaveLength(2);
  });

  // Source: retirement guard; a render cannot see that a deleted variable name is gone.
  it('editingSource and enterSourceEdit are gone from the code and the markup', () => {
    for (const name of ['editingSource', 'enterSourceEdit']) {
      expect(code, `script still names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
      expect(markup, `markup still names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  // Source: import hygiene; a render cannot see an unused import left by the removal.
  it('the tick import is dropped with the two click-to-edit functions (no unused import)', () => {
    const m = code.match(/import\s*\{([^}]*)\}\s*from\s*'svelte'/);
    expect(m, "no import from 'svelte'").not.toBeNull();
    expect(m![1]).not.toMatch(/\btick\b/);
  });
});

describe('the result is always one real, editable textarea (criterion 3, Decision B)', () => {
  it('a result shows exactly one result textarea beside the source one', async () => {
    await translated();
    expect(areas()).toHaveLength(2);
    expect(result()!.value).toBe('Hello A');
  });

  it('clicking, focusing and leaving the result text never swaps it for another view', async () => {
    await translated();
    const el = result()!;
    await click(el);
    el.focus();
    await flush();
    el.blur();
    await flush();
    expect(result()).toBe(el);
    expect(el.value).toBe('Hello A');
    expect(areas()).toHaveLength(2);
  });

  it('the result textarea is the same element when another engine is shown', async () => {
    await translated();
    const el = result()!;
    await pick(engineSelect(), 'google');
    expect(result()).toBe(el);
    expect(el.value).toBe('Hello G');
  });

  it('an edit is committed for the shown engine on change; an engine switch drops it (design §3)', async () => {
    await translated();
    const el = result()!;
    expect(el.getAttribute('placeholder')).toBe(en.translate.noResult);
    el.value = 'Edited A';
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    await click(target.querySelector(`button[aria-label="${en.translate.copy}"]`));
    expect(wails.setText).toHaveBeenLastCalledWith('Edited A');
    await pick(engineSelect(), 'google');
    expect(result()!.value).toBe('Hello G');
    await pick(engineSelect(), 'apple');
    expect(result()!.value).toBe('Hello A');
  });

  // Source: retirement guard; a render cannot see that a deleted variable name is gone.
  it('editingResult, enterResultEdit and resultEl are gone from the code and the markup', () => {
    for (const name of ['editingResult', 'enterResultEdit', 'resultEl']) {
      expect(code, `script still names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
      expect(markup, `markup still names ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe('same text look on both sides, breaks kept (criterion 4)', () => {
  it('both textareas carry exactly the shared class set, whitespace-pre-wrap included', async () => {
    await translated();
    expect(sorted(source())).toEqual([...TEXT_CLASSES].sort());
    expect(sorted(result()!)).toEqual([...TEXT_CLASSES].sort());
  });
});

describe('the exact engine string reaches the result textarea (criterion 5)', () => {
  it('leading, trailing and inner whitespace and line breaks are shown as sent', async () => {
    const exact = '  Hello,\n\n   world  \t';
    await translated(exact);
    expect(result()!.value).toBe(exact);
  });
});

describe('undo/redo keep the element and place the caret (criterion 6, Decision D)', () => {
  /** Two typing steps: 'Hello world', then (after the 1 s run ends) 'Hello brave world'. */
  async function twoSteps() {
    target = await mountComponent(TranslateWindow);
    const el = source();
    scrolling(el);
    typeInto(el, 'Hello world');
    await flush();
    await advance(1100);
    typeInto(el, 'Hello brave world');
    await flush();
    await advance(1100);
    return el;
  }

  it('Undo writes the restored text into the same textarea, with a collapsed caret where the change was', async () => {
    const el = await twoSteps();
    const undo = buttonLabelled(target, en.translate.undo)!;
    undo.focus();
    await click(undo);
    expect(source()).toBe(el);
    expect(el.value).toBe('Hello world');
    const caret = caretAfterRestore('Hello brave world', 'Hello world');
    expect(caret).toBe(6);
    expect([el.selectionStart, el.selectionEnd]).toEqual([caret, caret]);
  });

  it('Redo does the same the other way', async () => {
    const el = await twoSteps();
    await click(buttonLabelled(target, en.translate.undo));
    await click(buttonLabelled(target, en.translate.redo));
    expect(source()).toBe(el);
    expect(el.value).toBe('Hello brave world');
    const caret = caretAfterRestore('Hello world', 'Hello brave world');
    expect(caret).toBe(12);
    expect([el.selectionStart, el.selectionEnd]).toEqual([caret, caret]);
  });

  it('keeps the scroll position the text had, and never moves the focus to the textarea', async () => {
    const el = await twoSteps();
    el.scrollTop = 40;
    const undo = buttonLabelled(target, en.translate.undo)!;
    undo.focus();
    await click(undo);
    expect(el.value).toBe('Hello world');
    expect(el.scrollTop).toBe(40);
    expect(document.activeElement).toBe(undo);
  });
});
