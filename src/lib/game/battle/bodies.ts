// THE BODIES A MOVING MOUNT MEETS besides the map's boxes: the pigs whose
// bodies are in the physics, the crates and the other vehicles — as a turning
// gun's sweep (lib/game/battle/gun.ts) and a hull's (lib/game/battle/hull.ts,
// lean.ts) find them.

import { originY } from '../body'
import type { Pig } from '../game'
import { HULL_SHAPES } from '../vehicles'
import type { HullOthers } from '../hullBody'
import { leans } from '../hullLean'
import type { Obstacle } from '../obstacles'
import type { BattleCore } from './core'

/**
 * Whether this pig's body is OUT of the physics, so no sweep finds it: the
 * candidates come from 0x406660, which drops every body with `[body+0x44] & 1`
 * (0x406A3C..0x406A42, `movement/sweep.md` § The candidates) — a pig inside a
 * mount (0x46A3F4, 0x46A0ED), the one driving or turning it among them, one
 * hidden under a disguise (0x47D3B0), a corpse whose dying plays (state 7, set
 * on the way in at 0x46F6F4) and a pig gone from the map (state 8, 0x4682D5).
 * A corpse still riding its blow is not out.
 */
export const outOfPhysics =
  (core: BattleCore) =>
  (pig: Pig): boolean =>
    core.indoors.inside(pig) !== null || pig.hidden || pig.gone || core.corpses.playingOut(pig)

/**
 * The crates where they now are: each its record's box (`Pickup.body`), raised
 * by as far as one still coming down is from its resting place
 * (lib/game/airDrop.ts), as a flying round meets them (lib/game/engine.ts).
 */
export const cratesNow = (core: BattleCore): Obstacle[] =>
  core.scenery.remaining().map((crate) => {
    const descent = core.airDrops.live().find((one) => one.id === crate.id)
    const lift = descent === undefined ? 0 : descent.drop.y - descent.ground
    return { ...crate.body, top: crate.body.top + lift, bottom: crate.body.bottom + lift }
  })

/**
 * **Every body a hull meets that is not one of the map's boxes**
 * (lib/game/hullBody.ts, `HullOthers`): each ground vehicle as its own kind's
 * box where it stands and as it leans, the crates, and every pig in the
 * physics at the middle of its body.
 */
export const hullOthers = (core: BattleCore): HullOthers => {
  const out = outOfPhysics(core)
  return {
    hulls: core.indoors
      .all()
      .filter(leans)
      .map((one) => ({
        id: one.id,
        shape: HULL_SHAPES[one.kind],
        pose: {
          x: one.box.x,
          y: (one.box.top + one.box.bottom) / 2,
          z: one.box.z,
          turn: one.box.turn,
          pitch: one.lean.pitch,
          roll: one.lean.roll
        }
      })),
    crates: cratesNow(core),
    pigs: core
      .everyone()
      .filter((pig) => !out(pig))
      .map((pig) => ({
        id: pig.id,
        x: pig.position.x,
        y: originY(pig.position.y, pig.body),
        z: pig.position.z
      }))
  }
}
