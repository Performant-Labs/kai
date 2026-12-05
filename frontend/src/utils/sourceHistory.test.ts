// issue #118 (Tester, RED): the pure undo/redo history of the translate window's source pane, in
// the new module utils/sourceHistory.ts (brief Decision A; imported here by its export names).
// No Svelte, no DOM, no timers: the clock is the `now` argument everywhere, so no test sleeps.
//
// Contract (brief Decision A, the field names are the contract):
//   SourceHistory = { undo: string[] (oldest first); redo: string[] (most recent last);
//                     chars: number (total length of undo + redo); typingAt: number | null }
//   record(h, prev, next, kind, now, limits?) / breakTyping(h) / undo(h, current) / redo(h, current)
//   canUndo(h) / canRedo(h) / emptyHistory() / DEFAULT_LIMITS
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIMITS,
  breakTyping,
  canRedo,
  caretAfterRestore,
  canUndo,
  emptyHistory,
  record,
  redo,
  undo,
  type ChangeKind,
  type HistoryLimits,
  type SourceHistory,
} from './sourceHistory.ts';

const T0 = 1_000_000; // an arbitrary non-zero clock origin
// Language pairs for the swap steps (issue #211, #170 section 11).
const EN_ES = { from: 'en', to: 'es' };
const ES_EN = { from: 'es', to: 'en' };

/** Sum of the lengths of every undo and redo entry: what `chars` must always equal. */
const heldChars = (h: SourceHistory) => [...h.undo, ...h.redo].reduce((n, s) => n + s.length, 0);

/** Records a chain of texts, one step per text (program changes never coalesce). */
function programChain(texts: string[], limits?: HistoryLimits): SourceHistory {
  let h = emptyHistory();
  for (let i = 1; i < texts.length; i++)
    h = record(h, texts[i - 1], texts[i], 'program', T0 + i, limits);
  return h;
}

/** Deep-freezes a history so any in-place mutation throws (strict-mode ESM). */
function frozen(h: SourceHistory): SourceHistory {
  Object.freeze(h.undo);
  Object.freeze(h.redo);
  return Object.freeze(h);
}

