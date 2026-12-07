import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #118: the wiring of the source pane's undo/redo in TranslateWindow.svelte. The pure history
// rules (coalescing, limits, the swap step's pair) are pinned in utils/sourceHistory.test.ts; the
// swap step's pair by behaviour in mountedTextAreas.test.ts. Issue #139: the REAL window is mounted
// with only the Wails boundary faked (testing/wailsHarness.ts), so each rule below is what the user
// sees: the text in the source textarea after an edit and an Undo or Redo, and the state of the two
// buttons. The one source check left is a naming rule a render cannot see.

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
import { EventHistoryUse } from '../utils/events';
import {
  advance,
  buttonLabelled,
  click,
  fill,
  fire,
  flush,
  keydown,
  land,
  mountComponent,
  typeInto,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

const KEY = 'kai:translate:session';
let target: HTMLElement;
const source = () => target.querySelectorAll('textarea')[0] as HTMLTextAreaElement;
const result = () => target.querySelectorAll('textarea')[1] as HTMLTextAreaElement | undefined;
const undoBtn = () => buttonLabelled(target, en.translate.undo)!;
const redoBtn = () => buttonLabelled(target, en.translate.redo)!;
const undo = () => click(undoBtn());
const redo = () => click(redoBtn());
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;

/** One user edit of the source textarea, of the given input type. */
async function edit(value: string, inputType = 'insertText', isComposing = false) {
  typeInto(source(), value, inputType, isComposing);
  await flush();
}
/** A beforeinput of the given type on an element, returned so a test can read defaultPrevented. */
function beforeinput(el: Element, inputType: string): InputEvent {
  const e = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType });
  el.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  autoTranslateOn.set(false);
  backTranslateOn.set(false);
});

async function start() {
  target = await mountComponent(TranslateWindow);
}

/** Three typing steps, each after the 1 s run ended: 'a', 'a b', 'a b c'. */
async function threeSteps() {
  await start();
  for (const v of ['a', 'a b', 'a b c']) {
    await edit(v);
    await advance(1100);
  }
}

describe('the history is component state that starts empty', () => {
  it('a restored session opens with nothing to undo or redo', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        input: 'Hola',
        results: { apple: { engine: 'apple', result: 'Hello', from: 'es', to: 'en' } },
        requestedTo: 'en',
        requested: true,
      }),
    );
    await start();
    expect(source().value).toBe('Hola');
    expect(undoBtn().disabled).toBe(true);
    expect(redoBtn().disabled).toBe(true);
    keydown({ key: 'z', metaKey: true }, source());
    await flush();
    expect(source().value).toBe('Hola');
  });

  // Source: a naming rule; a render cannot see what a component-local variable is called.
  it('the history state is not named `history` (it would shadow window.history)', () => {
    const src = readFileSync(resolve(__dirname, 'TranslateWindow.svelte'), 'utf8');
    const code = src
      .slice(0, src.indexOf('</script>'))
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));
    expect(code).not.toMatch(/\blet\s+history\b/);
  });

  it('the stored session carries no history: after edits and an Undo it has its four fields, and a reopened window has nothing to undo', async () => {
    await threeSteps();
    await undo();
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    expect(Object.keys(stored).sort()).toEqual(['input', 'requested', 'requestedTo', 'results']);
    expect(JSON.stringify(stored)).not.toMatch(/undo|redo|history/i);
  });
});

describe('every writer of the source text is one undo step (criterion 5)', () => {
  it('typing: Undo brings back the text before the step, Redo puts it back', async () => {
    await threeSteps();
    await undo();
    expect(source().value).toBe('a b');
    await redo();
    expect(source().value).toBe('a b c');
  });

  it('a fill: Undo brings back the text the fill replaced', async () => {
    await start();
    await edit('typed');
    await fill('Hola');
    expect(source().value).toBe('Hola');
    await undo();
    expect(source().value).toBe('typed');
  });

  it('Clear: Undo brings back the cleared text', async () => {
    await start();
    await fill('Hola');
    await click(buttonLabelled(target, en.translate.clearInput));
    expect(source().value).toBe('');
    await undo();
    expect(source().value).toBe('Hola');
  });

  it('a swap: Undo brings back the text the swap replaced', async () => {
    await start();
    await fill('Hola');
    await land('apple', 'Hello');
    await click(target.querySelector(`button[aria-label="${en.translate.swap}"]`));
    expect(source().value).toBe('Hello');
    await undo();
    expect(source().value).toBe('Hola');
  });

  it('a History "Use": Undo brings back the text it replaced', async () => {
    await start();
    await edit('typed');
    fire(EventHistoryUse, {
      text: 'Adiós',
      result: 'Goodbye',
      from_lang: 'es',
      to_lang: 'en',
      engine: 'apple',
    });
    await flush();
    expect(source().value).toBe('Adiós');
    await undo();
    expect(source().value).toBe('typed');
  });
});

