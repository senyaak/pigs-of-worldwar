// MULTI-PLAYER — record 16, on SELECT TEAM's kind-2 layout.
//
// Record 16 wears kind 2 (`frontend/fifty-two-menus.md`), so the console, the
// carriage, the reel, the lamp, the motion and the mouse are the kind's own,
// `ui/kindTwo.ts`, the same as SELECT TEAM's. Its six items are title 59
// MULTI-PLAYER over TEAM A..D, DONE and NETWORK, and what each row prints is
// `lib/game/multiPlayerRows.ts`: a TEAM row its slot's word with a running
// number (PLAYER 1, PLAYER 2, CPU 1, OFF), never the words TEAM A.
//
// It opens with DONE lit (0x42CFA4). SELECT and RIGHT step a TEAM row's slot
// on, LEFT back; DONE closes the slots up and goes on, or refuses with a
// crunch (`lib/game/multiPlayerSlots.ts`, `frontend/multi-player-setup.md`).
//
// **No pig.** The pig on the turntable is record 3's: the display is switched
// on only by 0x426610, and none of its seven callers is on record 16's way
// (`frontend/multi-player-rows.md`).
//
// NETWORK goes to record 47, NETWORK: CONNECT (action 1,
// `frontend/multi-player-rows.md`; ui/network/connectScreen.ts).
//
// At the left stand the four slots' plates, this record's alone: a gamepad for
// PLAYER, a chip for CPU, none for OFF (ui/slotPlates.ts).

import { byId } from './dom'
import { feText } from './barScreen'
import { initKindTwo } from './kindTwo'
import type { FrontendSound, KindTwoScreen } from './kindTwo'
import { slotPlates } from './slotPlates'
import type { PlateBlit } from './slotPlates'
import type { SpriteSet } from './sprites'
import { MULTI_PLAYER_TITLE, MultiPlayerRow, ROW_COUNT, multiPlayerRows } from '../../../lib/game/multiPlayerRows'
import type { RowWords } from '../../../lib/game/multiPlayerRows'
import { DEFAULT_SLOTS, packSlots, sidesOf, startable, stepSlot } from '../../../lib/game/multiPlayerSlots'
import type { SidePlayedBy, SlotIndex, Slots } from '../../../lib/game/multiPlayerSlots'

/** A step's two sounds, entry 0 at 50 for any step and entry 0x0C at 100 for
 * this record's (0x42B6E5..0x42B6EB, 0x42B75E). The LEFT and RIGHT keys make
 * them on DONE and NETWORK as well, where the exe steps two numbers nothing
 * shows (0x520794, 0x520798). */
const STEP: readonly FrontendSound[] = [
  { name: 'INDU006', gain: 0.5 },
  { name: 'INDU037', gain: 1 }
]
/** DONE refused: entry 0x15 at 100 (0x42C095..0x42C099). */
const REFUSED: FrontendSound = { name: 'CRUNCH', gain: 1 }

/** The plates drawn, each blit stretched into its box. */
function drawPlates(context: CanvasRenderingContext2D, art: SpriteSet, blits: readonly PlateBlit[]): void {
  for (const { art: name, inset, x, y, width, height } of blits) {
    const { image, width: across, height: down } = art.get(name)
    context.drawImage(image, inset, inset, across - inset, down - inset, x, y, width, height)
  }
}

export type MultiPlayerScreen = KindTwoScreen

/** A row's words as they read: the fetext word, and its number after a space
 * — the exe appends `" %d"` (0x4C0E74). Nothing until the strings are in. */
const read = (row: RowWords): string => {
  const word = feText(row.text)
  return row.number === null || word === '' ? word : `${word} ${row.number}`
}

/** The slot a row stands for, or null on DONE and NETWORK. */
const slotOf = (row: MultiPlayerRow): SlotIndex | null =>
  row === MultiPlayerRow.Done || row === MultiPlayerRow.Network ? null : row

export function initMultiPlayer(handlers: {
  /** DONE: on to MULTI-PLAYER SELECT LEVEL, record 28 (action 11), with these
   * sides in the game, in team order. */
  onDone: (sides: SidePlayedBy[]) => void
  /** NETWORK: on to NETWORK: CONNECT, record 47 (action 1). */
  onNetwork: () => void
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
}): MultiPlayerScreen {
  let slots: Slots = DEFAULT_SLOTS
  const plates = slotPlates()
  return initKindTwo({
    canvas: byId<HTMLCanvasElement>('mp-screen'),
    title: MULTI_PLAYER_TITLE,
    count: ROW_COUNT,
    scroll: null,
    opens: MultiPlayerRow.Done,
    rows: (lit) =>
      multiPlayerRows(slots, lit).map((row) => ({
        text: read(row),
        shade: row.shade
      })),
    // Record 3's pig and turntable are not on this record — see the header.
    pig: false,
    underlay: (context, art) => drawPlates(context, art, plates.blits()),
    onEnter: plates.enter,
    onTick: (leaving) => {
      if (leaving) plates.leave()
      else plates.tick(slots)
    },
    onStep: () => {},
    choose: (row, play) => {
      const slot = slotOf(row)
      if (slot !== null) {
        slots = stepSlot(slots, slot, 1)
        STEP.forEach(play)
        return true
      }
      if (row === MultiPlayerRow.Network) return () => handlers.onNetwork()
      if (!startable(slots)) {
        play(REFUSED)
        return false
      }
      slots = packSlots(slots)
      const sides = sidesOf(slots)
      return () => handlers.onDone(sides)
    },
    sideways: (row, by, play) => {
      const slot = slotOf(row)
      if (slot !== null) slots = stepSlot(slots, slot, by)
      STEP.forEach(play)
    },
    onBack: handlers.onBack,
    onEscape: handlers.onEscape
  })
}