describe('defaults and the empty history', () => {
  it('DEFAULT_LIMITS are 100 steps, 2,000,000 characters and a 1000 ms typing window', () => {
    expect(DEFAULT_LIMITS).toEqual({ maxSteps: 100, maxChars: 2_000_000, coalesceMs: 1000 });
  });

  it('an empty history holds nothing and can neither undo nor redo', () => {
    const h = emptyHistory();
    expect(h.undo).toEqual([]);
    expect(h.redo).toEqual([]);
    expect(h.chars).toBe(0);
    expect(h.typingAt).toBeNull();
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it('undo and redo on an empty history return null', () => {
    expect(undo(emptyHistory(), 'text')).toBeNull();
    expect(redo(emptyHistory(), 'text')).toBeNull();
  });

  it('each call to emptyHistory returns an independent value', () => {
    const a = emptyHistory();
    const b = record(a, '', 'x', 'program', T0);
    expect(canUndo(b)).toBe(true);
    expect(canUndo(emptyHistory())).toBe(false);
  });
});

describe('typing coalesces into one step (criterion 2)', () => {
  it('the first typing record pushes the text before it and opens a run', () => {
    const h = record(emptyHistory(), '', 'a', 'typing', T0);
    expect(h.undo).toEqual(['']);
    expect(h.typingAt).toBe(T0);
    expect(canUndo(h)).toBe(true);
  });

  it('typing records with gaps under 1000 ms are one step', () => {
    let h = record(emptyHistory(), 'Hi', 'Hi ', 'typing', T0);
    h = record(h, 'Hi ', 'Hi t', 'typing', T0 + 200);
    h = record(h, 'Hi t', 'Hi th', 'typing', T0 + 999 + 200);
    expect(h.undo).toEqual(['Hi']);
  });

  it('the window slides: a sentence typed without a 1 s pause is one step however long it takes', () => {
    const text = 'Typing a whole sentence';
    let h = emptyHistory();
    for (let i = 0; i < text.length; i++)
      h = record(h, text.slice(0, i), text.slice(0, i + 1), 'typing', T0 + i * 900);
    expect(h.undo).toEqual(['']);
    expect(h.typingAt).toBe(T0 + (text.length - 1) * 900);
  });

  it('a gap of exactly 1000 ms starts a new step', () => {
    let h = record(emptyHistory(), '', 'a', 'typing', T0);
    h = record(h, 'a', 'ab', 'typing', T0 + 1000);
    expect(h.undo).toEqual(['', 'a']);
  });

  it('a gap of 999 ms does not start a new step', () => {
    let h = record(emptyHistory(), '', 'a', 'typing', T0);
    h = record(h, 'a', 'ab', 'typing', T0 + 999);
    expect(h.undo).toEqual(['']);
  });

  it('typing, a pause, then more typing is two steps; undo removes the second run whole', () => {
    let h = record(emptyHistory(), '', 'O', 'typing', T0);
    h = record(h, 'O', 'On', 'typing', T0 + 100);
    h = record(h, 'On', 'One', 'typing', T0 + 200);
    h = record(h, 'One', 'One ', 'typing', T0 + 2000);
    h = record(h, 'One ', 'One t', 'typing', T0 + 2100);
    h = record(h, 'One t', 'One two', 'typing', T0 + 2200);
    expect(h.undo).toEqual(['', 'One']);
    const u = undo(h, 'One two');
    expect(u?.text).toBe('One');
  });

  it('the coalescing window comes from the limits argument', () => {
    const limits: HistoryLimits = { ...DEFAULT_LIMITS, coalesceMs: 50 };
    let h = record(emptyHistory(), '', 'a', 'typing', T0, limits);
    h = record(h, 'a', 'ab', 'typing', T0 + 49, limits);
    h = record(h, 'ab', 'abc', 'typing', T0 + 49 + 50, limits);
    expect(h.undo).toEqual(['', 'ab']);
  });

  it('breakTyping (blur) ends the run: the next keystroke is a new step even within 1000 ms', () => {
    let h = record(emptyHistory(), '', 'a', 'typing', T0);
    h = breakTyping(h);
    expect(h.typingAt).toBeNull();
    h = record(h, 'a', 'ab', 'typing', T0 + 10);
    expect(h.undo).toEqual(['', 'a']);
  });

  it('breakTyping leaves both stacks alone', () => {
    const h = record(record(emptyHistory(), '', 'a', 'program', T0), 'a', 'ab', 'typing', T0 + 1);
    const b = breakTyping(h);
    expect(b.undo).toEqual(h.undo);
    expect(b.redo).toEqual(h.redo);
    expect(b.chars).toBe(h.chars);
  });
});

describe('IME composition never splits on a pause (criterion 2)', () => {
  it('compose records inside an open run never push on a time gap', () => {
    let h = record(emptyHistory(), '', 'n', 'compose', T0);
    h = record(h, 'n', 'ni', 'compose', T0 + 5000);
    h = record(h, 'ni', '你', 'compose', T0 + 60_000);
    expect(h.undo).toEqual(['']);
  });

  it('a compose record continuing a typing run does not split on a gap either', () => {
    let h = record(emptyHistory(), '', 'a ', 'typing', T0);
    h = record(h, 'a ', 'a n', 'compose', T0 + 3000);
    expect(h.undo).toEqual(['']);
  });

  it('compose with no open run pushes the text before it and opens a run', () => {
    const h = record(
      breakTyping(record(emptyHistory(), '', 'x', 'typing', T0)),
      'x',
      'xn',
      'compose',
      T0 + 1,
    );
    expect(h.undo).toEqual(['', 'x']);
    expect(h.typingAt).not.toBeNull();
  });
});

describe('paste and program changes are always their own step (criterion 2, Decision C)', () => {
  for (const kind of ['paste', 'program'] as ChangeKind[]) {
    it(`${kind} pushes even inside an open typing run`, () => {
      let h = record(emptyHistory(), '', 'a', 'typing', T0);
      h = record(h, 'a', 'a pasted', kind, T0 + 10);
      expect(h.undo).toEqual(['', 'a']);
    });

    it(`${kind} closes the run: typing right after it is a new step`, () => {
      let h = record(emptyHistory(), '', 'a', 'typing', T0);
      h = record(h, 'a', 'a pasted', kind, T0 + 10);
      expect(h.typingAt).toBeNull();
      h = record(h, 'a pasted', 'a pasted!', 'typing', T0 + 20);
      expect(h.undo).toEqual(['', 'a', 'a pasted']);
    });

    it(`two ${kind} records in a row are two steps`, () => {
      let h = record(emptyHistory(), '', 'one', kind, T0);
      h = record(h, 'one', 'two', kind, T0 + 1);
      expect(h.undo).toEqual(['', 'one']);
    });
  }
});

describe('an unchanged text records nothing (criterion 2, Decision C)', () => {
  for (const kind of ['typing', 'compose', 'paste', 'program'] as ChangeKind[]) {
    it(`${kind} with prev === next is a no-op and keeps redo`, () => {
      const base = programChain(['a', 'b', 'c']);
      const u = undo(base, 'c')!;
      expect(canRedo(u.history)).toBe(true);
      const after = record(u.history, 'b', 'b', kind, T0 + 50);
      expect(after.undo).toEqual(u.history.undo);
      expect(after.redo).toEqual(u.history.redo);
      expect(after.chars).toBe(u.history.chars);
      expect(canRedo(after)).toBe(true);
    });
  }

  it('Clear on an empty pane records nothing', () => {
    const h = record(emptyHistory(), '', '', 'program', T0);
    expect(canUndo(h)).toBe(false);
  });
});

describe('undo / redo order (criterion 3)', () => {
  it('walks three steps back and forward in order', () => {
    const h = programChain(['', 'one', 'two', 'three']);
    const u1 = undo(h, 'three')!;
    expect(u1.text).toBe('two');
    const u2 = undo(u1.history, u1.text)!;
    expect(u2.text).toBe('one');
    const u3 = undo(u2.history, u2.text)!;
    expect(u3.text).toBe('');
    expect(undo(u3.history, u3.text)).toBeNull();
    expect(canUndo(u3.history)).toBe(false);
    expect(canRedo(u3.history)).toBe(true);

    const r1 = redo(u3.history, u3.text)!;
    expect(r1.text).toBe('one');
    const r2 = redo(r1.history, r1.text)!;
    expect(r2.text).toBe('two');
    const r3 = redo(r2.history, r2.text)!;
    expect(r3.text).toBe('three');
    expect(redo(r3.history, r3.text)).toBeNull();
    expect(canRedo(r3.history)).toBe(false);
    expect(canUndo(r3.history)).toBe(true);
  });

  it('undo moves the current text onto redo; redo moves it back onto undo', () => {
    const h = programChain(['a', 'b']);
    const u = undo(h, 'b')!;
    expect(u.history.undo).toEqual([]);
    expect(u.history.redo).toEqual(['b']);
    const r = redo(u.history, 'a')!;
    expect(r.history.undo).toEqual(['a']);
    expect(r.history.redo).toEqual([]);
  });

  it('undo stores the current text given by the caller, not a recorded one', () => {
    // The caller passes what is on screen; that is what redo must bring back.
    const h = programChain(['a', 'b']);
    const u = undo(h, 'b edited')!;
    expect(redo(u.history, u.text)!.text).toBe('b edited');
  });

  it('a new record after an undo clears redo', () => {
    const h = programChain(['', 'one', 'two']);
    const u = undo(h, 'two')!;
    expect(canRedo(u.history)).toBe(true);
    const n = record(u.history, 'one', 'one!', 'typing', T0 + 100);
    expect(n.redo).toEqual([]);
    expect(canRedo(n)).toBe(false);
    expect(n.undo).toEqual(['', 'one']);
  });

  it('undo closes the typing run: typing right after an undo is a new step', () => {
    let h = record(emptyHistory(), '', 'a', 'typing', T0);
    h = record(h, 'a', 'ab', 'typing', T0 + 100);
    const u = undo(h, 'ab')!;
    expect(u.text).toBe('');
    expect(u.history.typingAt).toBeNull();
    const n = record(u.history, '', 'x', 'typing', T0 + 200);
    expect(n.undo).toEqual(['']);
    expect(canUndo(n)).toBe(true);
  });

  it('redo closes the typing run too', () => {
    const h = programChain(['a', 'b']);
    const u = undo(h, 'b')!;
    const r = redo(u.history, u.text)!;
    expect(r.history.typingAt).toBeNull();
  });
});

describe('undo after Clear and after swap (Decision G)', () => {
  it('undo after Clear returns the cleared text; redo empties it again', () => {
    let h = record(emptyHistory(), '', 'abc', 'typing', T0);
    h = record(h, 'abc', '', 'program', T0 + 5000);
    const u = undo(h, '')!;
    expect(u.text).toBe('abc');
    const r = redo(u.history, u.text)!;
    expect(r.text).toBe('');
  });

  // Issue #211 (#170 section 11), rewriting #118's text-only swap undo on purpose: a swap step
  // carries the pair from before the swap, and undo gives both back.
  it('undo after a swap returns the source text and the language pair from before the swap', () => {
    const h = record(
      emptyHistory(),
      'Good morning',
      'Buenos días',
      'program',
      T0,
      DEFAULT_LIMITS,
      EN_ES,
    );
    const u = undo(h, 'Buenos días', ES_EN)!;
    expect(u.text).toBe('Good morning');
    expect(u.pair).toEqual(EN_ES);
  });

  it('undo after a hotkey fill returns the earlier text', () => {
    let h = record(emptyHistory(), '', 'draft', 'typing', T0);
    h = record(h, 'draft', 'filled from the clipboard', 'program', T0 + 10);
    expect(undo(h, 'filled from the clipboard')!.text).toBe('draft');
  });
});

describe('caps (criterion 4)', () => {
  it('101 records leave 100 undo steps, the oldest dropped', () => {
    const texts = Array.from({ length: 102 }, (_, i) => `t${i}`);
    const h = programChain(texts); // 101 records: prevs t0..t100
    expect(h.undo.length).toBe(100);
    expect(h.undo[0]).toBe('t1');
    expect(h.undo[99]).toBe('t100');
  });

  it('the step cap comes from the limits argument', () => {
    const texts = Array.from({ length: 12 }, (_, i) => `t${i}`);
    const h = programChain(texts, { ...DEFAULT_LIMITS, maxSteps: 5 });
    expect(h.undo).toEqual(['t6', 't7', 't8', 't9', 't10']);
  });

  it('25 records of 100,000 characters keep at most 2,000,000 characters (20 steps), oldest dropped', () => {
    const texts = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i).repeat(100_000));
    const h = programChain(texts);
    expect(h.chars).toBeLessThanOrEqual(2_000_000);
    expect(h.chars).toBe(heldChars(h));
    expect(h.undo.length).toBe(20);
    expect(h.undo[h.undo.length - 1]).toBe(texts[24]); // newest kept
    expect(h.undo[0]).toBe(texts[5]); // the five oldest are gone
  });

  it('the newest entry is kept even when it alone exceeds the character cap', () => {
    const limits: HistoryLimits = { ...DEFAULT_LIMITS, maxChars: 10 };
    const huge = 'x'.repeat(50);
    let h = record(emptyHistory(), 'short', huge, 'program', T0, limits);
    h = record(h, huge, '', 'program', T0 + 1, limits); // Clear of a huge document
    expect(h.undo).toEqual([huge]);
    expect(undo(h, '')!.text).toBe(huge);
  });

  it('Clear of a document larger than the default cap is still undoable', () => {
    const doc = 'y'.repeat(2_500_000);
    let h = record(emptyHistory(), '', doc, 'paste', T0);
    h = record(h, doc, '', 'program', T0 + 1);
    expect(canUndo(h)).toBe(true);
    expect(undo(h, '')!.text).toBe(doc);
  });
});

