// Where a frontend screen's ITEMS are printed, at rest
// (`frontend/title-origin.md`, in the disasm repo).
//
// Every kind's item boxes lie one after another in one table of records
// (0x4C1728: x, y, w, h), a kind's first at the running total of the per-kind
// counts at 0x4C16C8 (0x428D09..0x428D18); the w is widened by the frontend's
// stretch. The items' ORIGIN is a pair of its own, apart from the title's, and
// the update writes it per kind: the screen's x less a share of the stretch
// (0x425375..0x425390). That share is half of it, 25 pixels, on the machine
// alone (0x423EB2); kinds 2 and 12 take the whole 50, and kinds 13 and 15
// nothing (0x423E97). Kind 7's update writes the x as 0 itself (0x425048).
//
// What rides on top of the rest position — an entrance, a console, a poster —
// is the screen's own, and each screen adds it where it draws.

import { TABLE_STRETCH, foldBox } from './frontendBox'
import type { LineBox } from './frontendBox'

/** The kinds whose items are printed out of the table here, by the exe's kind
 * number. */
export enum ItemKind {
  /** The machine: MAIN MENU, ONE PLAYER, OPTIONS. */
  Machine = 1,
  /** SELECT TEAM, MULTI-PLAYER and CHEAT LEVEL SELECT. */
  Team = 2,
  /** VOLUME CONTROL. */
  Volume = 7,
  /** The confirm box. */
  Confirm = 12,
  /** CAREER PATH. */
  Career = 13,
  /** CONTROLLER SETUP: the six labels, then the six keys. */
  Controls = 15,
  /** NETWORK: CONNECT and NETWORK: GAMES. */
  Network = 18,
  /** NETWORK: PLAYERS, one box a slot. */
  Lobby = 22
}

interface ItemSource {
  /** The items' origin with the screen at rest, in the frontend's units. */
  originX: number
  /** The kind's records in the table's order. */
  boxes: LineBox[]
}

const ITEMS: Record<ItemKind, ItemSource> = {
  // Records 1..4, 205 wide; half the stretch off (0x423EA8..0x423EB2).
  [ItemKind.Machine]: {
    originX: -40,
    boxes: [329, 398, 468, 537].map((y) => ({ x: 528, y, width: 205 }))
  },
  // Records 5..12, 180 wide; the whole stretch off (0x424131).
  [ItemKind.Team]: {
    originX: -80,
    boxes: [369, 407, 447, 489, 527, 567, 607, 647].map((y) => ({ x: 687, y, width: 180 }))
  },
  // Records 35..38, 250 wide, at an x of 0 (0x425048).
  [ItemKind.Volume]: {
    originX: 0,
    boxes: [542, 587, 637, 687].map((y) => ({ x: 334, y, width: 250 }))
  },
  // Records 59 and 60, YES and NO; the whole stretch off (0x42477E).
  [ItemKind.Confirm]: {
    originX: -80,
    boxes: [600, 710].map((x) => ({ x, y: 658, width: 10 }))
  },
  // Records 61..64, the same box four times over; nothing off (0x423E97).
  [ItemKind.Career]: {
    originX: 0,
    boxes: Array.from({ length: 4 }, () => ({ x: 335, y: 638, width: 300 }))
  },
  // Records 66..77; nothing off (0x423E97). Their own drawer sets no origin
  // and prints at the title's, which is the same one on this kind (0x427AD6).
  [ItemKind.Controls]: {
    originX: 0,
    boxes: [280, 530].flatMap((x) => [250, 335, 420, 505, 590, 675].map((y) => ({ x, y, width: 270 })))
  },
  // Records 99..106, 370 wide, the LOAD family's rows 77 further right; the
  // LOAD family's update, so nothing off at rest (0x4251D4; `frontend/network-connect.md`
  // § What the five screens share).
  [ItemKind.Network]: {
    originX: 0,
    boxes: [193, 247, 302, 363, 420, 475, 529, 590].map((y) => ({ x: 277, y, width: 370 }))
  },
  // Records 124..127, a slot each, 270 wide. Record 49's update is not read:
  // drawn at an origin of 0 (`frontend/network-lobby.md` § What record 49 shows).
  [ItemKind.Lobby]: {
    originX: 0,
    boxes: [
      { x: 98, y: 647, width: 270 },
      { x: 98, y: 712, width: 270 },
      { x: 632, y: 647, width: 270 },
      { x: 632, y: 712, width: 270 }
    ]
  }
}

/** Where `kind`'s items are printed with the screen at rest, on the 640×480
 * canvas, in the record's order. */
export function itemBoxes(kind: ItemKind): LineBox[] {
  const { originX, boxes } = ITEMS[kind]
  return boxes.map((box) => foldBox(box, TABLE_STRETCH, { x: originX, y: 0 }))
}
