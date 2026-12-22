// What is typed into the network battle's chat line, off the window's keys
// (`frontend/network-chat.md` § The battle: typing, in the disasm repo).
//
// The exe reads one key twice: the window hands the character on, and the
// controller reads the same key as whatever it is bound to. So the key goes on
// to the controller from here too, and what keeps it off the pig is that the
// line is open only while another machine's turn is on, when none of this
// machine's keys drive (input/battleInput.ts).

import { typedChar } from './typing'
import type { BattleLink } from './battleLink'

/** Hears the window's keys ahead of the controller, which takes a bound one
 * for itself. `link` answers the battle on screen's link, or null. */
export function listenBattleLine(link: () => Pick<BattleLink, 'chatShown' | 'chatType'> | null): void {
  window.addEventListener(
    'keydown',
    (event) => {
      const line = link()
      if (line === null || line.chatShown() === null) return
      const char = typedChar(event)
      if (char === null) return
      event.preventDefault()
      line.chatType(char)
    },
    { capture: true }
  )
}
