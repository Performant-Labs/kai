import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #200: text that arrives in another language than the pinned source switches the source
// dropdown, replaces the target with the old source and translates, for EVERY way text arrives. The
// decision is the backend's (PlanSourceSwitch, internal/translate/source_switch_test.go); the flow
// is executed in sourceSwitchFlow.test.ts. Issue #139: the REAL window is mounted with only the
// Wails boundary faked (testing/wailsHarness.ts). Already pinned on the mounted window in
// mountedSourceSwitch.test.ts: the fill asks the planner once and the switch neither teaches nor
// saves; the Translate button, Cmd+Enter and a paste translate with the switch, typing does not;
// swap after a switch is a real swap (#39). The settings switch is in
// settings/generalTabAutoSwitchSource.test.ts.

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
import { langName } from '../i18n';
import {
  click,
  fill,
  flush,
  land,
  lastRequest,
  mountComponent,
  typeInto,
  useWailsHarness,
  wails,
} from './testing/wailsHarness';

useWailsHarness();

let target: HTMLElement;
const source = () => target.querySelector('textarea') as HTMLTextAreaElement;
const fromSel = () =>
  target.querySelector(`select[aria-label="${en.translate.from}"]`) as HTMLSelectElement;
const cue = () =>
  target.querySelector('[data-testid="source-switched-note"]') as HTMLElement | null;

beforeEach(() => autoTranslateOn.set(false));

async function start() {
  target = await mountComponent(TranslateWindow);
}

describe('the window is wired to the one flow', () => {
  // Source: dependency-direction guard; a render cannot see what a module imports or names.
  it('the flow module cannot reach the learn or persist code', () => {
    const flow = readFileSync(resolve(__dirname, 'sourceSwitchFlow.ts'), 'utf8');
    for (const s of [
      'learnLangVariant',
      'LearnLangVariant',
      'learnFromSelection',
      'persistLangs',
      'SaveConfig',
      'localStorage',
      'default_from',
      'default_to',
    ]) {
      expect(flow, s).not.toContain(s);
    }
  });

  it('a drop asks the planner like a paste; a cut never does', async () => {
    await start();
    typeInto(source(), 'Hola amigo', 'deleteByCut');
    await flush();
    expect(wails.plan).not.toHaveBeenCalled();
    typeInto(source(), 'Hola amigo mío', 'insertFromDrop');
    await flush();
    expect(wails.plan).toHaveBeenCalledTimes(1);
    expect(wails.plan.mock.calls[0][0]).toMatchObject({ text: 'Hola amigo mío', from: 'es' });
  });

  it('a fill is a new arrival: a correction declined for the last text is offered again', async () => {
    const corrected = {
      corrected: true,
      status: 'corrected',
      reason: '',
      text: 'Hola, amigo',
      original: 'Hola amigo',
      language: 'es',
      changes: [{ before: 'Hola', after: 'Hola,' }],
    };
    wails.config = { ...wails.config, correct_source_text: true };
    await start();
    wails.correct.mockResolvedValue(corrected);
    await fill('Hola amigo');
    await land('apple', 'Hello, friend');
    // "Translate the original instead" declines the correction of this text.
    await click(target.querySelector('[data-testid="translate-original"]'));
    expect(lastRequest().text).toBe('Hola amigo');
    // The same text arrives again: it is a new arrival, so its correction applies again.
    await fill('Hola amigo');
    expect(lastRequest().text).toBe('Hola, amigo');
  });

  it('a result that still carries the engine detection (#162) asks the planner again, once per request', async () => {
    await start();
    await fill('Bonjour mon ami');
    expect(wails.plan).toHaveBeenCalledTimes(1);
    await land('google', 'Hello my friend', { detected_from: 'fr' });
    expect(wails.plan).toHaveBeenCalledTimes(2);
    expect(wails.plan.mock.calls[1][0]).toMatchObject({
      text: 'Bonjour mon ami',
      from: 'es',
      detected: 'fr',
    });
    await land('apple', 'Hello my friend', { detected_from: 'fr' });
    expect(wails.plan).toHaveBeenCalledTimes(2);
  });

  it('that retry translates again when it switched, with trigger detected_source', async () => {
    wails.languages = ['auto', 'en', 'es', 'fr'];
    await start();
    wails.plan.mockResolvedValueOnce({ switched: false, from: '', to: '' });
    await fill('Bonjour mon ami');
    wails.plan.mockResolvedValueOnce({ switched: true, from: 'fr', to: 'es' });
    await land('apple', 'Hello my friend', { detected_from: 'fr' });
    expect(fromSel().value).toBe('fr');
    expect(lastRequest()).toMatchObject({ from: 'fr', to: 'es', trigger: 'detected_source' });
  });
});

describe('the cue', () => {
  async function switched() {
    await start();
    wails.plan.mockResolvedValueOnce({ switched: true, from: 'en', to: 'es' });
    await fill('Good morning');
    await land('apple', 'Buenos días', { from: 'en', to: 'es', detected_from: 'en' });
  }

  it('renders as a muted note in the result pane, naming both languages', async () => {
    await switched();
    expect(cue()).not.toBeNull();
    expect(cue()!.classList.contains('u-muted')).toBe(true);
    expect(cue()!.textContent?.trim()).toBe(
      en.translate.sourceSwitched.replace('{from}', langName('en')).replace('{to}', langName('es')),
    );
  });

  it('sits with the other notes, before the detected-source note and the result text', async () => {
    await switched();
    const detected = target.querySelector('[data-testid="detected-from-note"]')!;
    const result = target.querySelectorAll('textarea')[1];
    expect(cue()!.parentElement).toBe(result.parentElement);
    const order = [...result.parentElement!.children];
    expect(order.indexOf(cue()!)).toBeLessThan(order.indexOf(detected));
    expect(order.indexOf(detected)).toBeLessThan(order.indexOf(result));
  });
});

describe('the strings', () => {
  it('has its strings in both locales', () => {
    for (const [name, cat] of [
      ['en', en],
      ['zh', zh],
    ] as const) {
      expect(cat.settings.autoSwitchSource, name).toBeTruthy();
      expect(cat.settings.autoSwitchSourceHint, name).toBeTruthy();
      expect(cat.translate.sourceSwitched, name).toBeTruthy();
      expect(cat.translate.sourceSwitched, name).toContain('{from}');
      expect(cat.translate.sourceSwitched, name).toContain('{to}');
      // The note no longer promises that the swap button undoes the switch (issue #39).
      expect(cat.translate.sourceSwitched, name).not.toMatch(/undo|撤销/i);
    }
  });

  it('the English tooltip stays short, like the other tooltips', () => {
    const words = en.settings.autoSwitchSourceHint.trim().split(/\s+/).length;
    expect(words).toBeGreaterThan(2);
    expect(words).toBeLessThanOrEqual(25);
  });
});
