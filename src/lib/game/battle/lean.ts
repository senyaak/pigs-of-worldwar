// EVERY HULL SETTLES onto the ground it stopped on, every frame, in every mode
// (lib/game/hullLean.ts). The exe runs it in each vehicle's own per-frame
// (0x49D5FA, inside 0x49D4C0), which is nobody's turn in particular: set down,
// then leaned (lib/game/hullSetDown.ts).

import { HULL_SHAPES } from '../hullBody'
import { leanSettle, leans, settlesNow } from '../hullLean'
import { setDownInPlace } from '../hullSetDown'
import type { BattleCore } from './core'

/** One frame of the settle, for every hull on the map. */
export const leanHulls = (core: BattleCore, delta: number): void => {
  const { indoors, query, scenery, everyone } = core
  const ground = (x: number, z: number): number => query.height(x, z)
  for (const one of indoors.all()) {
    if (!leans(one)) continue
    // `[exe]` objects/vehicle-collision.md § Where it runs: each settle frame
    // sets the hull down before it leans it (0x49D5FA..0x49D716) — whoever is
    // inside, and its box in the collision world, with it.
    if (settlesNow(one.lean)) {
      indoors.driveTo(one, setDownInPlace(one, ground), everyone())
      scenery.obstacles.moveTo(one.id, one.box)
    }
    leanSettle(one.lean, one.box, HULL_SHAPES[one.kind], ground, delta)
  }
}
