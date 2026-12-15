// WHO a Team Lard side fields: eight pigs rolled out of the side's own twenty
// name rows.
//
// A name row carries a pig's IDENTITY (the voice it is numbered by, and the
// column of its resting eyes) and the NATION its name comes from (the language
// byte `[pig+0x1E9]`, the row of its resting eyes). The six nations' rows say
// nothing new, row k being identity k of that nation. Team Lard's twenty do:
// each has a nation 0..5 of its own, and none carries nation 6
// (`anim/faces.md` § A Lard pig's R, `speech/pigs.md`, 0x4D33A0).
//
// Pure: the rolls come from the `Random` handed in.

import type { Random } from './random'

/** A name row, the two numbers of it a battle pig reads. */
export interface NameRow {
  /** `[row+8]`, 0..8; the voice is one more. */
  identity: number
  /** `[row+0xC]`, a NATION 0..5 (lib/game/nations.ts). */
  nation: number
}

/** Team Lard's rows at 0x4D33A0, identity then nation, in the table's order. */
export const LARD_ROWS: readonly NameRow[] = (
  [
    [4, 3], [8, 1], [2, 3], [5, 3], [0, 0],
    [2, 0], [6, 4], [7, 0], [1, 2], [3, 2],
    [3, 0], [6, 2], [0, 2], [6, 5], [3, 4],
    [8, 4], [4, 0], [8, 2], [8, 0], [0, 1]
  ] as const
).map(([identity, nation]) => ({ identity, nation }))

/** A team record's roster slots (0x4826B2). */
const SLOTS = 8

/** An ordinary nation's nine rows: one for each identity (0x4D3040). */
const NATION_ROWS: readonly NameRow[] = Array.from({ length: 9 }, (_, identity) => ({ identity, nation: 0 }))

/**
 * The name roll 0x482520 over a record's eight slots, first to last
 * (`Team::Create`, 0x4826B2): a slot draws until its row's identity is none of
 * the OTHER seven slots', and a slot not yet rolled still counts with the
 * identity `held` says it had before (`army/final-army.md` § 1).
 */
function rollRows(rows: readonly NameRow[], held: readonly number[], random: Random): NameRow[] {
  const identities = [...held]
  return Array.from({ length: SLOTS }, (_, slot) => {
    let row: NameRow
    do {
      row = rows[Math.floor(random() * rows.length)]
    } while (identities.some((identity, other) => other !== slot && identity === row.identity))
    identities[slot] = row.identity
    return row
  })
}

/**
 * Team Lard's eight, in slot order. The record they are rolled into last held
 * the enemy before them, an ordinary nation's eight, so that roll comes first:
 * without it the first slots would draw from all nine identities, where the
 * exe leaves each only two (`frontend/mardy-pigs.md`, "A quirk of the order").
 */
export function rollLard(random: Random): NameRow[] {
  const before = rollRows(NATION_ROWS, [], random).map((row) => row.identity)
  return rollRows(LARD_ROWS, before, random)
}
