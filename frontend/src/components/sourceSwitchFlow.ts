// The flow of the automatic source switch (issue #200), out of TranslateWindow.svelte so vitest can
// run it: every dependency comes in as an argument, and the only things a test fakes are the
// Wails binding boundary (the planner call) and the translate callback.
//
// Every way text arrives goes through the one autoSwitch: the window's fill, Translate on typed
// text, a paste, a result that still carries the engine's detection, and the double Cmd+C trigger
// (#199) later. The DECISION is the backend's (PlanSourceSwitch); this applies its answer to the two
// selects when they can hold it. It has no access to the variant store or to persistence, by
// construction: the only writes are `setPair`, `onCue` and `translate`, all supplied by the caller,
// and the caller supplies none that persist or teach.

import {
  acceptCorrection,
  type AppliedCorrection,
  type CorrectionAnswer,
} from '../utils/sourceCorrection.ts';
import {
  acceptSwitch,
  isDeclined,
  makeCue,
  rejectReason,
  undoPair,
  type SourceSwitchPlan,
  type SwitchCue,
} from '../utils/sourceSwitch.ts';
import type { LangPair } from '../utils/swapLangs.ts';

export interface SourceSwitchRequest {
  text: string;
  from: string;
  to: string;
  detected: string;
}

export interface CorrectionRequest {
  text: string;
  from: string;
  detected: string;
}

export interface SourceSwitchDeps {
  /** The planner (translate.Service.PlanSourceSwitch through the binding). */
  plan: (req: SourceSwitchRequest) => Promise<SourceSwitchPlan>;
  /** The source text on screen now. */
  getText: () => string;
  /** The pair the selects show now. */
  getPair: () => LangPair;
  /** Assigns the two selects. Must not persist or teach. */
  setPair: (pair: LangPair) => void;
  /** The language code for auto. */
  autoCode: string;
  /** The source select's option codes. */
  sourceOptions: () => readonly string[];
  /** Whether the target select can hold a code. */
  canBeTarget: (code: string) => boolean;
  /** Runs the translation for the current text and pair. */
  translate: () => unknown;
  /** Told when the cue changes (null: none). */
  onCue: (cue: SwitchCue | null) => void;
  onError?: (e: unknown) => void;
  /**
   * Told why an arrival ended without a switch (issue #16), so a miss is never silent: the
   * backend's own reason when the planner said no, else the frontend's (declined, text_changed,
   * pair_changed, plan_failed, source_auto, correction_cancelled, or why the selects refused the
   * plan). Logging only.
   */
  onSkip?: (reason: string) => void;
  /**
   * The correction step (issue #208), optional: with `correct` and `isCorrectionEnabled` given, every
   * arrival is corrected FIRST (translate.Service.CorrectSource through the binding), and the
   * switch planner and the translation go on with the corrected text. The backend decides
   * everything (setting, language, length, guards, diff); this only calls it, applies its answer
   * through `onCorrection`, and never persists or teaches anything.
   */
  correct?: (req: CorrectionRequest) => Promise<CorrectionAnswer>;
  /** Whether the checkbox is on (and the provider available); off never asks the backend. */
  isCorrectionEnabled?: () => boolean;
  /** Told the correction that applies to the arrival (null: none). */
  onCorrection?: (c: AppliedCorrection | null) => void;
  /** Told when the model starts and stops working, so the window can show it. */
  onCorrecting?: (busy: boolean) => void;
}

/**
 * The correction answer that stops the arrival (issue #245, model.CorrectionCancelled): the user
 * stopped the correction, or a newer one replaced it. The window also turns an answer that lands
 * after its own Stop into this one.
 */
export const CORRECTION_CANCELLED = 'cancelled';

/** An arrival the user stopped at its correction: nothing is planned, applied or translated. */
const STOPPED = Symbol('stopped');

