// Where a frontend screen's TITLE lands, at rest — one fold for every kind
// (`frontend/title-origin.md`, in the disasm repo).
//
// A title is printed in a box out of four per-KIND tables (0x4C1548 x,
// 0x4C15A8 y, 0x4C1608 w, 0x4C1668 h, indexed by `[record+0x24]`, never by the
// record: 0x4285CA..0x428614), the w widened by the frontend's stretch, 80, and
// centred across it. Where its letters land also takes the printer's ORIGIN,
// and that is written per kind by the update's shared tail
// (0x425375..0x4253BC): the main menu's x is its entrance less 40 — the −25
// pixels every title used to be folded with — but kinds 2 and 12 carry a
// constant −80, and kinds 5, 8, 13 and 15 none at all. Kind 0's arm replaces
// the box outright (0x42863B). The fold to pixels is `ui/frontendBox.ts`, and
// the ITEMS, whose origin is a pair of its own, are `ui/itemBox.ts`.
//
// What rides on top of the rest position — an entrance, a bar, an arm — is the
// screen's own, and each screen adds it where it draws.

import { TABLE_STRETCH, foldBox } from './frontendBox'
import type { LineBox } from './frontendBox'

/** The kinds the remake prints a title for, by the exe's kind number. */
export enum TitledKind {
  /** NAME ENTRY — records 11, 13, 15 and 18. */
  NameEntry = 0,
  /** The machine: MAIN MENU, ONE PLAYER, OPTIONS. */
  Machine = 1,
  /** SELECT TEAM and MULTI-PLAYER. */
  Team = 2,
  /** The PLAYER screen, whose title is the team's name (0x4287CB). */
  Player = 5,
  /** LOAD GAME. */
  Load = 8,
  /** The confirm box. */
  Confirm = 12,
  /** CAREER PATH. */
  Career = 13,
  /** CONTROLLER SETUP. */
  Controls = 15,
  /** MULTI-PLAYER SELECT LEVEL. */
  LevelSelect = 20,
  /** NETWORK: CONNECT and NETWORK: GAMES. */
  Network = 18,
  /** NETWORK: PLAYERS. */
  Lobby = 22
}

/** A box and an origin in the frontend's own 1024×820, as the exe holds them. */
interface TitleSource {
  box: LineBox
  /** What the printer adds to the width: the table's 80, or nothing where an
   * arm hands the box over itself. */
  stretch: number
  /** The title's origin with the screen at rest. */
  origin: { x: number; y: number }
}

const TITLES: Record<TitledKind, TitleSource> = {
  // The arm's own box (208, 36) 600 × 60 at the origin (0, [0x51296C]), the
  // field's y, 0 at rest (0x428754..0x428772); the table row is never drawn.
  [TitledKind.NameEntry]: { box: { x: 208, y: 36, width: 600 }, stretch: 0, origin: { x: 0, y: 0 } },
  // (518, 227) 210; the origin is the entrance less half the stretch
  // (0x423EA8..0x423EB2).
  [TitledKind.Machine]: { box: { x: 518, y: 227, width: 210 }, stretch: TABLE_STRETCH, origin: { x: -40, y: 0 } },
  // (201, 65) 600; the origin's x is the whole stretch, fixed (0x424175), its
  // y the arms' drop (0x424171).
  [TitledKind.Team]: { box: { x: 201, y: 65, width: 600 }, stretch: TABLE_STRETCH, origin: { x: -80, y: 0 } },
  // (323, 52) 320; the origin's x is 0, fixed (0x424D38).
  [TitledKind.Player]: { box: { x: 323, y: 52, width: 320 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (214, 96) 250; the origin is the screen's x less a share of a slide that
  // is used up at rest (0x425211..0x42529E).
  [TitledKind.Load]: { box: { x: 214, y: 96, width: 250 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (299, 77) 400; the origin's x is the whole stretch, fixed (0x4247C4), its
  // y the box's vertical drop (0x4247C0).
  [TitledKind.Confirm]: { box: { x: 299, y: 77, width: 400 }, stretch: TABLE_STRETCH, origin: { x: -80, y: 0 } },
  // (335, 580) 300; the origin is the screen's x, nothing taken off
  // (0x424E8E..0x424EB1).
  [TitledKind.Career]: { box: { x: 335, y: 580, width: 300 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (370, 94) 400; the origin is the poster's x (0x425197..0x4251CF).
  [TitledKind.Controls]: { box: { x: 370, y: 94, width: 400 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (201, 65) 600, SELECT TEAM's row; the origin's x is 0, fixed, and its y
  // the plate's own travel, 0 at rest (0x4252D8).
  [TitledKind.LevelSelect]: { box: { x: 201, y: 65, width: 600 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (265, 105) 400; the LOAD family's update, so nothing off at rest
  // (0x4251D4, `frontend/title-origin.md`).
  [TitledKind.Network]: { box: { x: 265, y: 105, width: 400 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } },
  // (274, 111) 400. Record 49's update is not read (`frontend/network-lobby.md`
  // § What record 49 shows): drawn at an origin of 0.
  [TitledKind.Lobby]: { box: { x: 274, y: 111, width: 400 }, stretch: TABLE_STRETCH, origin: { x: 0, y: 0 } }
}

/** Where `kind`'s title is printed with the screen at rest, on the 640×480
 * canvas: its words are centred across the box. */
export function titleBox(kind: TitledKind): LineBox {
  const { box, stretch, origin } = TITLES[kind]
  return foldBox(box, stretch, origin)
}
