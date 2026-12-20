// WHO a Team Lard side fields: eight pigs rolled out of the side's own twenty
// name rows.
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

import type { Random } from './random'

/** A name row, the four numbers of it. */
export interface NameRow {
  /** `[row+0]`: the name is fetext `LARD_NAME_TEXT` plus this (0x482604..0x482609). */
  name: number
  /** `[row+4]`, 0..8: the portrait (0x4825D4, 0x48263C). */
  face: number
  /** `[row+8]`, 0..8; the voice is one more. */
  identity: number
  /** `[row+0xC]`, a NATION 0..5 (lib/game/nations.ts). */
  nation: number
}

/** fetext 0xE3, SIMON: the first of Team Lard's twenty names — the roller's
 * base for a nation of 6 or more (`mov eax, 0E3h` at 0x482604). */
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

/** A team record's roster slots (0x4826B2). */
const SLOTS = 8

/** An ordinary nation's nine rows: one for each identity (0x4D3040). */
const NATION_ROWS: readonly NameRow[] = Array.from({ length: 9 }, (_, identity) => ({
  name: identity,
  face: identity,
  identity,
  nation: 0
}))

/**
 * The name roll 0x482520 over a record's eight slots, first to last
 * (`Team::Create`, 0x4826B2): a slot draws until its row's identity is none of
 * the OTHER seven slots', and a slot not yet rolled still counts with the
 * identity `held` says it had before (`army/final-army.md` § 1). An identity
 * outside 0..8 holds nothing back (0x482564..0x48256B).
 */
function rollRows(rows: readonly NameRow[], held: readonly NameRow['identity'][], random: Random): NameRow[] {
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
 * Team Lard's eight rolled into a record whose slots last held `held`, in slot
 * order — `Team::Create(6)` on a team that stands (0x4826B2..0x4826CF): the
 * slots after the one being rolled still carry the old team's identities, and
 * those are refused too (`frontend/mardy-pigs.md`, "A quirk of the order").
 */
export const rollLardOver = (held: readonly NameRow['identity'][], random: Random): NameRow[] =>
  rollRows(LARD_ROWS, held, random)

/**
 * Team Lard's eight, in slot order. The record they are rolled into last held
 * the enemy before them, an ordinary nation's eight, so that roll comes first:
 * without it the first slots would draw from all nine identities, where the
 * exe leaves each only two (`frontend/mardy-pigs.md`, "A quirk of the order").
 */
export function rollLard(random: Random): NameRow[] {
  const before = rollRows(NATION_ROWS, [], random).map((row) => row.identity)
  return rollLardOver(before, random)
}
