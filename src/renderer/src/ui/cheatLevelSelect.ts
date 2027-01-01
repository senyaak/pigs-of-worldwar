// CHEAT LEVEL SELECT — record 44, on SELECT TEAM's kind-2 layout.
//
// What a team named NAUGHTY PIGS gets from START MISSION in place of the next
// mission (`frontend/cheat-mission-select.md`): the campaign's 26 maps by
// their raw names, the lit one pinned to the fourth box with the list
// scrolling past it, every row plain. SELECT plays the lit mission and moves
// the campaign there. The rules are `lib/game/cheatLevelSelect.ts`; the
// console, the carriage, the reel, the lamp, the motion and the mouse are the
// kind's, `ui/kindTwo.ts`, in its scrolling mode.
//
// What is not built, and the issue that owns it:
//
// - **Whether the squad screen's PIG stands on the turntable here.** Record
//   12's update switches the pig display on (0x424E2B) and kind 5's leave arm
//   (0x425E50) does not call the reset 0x426740, so the display may still be
//   on when record 44 arrives; nothing read says either way, so no pig is
//   drawn: senyaak/pigs-disasm#726.

import { byId } from './dom'
import { initKindTwo } from './kindTwo'
import type { KindTwoScreen } from './kindTwo'
import {
  CHEAT_BOXES,
  CHEAT_ITEMS,
  CHEAT_PIN,
  CHEAT_TITLE,
  cheatOpen,
  cheatRows,
  cheatStep
} from '../../../lib/game/cheatLevelSelect'
import type { SaveGame } from '../../../lib/game/save'

export type CheatLevelSelect = KindTwoScreen

export function initCheatLevelSelect(handlers: {
  /** The campaign position the list opens on. */
  position: () => SaveGame['position']
  /** SELECT on an item — the caller moves the campaign and launches. */
  onPick: (position: SaveGame['position']) => void
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC — the caller opens REALLY QUIT? (0x47ECE1 → 0x47ED73). */
  onEscape: () => void
}): CheatLevelSelect {
  return initKindTwo({
    canvas: byId<HTMLCanvasElement>('cheat-screen'),
    title: CHEAT_TITLE,
    count: CHEAT_BOXES,
    scroll: {
      items: CHEAT_ITEMS,
      pin: CHEAT_PIN,
      open: () => cheatOpen(handlers.position()),
      step: cheatStep
    },
    rows: (cursor) => cheatRows(cursor),
    // See the header: the pig is an open question, and none is drawn.
    opens: 0,
    pig: false,
    underlay: () => {},
    onEnter: () => {},
    onTick: () => {},
    onStep: () => {},
    // Every item launches: kind 2's select arm sends record 44 to record 22
    // whatever the row (0x42BC0C..0x42BC15).
    choose: (cursor) => () => handlers.onPick(cursor),
    sideways: () => {},
    onBack: handlers.onBack,
    onEscape: handlers.onEscape
  })
}
