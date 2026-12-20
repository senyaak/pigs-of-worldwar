// WHICH PIGS THE DEBRIEF LISTS AND WHICH FACE EACH WEARS — the page's own
// rule (`[exe]` debrief/notes.md § What it draws and § How many are FIELDED,
// 0x4845E0).
//
// Pure, with no canvas in it, so a unit spec can hold it to the reading;
// `ui/debrief.ts` draws what this decides.

import { FIELDED, RETURNING, fallenCount, standing } from '../../../lib/game/roster'
import type { Pig } from '../../../lib/game/roster'

/** The picture a row's portrait is: the pig's own face, its WOUNDED twin, or
 * `r_i_p` — the exe's `faces[state·9 + identity]`, capped at 18 (0x4849B1..0x4849BB). */
export enum RowFace {
  Plain = 'plain',
  Wounded = 'wounded',
  Rip = 'rip'
}

/** One row of the page: the pig in that slot and the face it wears. */
export interface DebriefRow {
  pig: Pig
  face: RowFace
}

/** A slot's state on the page — 0 came through, 1 down but gets up, 2 gone
 * for good (0x48486F on a win, 0x4848CF on a loss). */
const stateOf = (pig: Pig, won: boolean, fallen: number): RowFace => {
  // A LOSS gives every occupied slot the wounded state and an emptied one,
  // a pig the battle killed, R.I.P. (0x4848DE..0x4848EB, `neg / sbb / add 2`);
  // the same loop then marks every slot occupied again (lib/game/lossMark.ts).
  if (!won) return standing(pig) ? RowFace.Wounded : RowFace.Rip
  if (standing(pig)) return RowFace.Plain
  // On a win a downed pig is gone when more than RETURNING fell and it fell
  // early (`fell < fallen − 2`, 0x4848A2..0x4848BE, the complement of 0x4509F1).
  if (fallen > RETURNING && pig.fell < fallen - RETURNING) return RowFace.Rip
  return RowFace.Wounded
}

/**
 * The page's FIVE rows, always: the row loop's bound is a literal 5
 * (`cmp eax,5` at 0x484B77, back to 0x4849A7). `fielded` — how many took the
 * field (`fieldedAt`, 0x450AB0, called per row at 0x4849C0) — changes only the
 * portrait: a row at or past it (0x4849C5) drops to the bare identity, so a
 * benched pig wears its plain, unwounded face whatever its state, and its
 * uniform, name and badge are drawn as for any other row. `fallenCount` is the
 * page's one count of the fallen (0x484879..0x484897).
 */
export function debriefRows(squad: readonly Pig[], won: boolean, fielded: number): DebriefRow[] {
  const fallen = fallenCount(squad)
  return squad.slice(0, FIELDED).map((pig, row) => ({
    pig,
    face: row < fielded ? stateOf(pig, won, fallen) : RowFace.Plain
  }))
}
