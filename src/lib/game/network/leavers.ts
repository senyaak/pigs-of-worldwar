// WHO HAS LEFT A NETWORK BATTLE, and when it is dealt with: the list 0x51D7B0
// (`frontend/network-battle-sync.md` § A player who leaves, in the disasm
// repo).
//
// Pure.

import type { PlayerId } from './wire'

/**
 * A player listed as leaving, 0x461850 (read whole to 0x4618A1): the sender of
 * a type 7 and the player of a DPSYS_DESTROYPLAYERORGROUP. Not once the game
 * is over (modes 2 and 18, 0x461857..0x46186F), and not twice
 * (0x461881..0x461890).
 */
export function listLeaver(list: PlayerId[], id: PlayerId, over: boolean): void {
  if (over || list.includes(id)) return
  list.push(id)
}

/** The list handled, 0x4618B0 (read whole to 0x461911): every listed id
 * answered and the list emptied, unless the game is over, when nothing is
 * answered and the list is kept (0x4618B3..0x4618D1). */
export function takeLeavers(list: PlayerId[], over: boolean): PlayerId[] {
  if (over) return []
  return list.splice(0, list.length)
}
