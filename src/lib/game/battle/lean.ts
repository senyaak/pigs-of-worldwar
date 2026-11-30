// EVERY HULL SETTLES onto the ground it stopped on, every frame, in every mode
// (lib/game/hullLean.ts). The exe runs it in each vehicle's own per-frame
// (0x49D5FA, inside 0x49D4C0), which is nobody's turn in particular.

import { HULL_SHAPES } from '../hullBody'
import { leanSettle, leans } from '../hullLean'
import type { BattleCore } from './core'

/** One frame of the settle, for every hull on the map. */
export const leanHulls = (core: BattleCore, delta: number): void => {
  const { indoors, query } = core
  const ground = (x: number, z: number): number => query.height(x, z)
  for (const one of indoors.all()) {
    if (leans(one)) leanSettle(one.lean, one.box, HULL_SHAPES[one.kind], ground, delta)
  }
}
