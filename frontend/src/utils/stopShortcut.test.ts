import { describe, expect, it } from 'vitest';

// Issue #211 (#129): Esc is the keyboard way to stop the running translation. Like Cmd+, (the
// settingsShortcut.ts pattern), the key test is a pure matcher in its own module, asked by the
// translate window's onWindowKeydown chain; the IME-composition guard stays with the caller (while a
// composition is open, Esc belongs to the IME), and whether a request is running is the window's
// question, not the matcher's. The module is new, so it is loaded through `load`: a missing module
// or export fails as a named assertion.
const PATH = './stopShortcut.ts';
async function load(): Promise<(e: KeyboardEvent) => boolean> {
  const m = (await import(/* @vite-ignore */ PATH).catch(() => ({}))) as Record<string, unknown>;
  expect(typeof m.isStopShortcut, 'utils/stopShortcut.ts must export isStopShortcut(e)').toBe(
    'function',
  );
  return m.isStopShortcut as (e: KeyboardEvent) => boolean;
}
const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

describe('isStopShortcut (#129)', () => {
  it('matches a plain Escape', async () => {
    const isStop = await load();
    expect(isStop(key({ key: 'Escape' }))).toBe(true);
  });

  it('never matches Escape with a modifier, so Cmd/Ctrl/Alt/Shift+Esc keep their own meaning', async () => {
    const isStop = await load();
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'] as const) {
      expect(isStop(key({ key: 'Escape', [mod]: true })), mod).toBe(false);
    }
  });

  it('never matches another key', async () => {
    const isStop = await load();
    for (const k of ['Enter', 'q', 'Backspace', 'Esc ', ' ']) {
      expect(isStop(key({ key: k })), k).toBe(false);
    }
  });
});
