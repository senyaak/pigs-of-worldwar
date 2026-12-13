// WHICH FACE EACH ROW OF THE DEBRIEF WEARS — the page's own rule
// (`[exe]` debrief/notes.md § What it draws, 0x4845E0).
//
// Pure, with no canvas in it, so a unit spec can hold it to the reading;
// `ui/debrief.ts` draws what this decides.

import { RETURNING, SQUAD_SIZE, standingCount } from '../../../lib/game/roster'
import type { Pig } from '../../../lib/game/roster'

/** A fielded slot's fate — the exe's three states (0x48486F/0x4848CF). */
export enum Fate {
  Stood = 'stood',
  Returns = 'returns',
  Gone = 'gone'
}

/**
 * The five states, the exe's own arithmetic: on a WIN a downed pig gets up
 * unless more than RETURNING fell and it fell early (`fell < fallen − 2`, the
 * complement of 0x4509F1); on a LOSS every occupied slot is simply down.
 */
export function fates(squad: Pig[], won: boolean, fielded: number): Fate[] {
  const fallen = SQUAD_SIZE - standingCount(squad)
  return squad.slice(0, fielded).map((pig) => {
    if (!won) return Fate.Returns
    if (pig.fell < 0) return Fate.Stood
    if (fallen > RETURNING && pig.fell < fallen - RETURNING) return Fate.Gone
    return Fate.Returns
  })
}
