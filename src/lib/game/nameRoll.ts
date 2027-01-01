// THE NAME ROLLER (0x482520): who each pig of a team is, drawn out of its
// nation's rows. A new team's eight, the enemy's eight at a launch, a draft and
// a multi-player side's pigs all go through it.
//
// A name row carries a pig's NAME (fetext `0xE3 + [row+0]`), its FACE (the
// portrait `[row+4]`), its IDENTITY (the voice it is numbered by, and the
// column of its resting eyes) and the NATION its name comes from (the language
// byte `[pig+0x1E9]`, the row of its resting eyes). The six nations' rows say
// nothing new, row k being name, face and identity k of that nation. Team
// Lard's twenty do: each has a nation 0..5 of its own, and none carries nation
// 6; and the face and the identity differ on sixteen of them
// (`anim/faces.md` § A Lard pig's R, `speech/pigs.md`,
// `frontend/mardy-pigs.md` § The pigs, 0x4D33A0).
//
// Pure: the rolls come from the `Random` handed in.

import { LARD } from './nations'
import type { Random } from './random'

/** A name row, the four numbers of it. */
export interface NameRow {
  /** `[row+0]`: the name's place in its team's list (lib/game/teams.ts): fetext
   * `LARD_NAME_TEXT` plus this for Team Lard (0x482604..0x482609). */
  name: number
  /** `[row+4]`, 0..8: the portrait (0x4825D4, 0x48263C). */
  face: number
  /** `[row+8]`, 0..8; the voice is one more. */
  identity: number
  /** `[row+0xC]`, a NATION 0..5 (lib/game/nations.ts). */
  nation: number
}

/** fetext 0xE3, SIMON: the first of Team Lard's twenty names — the roller's
 * base for a nation of 6 or more (0x482604). */
export const LARD_NAME_TEXT = 0xe3

/** Team Lard's rows at 0x4D33A0, face, identity and nation, in the table's
 * order; `[row+0]` is the row's own index. */
export const LARD_ROWS: readonly NameRow[] = (
  [
    [0, 4, 3], [1, 8, 1], [2, 2, 3], [3, 5, 3], [4, 0, 0],
    [5, 2, 0], [6, 6, 4], [7, 7, 0], [8, 1, 2], [0, 3, 2],
    [1, 3, 0], [2, 6, 2], [3, 0, 2], [4, 6, 5], [5, 3, 4],
    [6, 8, 4], [7, 4, 0], [8, 8, 2], [0, 8, 0], [1, 0, 1]
  ] as const
).map(([face, identity, nation], name) => ({ name, face, identity, nation }))

/** How many rows an ordinary nation has: one for each identity (0x482591). */
const NATION_ROWS = 9

/** The identities a team record's eight slots hold, in slot order. */
export type HeldIdentities = readonly NameRow['identity'][]

/** A team record's roster slots (0x4826B2). */
const SLOTS = 8

/** A record no team has been rolled into since the game started: its slots are
 * all nought, which the roll reads as identity 0 like any other (0x482560..
 * 0x48256D; no start-up code writes the slots, 0x482260). */
export const BLANK_RECORD: HeldIdentities = Array.from({ length: SLOTS }, () => 0)

/** The rows this nation's pigs are drawn from: its own nine, `{k, k, k, nation}`
 * (0x4D3040), or Team Lard's twenty from 6 on (0x482584..0x4825A9). */
export const rowsOf = (nation: NameRow['nation']): readonly NameRow[] =>
  nation >= LARD
    ? LARD_ROWS
    : Array.from({ length: NATION_ROWS }, (_, k) => ({ name: k, face: k, identity: k, nation }))

/**
 * The roll of one slot: a row off `rand() % 9`, or `% 20` for Team Lard, drawn
 * again until its identity is none of the OTHER seven slots', whatever those
 * hold, an empty slot's old pig included (0x482557..0x482579,
 * 0x4825AE..0x4825C3). An identity outside 0..8 holds nothing back
 * (0x482564..0x48256B).
 */
export function rollSlot(nation: NameRow['nation'], held: HeldIdentities, slot: number, random: Random): NameRow {
  const rows = rowsOf(nation)
  let row: NameRow
  do {
    row = rows[Math.floor(random() * rows.length)]
  } while (held.some((identity, other) => other !== slot && identity === row.identity))
  return row
}

/**
 * `Team::Create`'s eight, slot 0 to 7 (0x4826B2..0x4826CF), rolled into a record
 * whose slots last held `held`: a slot not yet rolled still counts with what it
 * held before, so those identities are refused to the slots before it
 * (`frontend/mardy-pigs.md`, "A quirk of the order").
 */
export function rollTeam(nation: NameRow['nation'], held: HeldIdentities, random: Random): NameRow[] {
  const identities = [...held]
  return Array.from({ length: SLOTS }, (_, slot) => {
    const row = rollSlot(nation, identities, slot, random)
    identities[slot] = row.identity
    return row
  })
}
