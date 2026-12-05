// Issue #211 (#129): Esc is the keyboard way to stop the running translation, the same handler as
// the window's Stop (Cancel) control. The pure predicate the translate window's onWindowKeydown
// asks, in the settingsShortcut.ts pattern: a plain Escape, with no modifier, so Cmd/Ctrl/Alt/Shift+
// Esc keep whatever meaning they have. The IME-composition guard (e.isComposing: while a composition
// is open, Esc belongs to the IME) and whether a request is running stay with the caller.

export function isStopShortcut(e: KeyboardEvent): boolean {
  if (typeof e.key !== 'string' || e.key !== 'Escape') return false;
  return !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
}
