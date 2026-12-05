// Issue #211 (#132): Cmd+A in the source or the result field selects all of that field's text. The
// pure predicate the translate window's onWindowKeydown asks, in the settingsShortcut.ts pattern:
// Mac-only, metaKey and never ctrlKey, no Alt and no Shift (Shift+Cmd+A is another command), matched
// on the final key string. Which field it applies to and the IME-composition guard stay with the
// caller.

export function isSelectAllShortcut(e: KeyboardEvent): boolean {
  if (typeof e.key !== 'string' || e.key !== 'a') return false;
  return e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
}
