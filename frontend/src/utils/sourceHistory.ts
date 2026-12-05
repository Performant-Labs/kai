// The undo/redo history of the translate window's source text (issue #118).
//
// The browser's own undo of the source textarea cannot be relied on: Clear, swap and a hotkey or
// clipboard fill write the text directly, so the native undo never sees them. Kai owns the undo of
// the source text completely: every change is recorded here, and the window's Undo and Redo (the
// buttons, Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y) walk back and forth through it.
//
// This module is the pure half: the history value and total functions over it. Every function
// returns a new value and mutates nothing, so assigning the result to a Svelte $state is the only
// reactivity needed. Pure function of plain values, like translateSession.ts / translateProgress.ts:
// no bindings import, no DOM, no clock (the caller passes `now`). TranslateWindow.svelte owns the
// wiring: one writer of the text (setSource) records every change, and applyUndo / applyRedo are
// the only other writers. caretAfterRestore (issue #144) is the caret rule for a restored step:
// where the caret goes when undo or redo puts a text back, computed from the two texts, so a step
// stays a plain string.
//
// Steps. A step is a snapshot of the whole text before a change:
// - typing coalesces: a run of typing records is one step. The run ends at the first pause of
//   coalesceMs or more (a sliding window, so "type a sentence, pause" is one step), at breakTyping
//   (the textarea lost focus), and at any paste or program change, undo or redo;
// - compose (an IME composition) continues an open run whatever the pause, so a pause inside a
//   composition never leaves a half-composed step; with no run open it starts one, like typing;
// - paste (also cut, drag and drop) and program (Clear, swap, a fill) are always a step of their
//   own and end the run;
// - a change that leaves the text as it was records nothing (Clear on an empty pane, a swap with
//   no result on screen, a fill with the same text), and keeps redo.
// Any recorded change clears redo.
//
// Language pairs (issue #211, #170 section 11). A step can carry the language pair that was in force
// before it: the swap records its new source text with the pair it replaced. Undo and redo are told
// the pair on screen now and give back the pair to apply only when the step they walk carries one,
// so undoing typing never touches the languages. The pairs sit in their own lists beside the texts,
// index for index (null where a step has none): the texts stay plain strings and the caps count
// only them.
//
// Caps. At most maxSteps undo steps and at most maxChars characters in the two stacks together; the
// oldest undo entries are dropped first, but the newest one is always kept, so Clear of a document
// larger than the cap can still be undone. The caps apply when a change is recorded. Undo and redo
// only move texts between the stacks and the text on screen, which the caller holds anyway: they
// never create a text, so what is held in memory (both stacks plus the text on screen) does not
// change and they drop nothing. Until the next record, `chars` can therefore exceed maxChars by the
// length of the text that was on screen.
//
// Snapshots of whole texts rather than diffs: the simplest correct model. JS strings are immutable,
// so an entry shared with the text on screen costs nothing extra, and the character cap bounds the
// worst case (100 steps of a 100,000-character document would be 10,000,000 characters; the cap
// keeps 20 of them).

/** What changed the source text; decides how the change is grouped into undo steps. */
export type ChangeKind = 'typing' | 'compose' | 'paste' | 'program';

/** The bounds of the history and its typing window. */
export interface HistoryLimits {
  /** The most undo steps kept; the oldest go first. */
  maxSteps: number;
  /** The most characters held in the undo and redo stacks together (the newest entry is kept). */
  maxChars: number;
  /** A pause of this many ms or more between two typing records starts a new step. */
  coalesceMs: number;
}

/** 100 steps, 2,000,000 characters, a 1 s typing window. */
export const DEFAULT_LIMITS: HistoryLimits = {
  maxSteps: 100,
  maxChars: 2_000_000,
  coalesceMs: 1000,
};

/** A from/to language pair, as the window's two dropdowns hold it. */
export interface LangPair {
  readonly from: string;
  readonly to: string;
}

/** The history of the source text. Never mutated: every function returns a new value. */
export interface SourceHistory {
  /** The text before each recorded step, oldest first; undo takes the last one. */
  readonly undo: readonly string[];
  /** The texts undone, most recent last; redo takes the last one. Any new record clears it. */
  readonly redo: readonly string[];
  /**
   * The language pair before each undo step, index for index with `undo`; null for a step that
   * changed no languages (issue #211). Absent is the same as all null.
   */
  readonly undoPairs?: readonly (LangPair | null)[];
  /** The pair redo re-applies, index for index with `redo`; null where the step had none. */
  readonly redoPairs?: readonly (LangPair | null)[];
  /** The total length of the undo and redo entries. */
  readonly chars: number;
  /** The time of the last typing or compose record while a run is open; null when none is. */
  readonly typingAt: number | null;
}

/** The empty history: nothing to undo or redo, no typing run open. A fresh value on every call. */
export function emptyHistory(): SourceHistory {
  return { undo: [], redo: [], chars: 0, typingAt: null };
}