describe('chars bookkeeping', () => {
  it('chars equals the total length of undo + redo entries through records, undo and redo', () => {
    let h = programChain(['', 'ab', 'abcd', 'abcdef']);
    expect(h.chars).toBe(heldChars(h));
    const u1 = undo(h, 'abcdef')!;
    expect(u1.history.chars).toBe(heldChars(u1.history));
    const u2 = undo(u1.history, u1.text)!;
    expect(u2.history.chars).toBe(heldChars(u2.history));
    const r = redo(u2.history, u2.text)!;
    expect(r.history.chars).toBe(heldChars(r.history));
    h = record(r.history, r.text, 'new', 'program', T0 + 99);
    expect(h.chars).toBe(heldChars(h));
    expect(breakTyping(h).chars).toBe(heldChars(h));
  });
});

describe('purity: no function mutates its input', () => {
  it('record, breakTyping, undo and redo leave a frozen input untouched', () => {
    const base = frozen(programChain(['', 'a', 'b', 'c']));
    const snapshot = JSON.stringify(base);
    const u = undo(base, 'c')!;
    frozen(u.history);
    const uSnap = JSON.stringify(u.history);
    record(base, 'c', 'd', 'typing', T0 + 5);
    record(base, 'c', 'd', 'program', T0 + 5);
    breakTyping(record(base, 'c', 'd', 'typing', T0 + 5));
    breakTyping(base);
    redo(u.history, u.text);
    record(u.history, u.text, 'z', 'paste', T0 + 6);
    expect(JSON.stringify(base)).toBe(snapshot);
    expect(JSON.stringify(u.history)).toBe(uSnap);
  });

  it('record returns a new object for a real change', () => {
    const h = emptyHistory();
    const n = record(h, '', 'a', 'typing', T0);
    expect(n).not.toBe(h);
    expect(h.undo).toEqual([]);
  });
});

