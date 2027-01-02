// THE KEYBOARD ON NAME ENTRY: A to Z and SPACE, typed on the three screens of
// kind 0 (0x47EBDC..0x47EBFA; `frontend/pad-menu-poll.md` § Against the
// keyboard's route, `frontend/name-entry-back.md` § A key of the keyboard, in
// the disasm repo). What the key does there is `type` in
// `lib/game/nameEntry.ts`.
//
// They are key-downs, so they pass the key-up latch like every other
// (0x47EB68..0x47EB7B, ./keyboard.ts): a key held down types once, and one
// pressed while another is still down types nothing.

import { onCountedKey } from './keyboard'

const VK_SPACE = 0x20
const VK_A = 0x41
const VK_Z = 0x5a

/**
 * The letter or the space a key-down types, or null for any other key. The exe
 * compares the VIRTUAL KEY (0x47EBE3..0x47EBF0), which is what `keyCode` is and
 * neither `code` nor `key` says: the letter the layout has on the key, a
 * capital whatever SHIFT does, and still a Latin one on a Cyrillic layout.
 */
export function nameKey(event: Pick<KeyboardEvent, 'keyCode' | 'altKey' | 'ctrlKey'>): string | null {
  // ALT makes the press a WM_SYSKEYDOWN, which the window does not read here.
  if (event.altKey && !event.ctrlKey) return null
  const key = event.keyCode
  return key === VK_SPACE || (key >= VK_A && key <= VK_Z) ? String.fromCharCode(key) : null
}

/** Types on the name entry while it is `up`. The exe's window returns right
 * after such a key (0x47EBFF), so nothing else hears it either. */
export function listenNameKeys(up: () => boolean, type: (character: string) => void): void {
  onCountedKey((_code, event) => {
    const character = up() ? nameKey(event) : null
    if (character !== null) type(character)
  })
  window.addEventListener(
    'keydown',
    (event) => {
      if (!up() || nameKey(event) === null) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true
  )
}
