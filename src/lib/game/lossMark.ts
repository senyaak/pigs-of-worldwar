// THE LOSS PAGE'S MARK — the 1 a lost mission leaves in the five front slots,
// and the one count that tells it from a 2.
//
// `[exe]` `debrief/edit-squad.md`. A roster slot's byte `+0x00` is 0 for an
// empty slot and non-zero for a pig; `Team::Create`, `Recruit` and
// `Team::EndOfMission`'s returning test write 2. The one-player loss page
// walks the five front slots and writes 1 into each, the dead included
// (0x4848CF..0x4848EF, 0x4848DB). RETRY's rollback undoes it (0x450950);
// EDIT SQUAD keeps it, so every pig the lost battle killed is back on the
// roster, and nothing turns the 1 back into 2 but those three writers (and a
// LOAD of a save that holds 2). Every reader of the byte asks only "empty or
// not" — except the newspaper's count, 0x450B00, which asks for 2.
//
// Pure: the roster in, the roster or a count out.

import { FIELDED, getsUp, givenTwo, standing, standingCount, type Pig } from './roster'

/**
 * The roster as the LOSS PAGE leaves it: each of the five front slots stood up
 * and marked 1, whatever it held — the page draws the dead as R.I.P. off the
 * byte it reads and, in the same loop, writes 1 back (0x4848D9..0x4848DB).
 * There is no fielded gate: on a mission that fields three, slots 3 and 4 are
 * marked too. The bench, slots 5..7, is not walked. Copying: the squad handed
 * in is not written to.
 */
export const markFront = (squad: readonly Pig[]): Pig[] =>
  squad.map((pig, slot) => (slot < FIELDED ? { ...pig, fell: -1, lossMark: true } : { ...pig }))

/**
 * The NEWSPAPER's count, 0x450B00: how many of the five front slots hold a
 * byte that is not 2 (0x450B0A `cmp byte [ecx], 2 / je`), read after
 * `Team::EndOfMission` and before the fill. `squad` is the roster as the won
 * battle left it, its dead marked with `fell`, written back (`writeBack`,
 * lib/game/roster.ts):
 *
 *  - a pig that went down and is gone for good leaves its slot empty, 0;
 *  - one that went down and gets up is given 2 (0x4509F5), whatever it held;
 *  - one that never went down keeps what it had, 2 or an EDIT SQUAD's 1 — but
 *    with a slot empty, one that did not fight and keeps an old order of death
 *    is given 2 as well (`givenTwo`).
 *
 * So on a win with no marks the count is the pigs lost for good; after an
 * EDIT SQUAD each front pig that carried the mark and was not killed counts
 * as lost too, and a flawless win straight after one counts 5
 * (`debrief/edit-squad.md` § Byte `+0x00` = 1). Which photo and story the
 * count picks is the paper's (lib/game/newspaper.ts).
 */
export function paperCount(squad: readonly Pig[]): number {
  const holes = squad.length - standingCount(squad)
  let count = 0
  for (let slot = 0; slot < FIELDED; slot++) {
    const pig = squad[slot]
    if (pig === undefined) {
      // An empty slot holds 0, which is not 2.
      count++
      continue
    }
    if (standing(pig) ? pig.lossMark && !givenTwo(pig, holes) : !getsUp(pig, holes)) count++
  }
  return count
}