describe('the steps of user edits (criterion 2)', () => {
  it('typing within 1 s of the last keystroke is one step; a pause of 1 s starts a new one', async () => {
    await start();
    await edit('H');
    await advance(900);
    await edit('He');
    await advance(900);
    await edit('Hel');
    await advance(1000);
    await edit('Hell');
    await undo();
    expect(source().value).toBe('Hel');
    await undo();
    expect(source().value).toBe('');
  });

  for (const type of ['insertFromPaste', 'insertFromDrop', 'deleteByCut', 'deleteByDrag']) {
    it(`${type} is a step of its own, even inside a typing run`, async () => {
      await start();
      await edit('Hello');
      await edit('Hello world', type);
      await undo();
      expect(source().value).toBe('Hello');
    });
  }

  for (const [type, composing] of [
    ['insertCompositionText', true],
    ['deleteCompositionText', false],
    ['insertFromComposition', false],
  ] as const) {
    it(`an IME edit (${type}) never splits the run on a pause`, async () => {
      await start();
      await edit('ni');
      await advance(1500);
      await edit('ni hao', type, composing);
      await undo();
      expect(source().value).toBe('');
    });
  }

  it('leaving the textarea ends the typing run', async () => {
    await start();
    await edit('a');
    source().dispatchEvent(new FocusEvent('blur'));
    await flush();
    await edit('ab');
    await undo();
    expect(source().value).toBe('a');
  });
});

describe("the textarea's native undo (Decision B)", () => {
  it('a native historyUndo / historyRedo is cancelled and becomes Kai undo / redo', async () => {
    await threeSteps();
    const u = beforeinput(source(), 'historyUndo');
    await flush();
    expect(u.defaultPrevented).toBe(true);
    expect(source().value).toBe('a b');
    const r = beforeinput(source(), 'historyRedo');
    await flush();
    expect(r.defaultPrevented).toBe(true);
    expect(source().value).toBe('a b c');
  });

  it('within 500 ms of a keyboard undo, the beforeinput the same press raises is cancelled and not applied twice', async () => {
    await threeSteps();
    keydown({ key: 'z', metaKey: true }, source());
    const e = beforeinput(source(), 'historyUndo');
    await flush();
    expect(e.defaultPrevented).toBe(true);
    expect(source().value).toBe('a b');
    await advance(600);
    beforeinput(source(), 'historyUndo');
    await flush();
    expect(source().value).toBe('a');
  });

  it('a native historyUndo input that still gets through is put back and not recorded', async () => {
    await threeSteps();
    typeInto(source(), 'a b', 'historyUndo');
    await flush();
    expect(source().value).toBe('a b c');
    await undo();
    expect(source().value).toBe('a b');
  });

  it('the result textarea keeps its native undo', async () => {
    await start();
    await fill('Hola');
    await land('google', 'Hello G');
    await land('apple', 'Hello');
    await edit('Hola amigo');
    const area = result()!;
    expect(beforeinput(area, 'historyUndo').defaultPrevented).toBe(false);
    const e = keydown({ key: 'z', metaKey: true }, area);
    await flush();
    expect(e.defaultPrevented).toBe(false);
    expect(source().value).toBe('Hola amigo');
  });
});

describe('keyboard shortcuts (criterion 7, Decision B)', () => {
  it.each([
    ['Cmd+Z', { key: 'z', metaKey: true }, 'a b'],
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'a b'],
  ])('%s undoes one step and is cancelled', async (_n, init, after) => {
    await threeSteps();
    const e = keydown(init, source());
    await flush();
    expect(e.defaultPrevented).toBe(true);
    expect(source().value).toBe(after);
  });

  it.each([
    ['Shift+Cmd+Z', { key: 'z', metaKey: true, shiftKey: true }],
    ['Shift+Cmd+Z, upper-case key', { key: 'Z', metaKey: true, shiftKey: true }],
    ['Ctrl+Shift+Z', { key: 'z', ctrlKey: true, shiftKey: true }],
    ['Ctrl+Y', { key: 'y', ctrlKey: true }],
  ])('%s redoes one step and is cancelled', async (_n, init) => {
    await threeSteps();
    await undo();
    const e = keydown(init, source());
    await flush();
    expect(e.defaultPrevented).toBe(true);
    expect(source().value).toBe('a b c');
  });

  it('is cancelled even with nothing left to undo, so the browser undo never runs', async () => {
    await start();
    const e = keydown({ key: 'z', metaKey: true }, source());
    expect(e.defaultPrevented).toBe(true);
  });

  it.each([
    ['with Alt', { key: 'z', metaKey: true, altKey: true }],
    ['during an IME composition', { key: 'z', metaKey: true, isComposing: true }],
  ])('does nothing %s', async (_n, init) => {
    await threeSteps();
    const e = keydown(init, source());
    await flush();
    expect(e.defaultPrevented).toBe(false);
    expect(source().value).toBe('a b c');
  });

  // Cmd+Y is the History shortcut (#60) and Ctrl+Shift+Y no shortcut: neither is redo.
  it.each([
    ['Cmd+Y', { key: 'y', metaKey: true }],
    ['Ctrl+Shift+Y', { key: 'y', ctrlKey: true, shiftKey: true }],
    ['Alt+Ctrl+Y', { key: 'y', ctrlKey: true, altKey: true }],
  ])('%s does not redo', async (_n, init) => {
    await threeSteps();
    await undo();
    keydown(init, source());
    await flush();
    expect(source().value).toBe('a b');
  });

  it('works from a button and from the page, but not from a select or another field', async () => {
    await threeSteps();
    keydown({ key: 'z', metaKey: true }, undoBtn());
    await flush();
    expect(source().value).toBe('a b');
    keydown({ key: 'z', metaKey: true }, document.body);
    await flush();
    expect(source().value).toBe('a');
    const e = keydown({ key: 'z', metaKey: true }, fromSel());
    await flush();
    expect(e.defaultPrevented).toBe(false);
    expect(source().value).toBe('a');
  });
});