export function createSourceSwitcher(deps: SourceSwitchDeps) {
  let cue: SwitchCue | null = null;
  let declined = '';
  // The text whose correction the user turned down ("translate the original"): not corrected again
  // until a new arrival. And the last answer, so a paste followed by Translate, or the engine
  // detection retry, does not run the model twice for the same text.
  let correctionDeclined = '';
  let memo: { key: string; answer: CorrectionAnswer } | null = null;

  const memoKey = (from: string, text: string) => `${from}\u0000${text}`;

  function setCorrection(c: AppliedCorrection | null) {
    deps.onCorrection?.(c);
  }

  /**
   * The text the rest of the arrival works on: the corrected text when the backend corrected it,
   * else the text as it came. Records the correction with the window either way, so a stale one
   * never survives into an arrival that has none. STOPPED when the correction was stopped (issue
   * #245): the arrival ends there, with nothing applied or remembered.
   */
  async function workingText(text: string, detected: string): Promise<string | typeof STOPPED> {
    const from = deps.getPair().from;
    // (An Auto source never gets here: autoSwitch returns first, and clears the correction.)
    const off = !deps.isCorrectionEnabled?.() || correctionDeclined.trim() === text.trim();
    if (off || !deps.correct) {
      setCorrection(null);
      return text;
    }
    const key = memoKey(from, text);
    let answer: CorrectionAnswer | null = memo?.key === key ? memo.answer : null;
    if (!answer) {
      deps.onCorrecting?.(true);
      try {
        answer = await deps.correct({ text, from, detected });
      } catch (e) {
        deps.onError?.(e);
        answer = null;
      } finally {
        deps.onCorrecting?.(false);
      }
      // Only an answer that is a fact about the text is remembered: an "off" or "unavailable" one
      // must be asked again once the setting or the model changes.
      if (answer && (answer.status === 'corrected' || answer.status === 'unchanged')) {
        memo = { key, answer };
      }
    }
    // A stopped correction stops the whole arrival: no plan, no translation, nothing applied. It
    // was never memoized above, so the next arrival of the same text asks the model again.
    if (answer?.status === CORRECTION_CANCELLED) {
      setCorrection(null);
      return STOPPED;
    }
    // The user moved on while the model worked: this answer is not for the text on screen.
    if (deps.getText() !== text) return text;
    const applied = acceptCorrection(answer, text);
    setCorrection(applied);
    return applied ? applied.text : text;
  }

  function setCue(next: SwitchCue | null) {
    cue = next;
    deps.onCue(next);
  }

  /** Switches the pair for `text` when the backend says so; returns whether it did. */
  async function autoSwitch(text: string, detected = ''): Promise<boolean> {
    return (await arrive(text, detected)) === true;
  }

  /**
   * One arrival: the correction, then the switch. true when it switched, false when it did not,
   * STOPPED when the user stopped its correction (then nothing translates either).
   */
  async function arrive(text: string, detected: string): Promise<boolean | typeof STOPPED> {
    if (deps.getPair().from === deps.autoCode) {
      setCorrection(null);
      deps.onSkip?.('source_auto');
      return false;
    }
    // Correct first (issue #208); the switch is planned on the text that will be translated.
    const working = await workingText(text, detected);
    if (working === STOPPED) {
      deps.onSkip?.('correction_cancelled');
      return STOPPED;
    }
    if (isDeclined(declined, text)) {
      deps.onSkip?.('declined');
      return false;
    }
    const prev = { ...deps.getPair() };
    let plan: SourceSwitchPlan;
    try {
      plan = await deps.plan({ text: working, from: prev.from, to: prev.to, detected });
    } catch (e) {
      deps.onError?.(e);
      deps.onSkip?.('plan_failed');
      return false;
    }
    // The user moved on while the answer was on its way.
    const now = deps.getPair();
    if (deps.getText() !== text) {
      deps.onSkip?.('text_changed');
      return false;
    }
    if (now.from !== prev.from || now.to !== prev.to) {
      deps.onSkip?.('pair_changed');
      return false;
    }
    const ctx = {
      current: prev,
      autoCode: deps.autoCode,
      sourceOptions: deps.sourceOptions(),
      isSelectableTarget: deps.canBeTarget,
    };
    const pair = acceptSwitch(plan, ctx);
    if (!pair) {
      deps.onSkip?.(rejectReason(plan, ctx) ?? 'no_switch');
      return false;
    }
    // The switch changed the source the answer was asked under: it is still the answer for this text.
    if (memo?.key === memoKey(prev.from, text)) memo.key = memoKey(pair.from, text);
    setCue(makeCue(text, prev, pair));
    deps.setPair(pair);
    return true;
  }

  return {
    autoSwitch,
    /** Translate the source text, switching the pair first when the text is in another language. */
    async translateWithSwitch() {
      if ((await arrive(deps.getText(), '')) === STOPPED) return;
      await deps.translate();
    },
    /** For an arrival that does not translate by itself: translate only when it switched. */
    async translateIfSwitched(text: string, detected = '') {
      if ((await arrive(text, detected)) === true) await deps.translate();
    },
    /** A new text arrived: an undo of an earlier text's switch does not carry over. */
    newArrival() {
      declined = '';
      correctionDeclined = '';
    },
    /**
     * "Translate the original instead" (issue #208): drops the correction of the text on screen and
     * does not correct it again until a new arrival. The caller translates.
     */
    useOriginal() {
      correctionDeclined = deps.getText();
      setCorrection(null);
    },
    /** The checkbox was switched: what was remembered about earlier answers is forgotten. */
    resetCorrection() {
      memo = null;
      correctionDeclined = '';
    },
    /**
     * Undoes the switch while the cue is active (issue #39: the swap button no longer calls this;
     * it always swaps for real): restores the pair before the switch, keeps the text,
     * marks it so it is not switched again, and translates. False when there is nothing to undo.
     */
    undo(): boolean {
      const text = deps.getText();
      const pair = undoPair(cue, text, deps.getPair());
      if (!pair) return false;
      declined = text;
      deps.setPair(pair);
      setCue(null);
      deps.translate();
      return true;
    },
  };
}