// Issue #144 (Tester, RED): where the caret goes when undo or redo restores a text (brief
// Decision D). Computed from the step's two texts, not recorded: the end of the changed range in
// the restored text, as a collapsed caret. Offsets are UTF-16 code units (what selectionStart
// uses), and the caret never lands between a high and a low surrogate.
describe('caretAfterRestore (issue #144, Decision D)', () => {
  it('undo of typed text: the caret sits where the typing began', () => {
    expect(caretAfterRestore('Hello world', 'Hello')).toBe(5);
    expect(caretAfterRestore('abc', 'ac')).toBe(1);
  });

  it('undo of a deletion: the caret sits right after the restored text', () => {
    expect(caretAfterRestore('Hel world', 'Hello world')).toBe(5);
  });

  it('undo of Clear: the end of the text', () => {
    expect(caretAfterRestore('', 'abc')).toBe(3);
  });

  it('redo of typing: the end of the retyped text', () => {
    expect(caretAfterRestore('Hello', 'Hello world')).toBe(11);
  });

  it('identical texts: restored.length', () => {
    expect(caretAfterRestore('same', 'same')).toBe(4);
  });

  it('a whole-text replacement (a swap): the end of the text', () => {
    expect(caretAfterRestore('Hello', 'Bonjour')).toBe(7);
  });

  it('CJK: the caret sits where the typing began', () => {
    expect(caretAfterRestore('你好世界', '你好')).toBe(2);
  });

  it('an emoji differing only in its low surrogate: 4, never 3 (inside the pair)', () => {
    expect(caretAfterRestore('ab\u{1F600}', 'ab\u{1F601}')).toBe(4);
  });

  it('the suffix boundary never splits a pair: U+1F600 and U+10600 share their low surrogate', () => {
    // 'x' + D83D DE00 vs 'x' + D801 DE00: the common suffix is the lone DE00, which would put the
    // caret at 2, between D801 and DE00. The guard steps it back: the caret goes after the pair.
    expect(caretAfterRestore('x\u{1F600}', 'x\u{10600}')).toBe(3);
  });

  it('the prefix boundary never splits a pair: undo of inserting one emoji before another', () => {
    // shown 'X😀' (X D83D DE00), restored 'X😁😀' (X D83D DE01 D83D DE00). The raw common prefix is
    // X D83D (2, inside 😁); stepped back to 1 before it bounds the suffix, the changed range in
    // the restored text is 😁 at [1, 3), so the caret sits right after it, at 3.
    expect(caretAfterRestore('X\u{1F600}', 'X\u{1F601}\u{1F600}')).toBe(3);
  });

  it('is total: lone surrogates and empty strings never throw and stay in range', () => {
    for (const [a, b] of [
      ['', ''],
      ['abc', ''],
      ['\uD83D', 'a\uDE00'],
      ['\uDE00', '\uD83D'],
      ['a\uD83D', 'a\uD83D\uD83D'],
    ]) {
      const c = caretAfterRestore(a, b);
      expect(Number.isInteger(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(b.length);
    }
  });

  it('property: over random pairs the caret lies in [0, restored.length] and never splits a pair', () => {
    // A seeded LCG, so every run checks the same pairs (no flakiness, no clock).
    let seed = 144;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const alphabet = [
      'a',
      'b',
      ' ',
      '\n',
      '你',
      '\u{1F600}',
      '\u{1F601}',
      '\u{10600}',
      '\u{1F400}',
    ];
    const word = () =>
      Array.from({ length: rand(7) }, () => alphabet[rand(alphabet.length)]).join('');
    const isHigh = (u: number) => u >= 0xd800 && u <= 0xdbff;
    const isLow = (u: number) => u >= 0xdc00 && u <= 0xdfff;
    for (let i = 0; i < 2000; i++) {
      const common = word();
      const shown = rand(2) ? common + word() + word() : word() + common;
      const restored = rand(2) ? common + word() : word() + common + word();
      const c = caretAfterRestore(shown, restored);
      const at = `caretAfterRestore(${JSON.stringify(shown)}, ${JSON.stringify(restored)}) = ${c}`;
      expect(Number.isInteger(c), at).toBe(true);
      expect(c, at).toBeGreaterThanOrEqual(0);
      expect(c, at).toBeLessThanOrEqual(restored.length);
      const split =
        c > 0 &&
        c < restored.length &&
        isHigh(restored.charCodeAt(c - 1)) &&
        isLow(restored.charCodeAt(c));
      expect(split, at).toBe(false);
    }
  });
});

// Issue #211 (#170 section 11): undo after a swap restores the languages as well. A step can carry
// an optional language pair: swap() records its new source text as a program step with the pair
// that was in force before it (record's optional last argument). Undo and redo take the pair on
// screen now (their optional last argument) and give back the pair to apply, `pair`, only when the
// step they walk carries one; the window then applies it and persists it through persistLangs.
// No pair is ever invented for a step that had none, so undoing typing never touches the languages.
// The undo and redo stacks stay lists of texts (heldChars above reads them), and the caps are
// unchanged. Contract:
//   record(h, prev, next, kind, now, limits?, pair?)   pair = the pair before the change
//   undo(h, current, currentPair?) / redo(h, current, currentPair?) -> { history, text, pair? }
describe('a swap step carries the language pair (#170 section 11)', () => {
  const noPair = (r: { pair?: unknown } | null) => r?.pair ?? null;

  it('redo after undoing a swap re-applies the swapped pair, and undo again restores the earlier one', () => {
    const h = record(
      emptyHistory(),
      'Good morning',
      'Buenos días',
      'program',
      T0,
      DEFAULT_LIMITS,
      EN_ES,
    );
    const u = undo(h, 'Buenos días', ES_EN)!;
    expect(u.pair).toEqual(EN_ES);
    const r = redo(u.history, u.text, EN_ES)!;
    expect(r.text).toBe('Buenos días');
    expect(r.pair).toEqual(ES_EN);
    const again = undo(r.history, r.text, ES_EN)!;
    expect(again.text).toBe('Good morning');
    expect(again.pair).toEqual(EN_ES);
  });

  it('each step keeps its own pair through a mixed history; a step without one never gives one back', () => {
    let h = record(emptyHistory(), '', 'Good morning', 'typing', T0);
    h = record(h, 'Good morning', 'Buenos días', 'program', T0 + 5000, DEFAULT_LIMITS, EN_ES);
    h = record(h, 'Buenos días', 'Buenos días, amigo', 'typing', T0 + 10_000);
    h = record(h, 'Buenos días, amigo', '', 'program', T0 + 15_000); // Clear: a program step, no pair
    const u1 = undo(h, '', ES_EN)!;
    expect(u1.text).toBe('Buenos días, amigo');
    expect(noPair(u1)).toBeNull();
    const u2 = undo(u1.history, u1.text, ES_EN)!;
    expect(u2.text).toBe('Buenos días');
    expect(noPair(u2)).toBeNull();
    const u3 = undo(u2.history, u2.text, ES_EN)!;
    expect(u3.text).toBe('Good morning');
    expect(u3.pair).toEqual(EN_ES);
    const u4 = undo(u3.history, u3.text, EN_ES)!;
    expect(u4.text).toBe('');
    expect(noPair(u4)).toBeNull();
    // Forward again: only the swap step brings a pair.
    const r1 = redo(u4.history, u4.text, EN_ES)!;
    expect(noPair(r1)).toBeNull();
    const r2 = redo(r1.history, r1.text, EN_ES)!;
    expect(r2.text).toBe('Buenos días');
    expect(r2.pair).toEqual(ES_EN);
    const r3 = redo(r2.history, r2.text, ES_EN)!;
    expect(noPair(r3)).toBeNull();
  });
});