describe('undo never translates and never cancels (criterion 6, Decision F)', () => {
  it('Undo and Redo during a running request restore the text only: no request, no cancel, nothing taught or saved', async () => {
    await start();
    await fill('Hola');
    await edit('Hola amigo');
    expect(wails.translate).toHaveBeenCalledTimes(1);
    wails.saveConfig.mockClear();
    await undo();
    expect(source().value).toBe('Hola');
    await redo();
    expect(source().value).toBe('Hola amigo');
    await advance(5000);
    expect(wails.translate).toHaveBeenCalledTimes(1);
    expect(wails.cancel).not.toHaveBeenCalled();
    expect(wails.learn).not.toHaveBeenCalled();
    expect(wails.saveConfig).not.toHaveBeenCalled();
    // The request kept running: its result still lands.
    await land('apple', 'Hello');
    expect(result()!.value).toBe('Hello');
  });

  it('Undo with a result shown leaves the result as it is', async () => {
    await start();
    await fill('Hola');
    await land('google', 'Hello G');
    await land('apple', 'Hello');
    await edit('Hola amigo');
    await undo();
    expect(result()!.value).toBe('Hello');
  });
});

describe('Undo and Redo buttons (criterion 8, Decision E)', () => {
  for (const kind of ['undo', 'redo'] as const) {
    it(`the ${kind} button is an icon button labelled translate.${kind}`, async () => {
      await start();
      const b = kind === 'undo' ? undoBtn() : redoBtn();
      expect(b.getAttribute('aria-label')).toBe(en.translate[kind]);
      expect(b.getAttribute('title')).toBe(en.translate[kind]);
      expect(b.classList.contains('u-icon-btn')).toBe(true);
      expect(b.classList.contains('u-no-drag')).toBe(true);
      expect(b.querySelector('svg')).not.toBeNull();
    });
  }

  it('each is enabled exactly while there is a step to walk, and a click walks one', async () => {
    await start();
    expect([undoBtn().disabled, redoBtn().disabled]).toEqual([true, true]);
    await edit('a');
    expect([undoBtn().disabled, redoBtn().disabled]).toEqual([false, true]);
    await undo();
    expect(source().value).toBe('');
    expect([undoBtn().disabled, redoBtn().disabled]).toEqual([true, false]);
    await redo();
    expect(source().value).toBe('a');
    expect([undoBtn().disabled, redoBtn().disabled]).toEqual([false, true]);
  });

  it('sits in the source footer in the order Clear, Undo, Redo, Copy', async () => {
    await start();
    // The footer is the row under the source textarea that holds the Undo button.
    const footer = source().nextElementSibling!;
    expect(footer.contains(undoBtn())).toBe(true);
    const row = [...footer.querySelectorAll('button')];
    const order = [
      buttonLabelled(footer, en.translate.clearInput),
      undoBtn(),
      redoBtn(),
      footer.querySelector(`button[aria-label="${en.common.copy}"]`),
    ].map((b) => row.indexOf(b as HTMLButtonElement));
    expect(order.every((i) => i > -1)).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  it('the catalogs carry non-empty, distinct undo/redo tooltips per language (issue #173: expanded to be more descriptive)', () => {
    const enT = en.translate as unknown as Record<string, string>;
    const zhT = zh.translate as unknown as Record<string, string>;
    expect(enT.undo).toBeTruthy();
    expect(enT.redo).toBeTruthy();
    expect(enT.undo).not.toBe(enT.redo);
    expect(zhT.undo).toBeTruthy();
    expect(zhT.redo).toBeTruthy();
    expect(zhT.undo).not.toBe(zhT.redo);
    expect(zhT.undo).not.toBe(enT.undo);
    expect(zhT.redo).not.toBe(enT.redo);
  });
});
