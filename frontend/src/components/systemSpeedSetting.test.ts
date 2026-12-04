import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #10: the copy tables this PR adds. The BEHAVIOUR (the notice rendering, the suggestion
// toast, the settings toggle, the progress line's time-left) is pinned by the mounted jsdom
// tests — systemSpeedMounted.test.ts and settings/enginesTabFastSystem.test.ts — which fail if
// the behaviour is removed; this file keeps only the data checks those tests cannot make (copy
// exists, differs between locales, carries its parameters), in the spirit of
// copyKeyFailedToast.test.ts's copy block.

describe('issue #10 copy exists and differs between locales', () => {
  it('timeLeft', () => {
    expect(en.translate.timeLeft).toBeTruthy();
    expect(zh.translate.timeLeft).toBeTruthy();
    expect(en.translate.timeLeft).not.toBe(zh.translate.timeLeft);
    expect(en.translate.timeLeft).toContain('{time}');
    expect(zh.translate.timeLeft).toContain('{time}');
  });
  it('fastSuggestion', () => {
    expect(en.translate.fastSuggestion).toBeTruthy();
    expect(zh.translate.fastSuggestion).toBeTruthy();
    expect(en.translate.fastSuggestion).not.toBe(zh.translate.fastSuggestion);
    expect(en.translate.fastSuggestion).toContain('{time}');
    expect(zh.translate.fastSuggestion).toContain('{time}');
  });
  it('settings labels and hints', () => {
    expect(en.settings.fastSystemTranslate).toBeTruthy();
    expect(zh.settings.fastSystemTranslate).toBeTruthy();
    expect(en.settings.fastSystemTranslateHint).toBeTruthy();
    expect(zh.settings.fastSystemTranslateHint).toBeTruthy();
  });

  // Kai's minimum is macOS 27, which always has the fast mode: the hint names no OS version.
  it('the hint names no macOS version requirement, in both locales', () => {
    expect(en.settings.fastSystemTranslateHint).not.toContain('26.4');
    expect(zh.settings.fastSystemTranslateHint).not.toContain('26.4');
  });
});