// The summed length of a list of texts.
function lengthOf(texts: readonly string[]): number {
  let n = 0;
  for (const text of texts) n += text.length;
  return n;
}

// The pair list of a history side, filled out with null to `length` (a history built before pairs
// existed, or by hand, has none).
function pairsOf(
  pairs: readonly (LangPair | null)[] | undefined,
  length: number,
): (LangPair | null)[] {
  const out: (LangPair | null)[] = [];
  for (let i = 0; i < length; i++) out.push(pairs?.[i] ?? null);
  return out;
}

// The history after a push onto undo, with the caps applied: the oldest undo entry is dropped
// while there are more than maxSteps entries, or while more than maxChars characters are held and
// more than one entry is left (the newest entry is always kept). Redo is empty: the record that
// pushed has just cleared it. `undo` and `undoPairs` are the caller's new arrays, index for index;
// they are sliced, never changed.
function pushed(
  undo: string[],
  undoPairs: (LangPair | null)[],
  chars: number,
  typingAt: number | null,
  limits: HistoryLimits,
): SourceHistory {
  let drop = 0;
  let held = chars;
  while (
    drop < undo.length &&
    (undo.length - drop > limits.maxSteps || (held > limits.maxChars && undo.length - drop > 1))
  ) {
    held -= undo[drop].length;
    drop += 1;
  }
  return {
    undo: drop > 0 ? undo.slice(drop) : undo,
    redo: [],
    undoPairs: drop > 0 ? undoPairs.slice(drop) : undoPairs,
    redoPairs: [],
    chars: held,
    typingAt,
  };
}

/**
 * Records a change of the source text and returns the new history.
 *
 * - prev === next: nothing changed; the same history comes back (no step, redo kept).
 * - Otherwise redo is cleared, and by kind:
 *   - typing: inside an open run (typingAt set) and less than coalesceMs after its last record,
 *     nothing is pushed and the run slides on (typingAt = now); otherwise prev is pushed and a run
 *     opens at now;
 *   - compose: like typing, but an open run is never ended by a pause;
 *   - paste, program: prev is always pushed and the run ends.
 * - After a push the caps apply (see pushed above).
 *
 * @param h the history before the change
 * @param prev the text before the change
 * @param next the text after the change
 * @param kind what made the change
 * @param now the caller's clock, in ms (only differences are used)
 * @param limits the caps and the typing window; DEFAULT_LIMITS when omitted
 * @param pair the language pair before the change, for a change that also changed the languages
 *   (the swap, issue #211); undo gives it back. Omitted for every other change.
 */
export function record(
  h: SourceHistory,
  prev: string,
  next: string,
  kind: ChangeKind,
  now: number,
  limits: HistoryLimits = DEFAULT_LIMITS,
  pair?: LangPair,
): SourceHistory {
  if (prev === next) return h;
  // A real change clears redo, so the redo entries no longer count.
  const chars = h.chars - lengthOf(h.redo);
  const undoPairs = pairsOf(h.undoPairs, h.undo.length);
  if (kind === 'typing' || kind === 'compose') {
    const at = h.typingAt;
    if (at !== null && (kind === 'compose' || now - at < limits.coalesceMs)) {
      return { undo: h.undo, redo: [], undoPairs, redoPairs: [], chars, typingAt: now };
    }
    return pushed(
      [...h.undo, prev],
      [...undoPairs, pair ?? null],
      chars + prev.length,
      now,
      limits,
    );
  }
  return pushed([...h.undo, prev], [...undoPairs, pair ?? null], chars + prev.length, null, limits);
}

/** Ends the typing run (the textarea lost focus): the next typing record starts a new step. */
export function breakTyping(h: SourceHistory): SourceHistory {
  return h.typingAt === null ? h : { ...h, typingAt: null };
}

/** What undo and redo return: the text to show and, for a step that carries one, the pair to apply. */
export interface StepResult {
  history: SourceHistory;
  text: string;
  /** The language pair to apply (issue #211); present only when the step walked carries one. */
  pair?: LangPair;
}

// A side of the history: its texts and, index for index, their pairs.
type Side = [string[], (LangPair | null)[]];
interface Walk {
  from: Side;
  to: Side;
  chars: number;
  text: string;
  pair: LangPair | null;
}

// One walk from side `from` to side `to` (undo or redo): the last entry of `from` is the text to
// show, and `current` goes onto `to`. A step that carries a pair gives it back, and the pair on
// screen now (`currentPair`) goes onto `to` with `current`, so walking back re-applies it.
function walk(
  fromTexts: readonly string[],
  fromPairs: readonly (LangPair | null)[] | undefined,
  toTexts: readonly string[],
  toPairs: readonly (LangPair | null)[] | undefined,
  chars: number,
  current: string,
  currentPair: LangPair | undefined,
): Walk | null {
  const last = fromTexts.length - 1;
  if (last < 0) return null;
  const text = fromTexts[last];
  const pairs = pairsOf(fromPairs, fromTexts.length);
  const pair = pairs[last];
  return {
    from: [fromTexts.slice(0, last), pairs.slice(0, last)],
    to: [
      [...toTexts, current],
      [...pairsOf(toPairs, toTexts.length), pair && currentPair ? currentPair : null],
    ],
    chars: chars - text.length + current.length,
    text,
    pair,
  };
}

