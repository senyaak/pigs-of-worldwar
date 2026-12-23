// What most specs of mines have no use for — a side on turn, whose sight stamps
// the tiles round it, and the lobs an anti-personnel mine's shells go into
// (lib/game/mines.ts, `MineWorld`) — and a mine put straight at rest, for a
// spec whose subject is what happens to it after its fall
// (unit/laidMineFall.spec.ts has the fall).

import type { Pig } from '../src/lib/game/game'
import type { Laid, MineWorld, Mines } from '../src/lib/game/mines'
import type { Point } from '../src/lib/game/pose'

/** Nobody on turn, and no shells wanted. */
export const NO_SHELLS: Pick<MineWorld, 'side' | 'drop'> = { side: () => [], drop: () => null }

const MINE = 35
let made = 0

/** A mine come to rest with its underside at `at`, just born unless `age` says
 * otherwise. */
export function restMine(
  mines: Mines,
  at: Point,
  { skill = MINE, heading = 0, age = 0 }: Partial<Pick<Laid, 'skill' | 'heading'> & { age: number }> = {}
): Laid {
  const mine = mines.put({ ...at, id: ++made, heading, age }, skill)
  if (mine === null) throw new Error(`no tile at (${at.x}, ${at.z}) for a mine to rest on`)
  return mine
}

/** `skill`'s mine at rest at the pig's own feet, facing as it does. */
export const layUnder = (mines: Mines, pig: Pig, skill: Laid['skill']): Laid =>
  restMine(mines, pig.position, { skill, heading: pig.heading })
