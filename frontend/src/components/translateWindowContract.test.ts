import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en-US.ts';
import { zh } from '../i18n/zh-CN.ts';

// Issue #211 (Run A): the parts of the brief that only the source can show. The behaviour is pinned
// by the mounted tests (mountedStop.test.ts, mountedTextAreas.test.ts,
// mountedBackTranslationCopy.test.ts); this pins where it lives and the copy it needs:
// - the window cites the ADR it follows as "ADR-0001 (#163)";
// - Cmd+A and Esc are asked in the window's onWindowKeydown chain through their pure matchers;
// - the new strings exist in both catalogs, with their placeholders.
// Comments are blanked before a rule reads the script, so a comment cannot satisfy it.
const src = readFileSync(resolve(__dirname, 'TranslateWindow.svelte'), 'utf8');
const script = src.slice(0, src.indexOf('</script>'));
const code = script.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

function fnBody(name: string): string {
  const m = code.match(new RegExp(`\\n  (?:async )?function ${name}\\([^)]*\\)[^{]*\\{[\\s\\S]*?\\n  \\}`));
  expect(m, `${name}() not found`).not.toBeNull();
  return m![0];
}

describe('ADR-0001 (#163) is cited where the window follows it', () => {
  it('the translate window cites "ADR-0001 (#163)"', () => {
    expect(src).toContain('ADR-0001 (#163)');
  });
});

describe('Cmd+A and Esc go in the window key chain, through their pure matchers (#132, #129)', () => {
  it('onWindowKeydown asks isStopShortcut and isSelectAllShortcut, imported from utils', () => {
    expect(code).toMatch(/import\s*\{[^}]*\bisStopShortcut\b[^}]*\}\s*from\s*'\.\.\/utils\/stopShortcut\.ts'/);
    expect(code).toMatch(
      /import\s*\{[^}]*\bisSelectAllShortcut\b[^}]*\}\s*from\s*'\.\.\/utils\/selectAllShortcut\.ts'/,
    );
    const chain = fnBody('onWindowKeydown');
    expect(chain).toContain('isStopShortcut(');
    expect(chain).toContain('isSelectAllShortcut(');
  });
});

describe('the new copy exists in en-US and zh-CN (#168, #170 section 2, #133)', () => {
  const get = (o: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);

  it('translate.counts: the count line, with both numbers as placeholders', () => {
    for (const cat of [en, zh]) {
      const v = get(cat, 'translate.counts');
      expect(typeof v, 'translate.counts').toBe('string');
      expect(v as string).toContain('{characters}');
      expect(v as string).toContain('{words}');
    }
    expect(get(en, 'translate.counts')).toBe('{characters} characters · {words} words');
  });

  it('translate.useBack: the use-as-source tooltip, non-empty and its own wording', () => {
    for (const cat of [en, zh]) {
      const v = get(cat, 'translate.useBack');
      expect(typeof v, 'translate.useBack').toBe('string');
      expect((v as string).length).toBeGreaterThan(0);
      expect(v).not.toBe(get(cat, 'translate.copyBack'));
    }
  });
});
