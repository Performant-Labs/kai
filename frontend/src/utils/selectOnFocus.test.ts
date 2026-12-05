import { describe, expect, it } from 'vitest';

// Issue #211 (#170 section 1): clicking into a text area selects all of its text on focus, like a
// browser address bar. The window selects all in onfocus; the browser then finishes the focusing
// click (and may place the caret), so on that click's mouseup the window decides whether to keep the
// select-all. This is that decision, pure. It keeps it only for the click that focused the field,
// only when the user did not drag a selection of their own during it (a collapsed caret, or the
// select-all still standing, is not a drag), and never while an IME composition is active. A later
// click in a field that already has the focus behaves normally. The module is new, so it is loaded
// through `load`: a missing module or export fails as a named assertion.
type Args = {
  focusClick: boolean;
  selectionStart: number;
  selectionEnd: number;
  length: number;
  composing: boolean;
};
const PATH = './selectOnFocus.ts';
async function load(): Promise<(a: Args) => boolean> {
  const m = (await import(/* @vite-ignore */ PATH).catch(() => ({}))) as Record<string, unknown>;
  expect(
    typeof m.keepSelectAllOnMouseUp,
    'utils/selectOnFocus.ts must export keepSelectAllOnMouseUp()',
  ).toBe('function');
  return m.keepSelectAllOnMouseUp as (a: Args) => boolean;
}
const focusing = { focusClick: true, length: 20, composing: false };

describe('keepSelectAllOnMouseUp (#170 section 1)', () => {
  it('keeps the select-all at the end of the click that focused the field', async () => {
    const keep = await load();
    expect(keep({ ...focusing, selectionStart: 7, selectionEnd: 7 })).toBe(true); // the click placed a caret
    expect(keep({ ...focusing, selectionStart: 0, selectionEnd: 20 })).toBe(true); // the select-all still stands
  });

  it('leaves a drag-select made during the focusing click as the user made it', async () => {
    const keep = await load();
    expect(keep({ ...focusing, selectionStart: 2, selectionEnd: 9 })).toBe(false);
  });

  it('a click in a field that already has the focus behaves normally', async () => {
    const keep = await load();
    expect(keep({ ...focusing, focusClick: false, selectionStart: 7, selectionEnd: 7 })).toBe(
      false,
    );
  });

  it('never while an IME composition is active', async () => {
    const keep = await load();
    expect(keep({ ...focusing, composing: true, selectionStart: 7, selectionEnd: 7 })).toBe(false);
  });
});
