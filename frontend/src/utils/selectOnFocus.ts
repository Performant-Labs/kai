// Issue #211 (#170 section 1): clicking into a text area selects all of its text, like a browser
// address bar. The window selects all in onfocus; the browser then finishes the focusing click and
// may place a caret, so on that click's mouseup the window asks this rule whether to select all
// again. Pure: the caller reads the textarea and owns the select() call.

/** What the window knows at the mouseup of a click in a text area. */
export interface MouseUpState {
  /** Whether this click is the one that gave the field the focus. */
  focusClick: boolean;
  selectionStart: number;
  selectionEnd: number;
  /** The field's text length (UTF-16 code units, the unit of the selection offsets). */
  length: number;
  /** Whether an IME composition is active. */
  composing: boolean;
}

/**
 * Whether to keep the select-all at the end of a click: only for the click that focused the field,
 * never while composing, and only when the user did not drag a selection of their own during it
 * (a collapsed caret, or the select-all still standing, is not a drag). A later click in a field
 * that already has the focus behaves normally.
 */
export function keepSelectAllOnMouseUp(s: MouseUpState): boolean {
  if (!s.focusClick || s.composing) return false;
  if (s.selectionStart === s.selectionEnd) return true;
  return s.selectionStart === 0 && s.selectionEnd === s.length;
}
