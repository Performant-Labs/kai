import { describe, expect, it } from 'vitest';

// Issue #211 (#132): Cmd+A in the source or the result field selects all of that field's text. The
// key test is a pure matcher in its own module (the settingsShortcut.ts pattern), asked by the
// translate window's onWindowKeydown chain; which field it applies to and the IME guard stay with
// the caller. Mac-only, like every shortcut in this window: metaKey, never ctrlKey, no Alt, no
// Shift (Shift+Cmd+A is another command). The module is new, so it is loaded through `load`: a
// missing module or export fails as a named assertion.
const PATH = './selectAllShortcut.ts';
async function load(): Promise<(e: KeyboardEvent) => boolean> {
  const m = (await import(/* @vite-ignore */ PATH).catch(() => ({}))) as Record<string, unknown>;
  expect(
    typeof m.isSelectAllShortcut,
    'utils/selectAllShortcut.ts must export isSelectAllShortcut(e)',
  ).toBe('function');
  return m.isSelectAllShortcut as (e: KeyboardEvent) => boolean;
}
const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

describe('isSelectAllShortcut (#132)', () => {
  it('matches Cmd+A', async () => {
    const isSelectAll = await load();
    expect(isSelectAll(key({ key: 'a', metaKey: true }))).toBe(true);
  });

  it('is Mac-only and exact: never Ctrl+A, and never with Alt, Shift or Ctrl added', async () => {
    const isSelectAll = await load();
    expect(isSelectAll(key({ key: 'a', ctrlKey: true }))).toBe(false);
    expect(isSelectAll(key({ key: 'a', metaKey: true, altKey: true }))).toBe(false);
    expect(isSelectAll(key({ key: 'A', metaKey: true, shiftKey: true }))).toBe(false);
    expect(isSelectAll(key({ key: 'a', metaKey: true, ctrlKey: true }))).toBe(false);
  });

  it('never matches a plain A or another Cmd shortcut', async () => {
    const isSelectAll = await load();
    expect(isSelectAll(key({ key: 'a' }))).toBe(false);
    for (const k of ['z', 'c', 'v', ',', 'Enter']) {
      expect(isSelectAll(key({ key: k, metaKey: true })), k).toBe(false);
    }
  });
});
