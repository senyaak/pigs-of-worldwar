// The rows of a MULTI-PLAYER side's PLAYER screen, record 34: four actions on
// the right, the side's five pigs down the left, and the one light that is on a
// row of either (`frontend/multi-player-setup.md` § The rows and § The cursor,
// `frontend/player-screen.md`, in the disasm repo).
//
// Pure: rows and presses in, rows, words and pictures out.

import type { PigSlot } from './multiPlayerSetup'
import { FIELDED } from './roster'
import type { Pig as RosterPig } from './roster'

/** The nine rows: the actions, then the pigs of slots 0..4. */
export type SideRow = number
/** The four actions, top to bottom. */
export enum SideAction {
  RenameTeam = 0,
  ChangeTeam = 1,
  ChangeRanks = 2,
  /** START GAME, on the last side's screen. */
  NextPlayer = 3
}
/** The first pig's row, the exe's `[0x4C0D44]` on this record (0x42D126). */
export const FIRST_PIG: SideRow = 4

/** The pig a row is, or null on an action. */
export const pigOf = (row: SideRow): PigSlot | null => (row < FIRST_PIG ? null : row - FIRST_PIG)

/** UP (−1) or DOWN (+1): the actions are a column and the pigs another, each
 * stopping at its ends, and neither key crosses from one to the other
 * (0x42AD21..0x42ADE8). */
export function stepSideRow(row: SideRow, by: 1 | -1): SideRow {
  const [first, last] = row < FIRST_PIG ? [0, FIRST_PIG - 1] : [FIRST_PIG, FIRST_PIG + FIELDED - 1]
  return Math.min(last, Math.max(first, row + by))
}

/** Whether a pig's portrait breathes: only the slot SWAP POSITION has armed,
 * the exe's `[0x4C0C58]`, swells; every other, the lit one included, is drawn
 * at unity, so with nothing armed none breathes (0x41D356..0x41D363). */
export const breathes = (slot: PigSlot, armed: PigSlot | null): boolean => slot === armed

/** fetext: RENAME TEAM, CHANGE TEAM, CHANGE RANKS and NEXT PLAYER, which the
 * last side's screen prints as the string after it, START GAME
 * (0x428F18..0x428F58). */
const RENAME_TEAM = 130
const START_GAME = 134

/** The actions' words, as fetext ids. */
export const actionTexts = (lastSide: boolean): number[] => [
  RENAME_TEAM + SideAction.RenameTeam,
  RENAME_TEAM + SideAction.ChangeTeam,
  RENAME_TEAM + SideAction.ChangeRanks,
  lastSide ? START_GAME : RENAME_TEAM + SideAction.NextPlayer
]

/** fetext: a class's name in a game of more teams than one is 482 + class
 * (0x4289B3..0x4289E7). */
export const sideClassText = (rank: RosterPig['rank']): number => 482 + rank

/**
 * The badge each class wears on this record, out of its own table at 0x4D29F8
 * (0x41D585..0x41D58E): a GRUNT and a COMMANDO have pictures the campaign's
 * screen never shows, and nobody wears a stripe, its second byte being 0 on
 * every row. The six are the ones a side can have.
 */
const BADGES = new Map<RosterPig['rank'], string>([
  [0, 'Hgren'],
  [1, 'pcHweap'],
  [4, 'Hpara'],
  [5, 'sappr'],
  [8, 'snipr'],
  [11, 'pcmedic']
])
export const SIDE_BADGES: readonly string[] = [...BADGES.values()]

export function sideBadge(rank: RosterPig['rank']): string {
  const badge = BADGES.get(rank)
  if (badge === undefined) throw new RangeError(`class ${rank} is none a MULTI-PLAYER side has`)
  return badge
}
