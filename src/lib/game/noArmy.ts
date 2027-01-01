// THE SQUAD WITH NO ARMY MADE SINCE THE LAUNCH: what the squad screen shows when
// it is come to before any army is chosen or loaded. REALLY QUIT?'s NO is the one
// road there, off the main menu that LOAD GAME was left for by ESC (0x42DB56).
//
// `[exe]` `frontend/squad-without-army.md` in the disasm repo: the exe has no
// test for it. The screen reads the first team record as the launch left it,
// nought but for a few bytes the screen does not print (0x482260): no name, no
// points, no pig in any slot, and the campaign's position 0.

import type { SaveGame } from './save'

export const NO_ARMY: Pick<SaveGame, 'name' | 'squad' | 'tokens' | 'position'> = {
  name: '',
  squad: [],
  tokens: 0,
  position: 0
}