/**
 * Undoes the last step: returns the text to show (the last undo entry) and the history with that
 * entry taken off undo and `current` put on redo, the typing run ended. null when there is nothing
 * to undo. A step recorded with a pair (the swap) also returns that pair; `currentPair` is then
 * kept for redo, which re-applies it.
 *
 * @param current the text on screen now; redo brings it back
 * @param currentPair the language pair on screen now
 */
export function undo(h: SourceHistory, current: string, currentPair?: LangPair): StepResult | null {
  const w = walk(h.undo, h.undoPairs, h.redo, h.redoPairs, h.chars, current, currentPair);
  if (!w) return null;
  const history: SourceHistory = {
    undo: w.from[0],
    redo: w.to[0],
    undoPairs: w.from[1],
    redoPairs: w.to[1],
    chars: w.chars,
    typingAt: null,
  };
  return w.pair ? { history, text: w.text, pair: w.pair } : { history, text: w.text };
}

/**
 * Redoes the last undone step, the mirror of undo: returns the text to show (the last redo entry)
 * and the history with that entry taken off redo and `current` put back on undo, the typing run
 * ended. null when there is nothing to redo. A step that carries a pair returns the pair that was
 * on screen at its undo, and keeps `currentPair` for the next undo.
 *
 * @param current the text on screen now; undo brings it back
 * @param currentPair the language pair on screen now
 */
export function redo(h: SourceHistory, current: string, currentPair?: LangPair): StepResult | null {
  const w = walk(h.redo, h.redoPairs, h.undo, h.undoPairs, h.chars, current, currentPair);
  if (!w) return null;
  const history: SourceHistory = {
    undo: w.to[0],
    redo: w.from[0],
    undoPairs: w.to[1],
    redoPairs: w.from[1],
    chars: w.chars,
    typingAt: null,
  };
  return w.pair ? { history, text: w.text, pair: w.pair } : { history, text: w.text };
}

// Whether offset `at` of `text` falls between the two halves of a surrogate pair: a high surrogate
// before it and a low one at it. Never at either end of the text.
function splitsPair(text: string, at: number): boolean {
  if (at <= 0 || at >= text.length) return false;
  const before = text.charCodeAt(at - 1);
  const after = text.charCodeAt(at);
  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
}

/**
 * Where the caret goes when undo or redo replaces `shown` (the text on screen) with `restored`
 * (issue #144): the end of the changed range in the restored text, as a collapsed caret, in UTF-16
 * code units (the unit of a textarea's selectionStart). The changed range is what is left of
 * `restored` once the longest common prefix and the longest common suffix of the two texts are
 * taken off; the suffix is capped so that it never overlaps the prefix.
 *
 * - The undo of typed text puts the caret where the typing began (none of it is in `restored`).
 * - The undo of a deletion, or of text typed over a selection, puts it right after the restored
 *   text.
 * - The undo of Clear or of a swap, and the redo of typing, put it at the end of the new text.
 * - Identical texts give `restored.length`.
 *
 * Both ends are taken over whole characters: a prefix that would end inside a surrogate pair of
 * either text is stepped back before it caps the suffix, and a suffix that would start inside one
 * is shortened, so the caret never lands between a high and a low surrogate. Total: any two
 * strings, lone surrogates included, give an integer in [0, restored.length].
 *
 * Where the ends of a typed run repeat the text next to it ('a' → 'aa'), the prefix and suffix
 * cannot tell which copy was typed, and the caret lands one equivalent character away.
 */
export function caretAfterRestore(shown: string, restored: string): number {
  const shorter = Math.min(shown.length, restored.length);
  let prefix = 0;
  while (prefix < shorter && shown.charCodeAt(prefix) === restored.charCodeAt(prefix)) {
    prefix += 1;
  }
  if (splitsPair(shown, prefix) || splitsPair(restored, prefix)) prefix -= 1;
  let suffix = 0;
  while (
    suffix < shorter - prefix &&
    shown.charCodeAt(shown.length - 1 - suffix) ===
      restored.charCodeAt(restored.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  if (splitsPair(shown, shown.length - suffix) || splitsPair(restored, restored.length - suffix)) {
    suffix -= 1;
  }
  return restored.length - suffix;
}

/** Whether there is a step to undo (the Undo button is disabled otherwise). */
export function canUndo(h: SourceHistory): boolean {
  return h.undo.length > 0;
}

/** Whether there is a step to redo (the Redo button is disabled otherwise). */
export function canRedo(h: SourceHistory): boolean {
  return h.redo.length > 0;
}
