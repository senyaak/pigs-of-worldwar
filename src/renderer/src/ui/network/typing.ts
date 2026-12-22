// A key as the character the window's WM_CHAR would hand on: the address
// entry, the lobby's line and the battle's read characters, not keys
// (`frontend/network-connect.md` § The address entry,
// `frontend/network-lobby.md` § The keys on record 49, `frontend/network-chat.md`
// § The battle: typing, in the disasm repo).
// Text is what is typed, so this reads `event.key`, the character the layout
// gives, where a hotkey would read the physical key.

/** The character a key-down types, or null for a key that types none:
 * ENTER, BACKSPACE, ESC and TAB as the characters WM_CHAR carries them. */
export function typedChar(event: KeyboardEvent): string | null {
  // ALTGR is CTRL and ALT down together, and what it gives is typed.
  const altGr = event.getModifierState('AltGraph')
  if (!altGr && (event.ctrlKey || event.altKey || event.metaKey)) return null
  switch (event.key) {
    case 'Enter':
      return '\r'
    case 'Backspace':
      return '\b'
    case 'Escape':
      return '\u001b'
    case 'Tab':
      return '\t'
    default:
      return event.key.length === 1 ? event.key : null
  }
}
