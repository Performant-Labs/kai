import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Wiring contract for the two result-pane fixes found while hand-testing #82 (the pure rules are in
// utils/resultPaneSettle.test.ts). No Svelte render harness exists yet (#78), so this reads the
// component source, like swapWindow.test.ts and sessionRetention.test.ts.
const src = readFileSync(resolve(__dirname, 'TranslateWindow.svelte'), 'utf8');

// Issue #211: Clear's abandon steps move into one helper shared with the Stop and history Use, so a
// rule about Clear reads clearInput's own body together with the bodies of the window functions it
// calls. Comments are blanked first, so a comment never satisfies a rule.
const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
function fnBody(name: string): string {
  const m = code.match(new RegExp(`\\n  (?:async )?function ${name}\\([^)]*\\)[^{]*\\{[\\s\\S]*?\\n  \\}`));
  expect(m, `${name}() not found`).not.toBeNull();
  return m![0];
}
function withCallees(name: string): string {
  const body = fnBody(name);
  const called = new Set(
    [...body.matchAll(/\b(\w+)\(/g)]
      .map((m) => m[1])
      .filter((n) => n !== name && new RegExp(`\\n  (?:async )?function ${n}\\(`).test(code)),
  );
  return [body, ...[...called].map(fnBody)].join('\n');
}

describe('a fast engine answering first does not make the active engine read as failed', () => {
  it('the result handler ends the wait only when the request has settled (every started engine reported)', () => {
    // Inside the result handler: the same line in doTranslate (the call returned) is a different rule.
    const m = src.match(/const offResult = onEvent\([\s\S]*?\n {4}\}\);/);
    expect(m, 'result handler not found').not.toBeNull();
    // Issue #211 loosens this on purpose: the settle check also reads the cancel record (a third argument).
    expect(m![0]).toMatch(/if \(requestSettled\(\w+, results(, \w+)?\)\) awaiting = false;/);
  });
  it('doTranslate opens the wait and Clear closes it; no timer closes it (#109)', () => {
    expect(src).toMatch(/loading = true;\s*awaiting = true;/);
    // #116 puts `requestedThisRun = false;` between the two; the wait is still closed by Clear.
    // Issue #211 rewrites this on purpose: the abandon steps may sit in the helper Clear calls.
    const clear = withCallees('clearInput');
    expect(clear).toMatch(/\brequested = false;/);
    expect(clear).toMatch(/\brequestedThisRun = false;/);
    expect(clear).toMatch(/\bawaiting = false;/);
    expect(src).not.toMatch(/setTimeout\([^)]*awaiting/);
  });
  it('the pane and the status dots read the wait, not the first-result loading flag', () => {
    expect(src).toMatch(/paneState\(\{[\s\S]*?loading: awaiting,/);
    // Issue #211: the dots also read the cancel record (a fifth argument).
    expect(src).toMatch(/statusDots\(allEngines, results, awaiting, requestedThisRun(, \w+)?\)/);
  });
});

describe('the engine dropdown does not show every engine as disabled', () => {
  it('options are disabled from the GetAllEngines list, not from the missing enabled field', () => {
    expect(src).toMatch(/disabled=\{isEngineOptionDisabled\(e\.value, allEngines\)\}/);
    expect(src).not.toMatch(/disabled=\{!e\.enabled\}/);
    expect(src).toContain('engineOptionLabel(');
  });
});

// Hand test of #82 (2026-09-26): picking another engine in the result-pane dropdown did not switch
// the pane. activeEngine was derived from activeEngineFor(LAST_ENGINE_KEY, ...), which reads
// localStorage directly, so the derivation had no reactive dependency on the pick; the dropdown
// showed the new engine until the next render (Translate) snapped it back to the old one.
describe('picking an engine in the result-pane dropdown switches the pane', () => {
  it('the active-engine derivation depends on the last-used store', () => {
    const m = src.match(/const activeEngine = \$derived[\s\S]*?;\n/);
    expect(m, 'activeEngine derivation not found').not.toBeNull();
    expect(m![0]).toContain('$lastUsedStore');
  });
});
