// THE BODIES A MOVING MOUNT MEETS besides the map's boxes: the pigs whose
// bodies are in the physics, the crates and the other vehicles — as a turning
// gun's sweep (lib/game/battle/gun.ts) and a hull's (lib/game/battle/hull.ts,
// lean.ts) find them.

import type { Pig } from '../game'
import { HULL_SHAPES } from '../vehicles'
import type { HullOthers } from '../hullBody'
import { colliderPose } from '../hullCollider'
import { leans } from '../hullLean'
import { builtHalfHeight, builtHalves } from '../breakableBox'
import { STEP_DOWN } from '../movement'
import { orientedOf } from '../obstacles'
import type { Obstacle } from '../obstacles'
import { overlap } from '../orientedBox'
import { pigBoxOn, pigMiddle } from '../pigBox'
import { BOOTS_MODEL } from '../targets'
import type { BattleCore } from './core'

/**
 * Whether this pig's DEATH has taken its body out of the physics: a corpse
 * whose dying plays (state 7, bit 0 of `[body+0x44]` set on the way in,
 * 0x46F6EF..0x46F6F9, `damage/dying-body.md`) and a pig gone from the map
 * (state 8, 0x4682D5, `damage/remains.md`). A corpse still lying (state 6),
 * the one a lost turn left, is in it, as a living pig is.
 */
export const outByDeath =
  (core: Pick<BattleCore, 'corpses'>) =>
  (pig: Pig): boolean =>
    pig.gone || core.corpses.playingOut(pig)

/**
 * **Whether this pig's body is out of the physics for its climb in**: the IN arm
 * raises `[body+0x44]` bit 0 as its last write (building 0x46A3F4, vehicle
 * 0x46A0ED) and the clip's end keeps it up (0x47CB70), so a blast's sweep never
 * finds it (0x406A3F, 0x416867; `objects/climb-hit.md` § When the arm can run).
 * Whoever climbs: the acting pig by a door, a chum the carrier picked up and
 * EJECT's phantom, one arm for all three (lib/game/ejectPig.ts has the last two).
 * A thrown climb is back in the physics: 0x470C70 clears the bit (0x470D09).
 */
export const climbingIn = (core: BattleCore, pig: Pig): boolean =>
  (core.state.climbing === pig && !core.state.climbThrown) || core.ejects.climbingIn(pig)

/**
 * Whether this pig's body is OUT of the physics, so no sweep finds it: the
 * candidates come from 0x406660, which drops every body with `[body+0x44] & 1`
 * (0x406A3C..0x406A42, `movement/sweep.md` § The candidates) — a pig inside a
 * mount, the one driving or turning it and one that died in it among them
 * (`Indoors.holdsBody`), one climbing into it from its first frame (`climbingIn`: 0x46A3F4, 0x46A0ED), one hidden under a
 * disguise (0x47D3B0), one whose own shot is still leaving (0x47A24B;
 * lib/game/launchHold.ts), and a dead one (`outByDeath`).
 */
export const outOfPhysics = (core: BattleCore): ((pig: Pig) => boolean) => {
  const dead = outByDeath(core)
  return (pig) =>
    core.indoors.holdsBody(pig) ||
    climbingIn(core, pig) ||
    pig.hidden ||
    core.holds.passes(pig) ||
    dead(pig)
}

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

/** Whether a crate holds this pig up: its box 32 lower meets one, as the hold asks
 * (0x47D9CD; lib/game/battle/dropAndShove.ts). */
export const onCrate = (core: BattleCore, { position: { x, y, z } }: Pig): boolean => {
  const lower = pigBoxOn({ x, y: y + STEP_DOWN, z })
  return cratesNow(core).some((crate) => overlap(lower, orientedOf(crate)))
}

/** A dead pig's boots where they lie, each the box its kind is built with
 * (lib/game/breakableBox.ts), turned as the pig was. `[gap]` Only a hull meets it: a
 * round's and a walker's are #1192's. */
export const bootsNow = (core: Pick<BattleCore, 'targets'>): Obstacle[] =>
  core.targets.flatMap(({ id, x, y, z, built, turn }) => {
    if (built !== BOOTS_MODEL) return []
    if (turn === undefined) throw new Error(`the boots ${id} lie no way at all`)
    const [halfX, halfZ] = builtHalves(built)
    const half = builtHalfHeight(built)
    return [{ id, x, z, top: y - half, bottom: y + half, halfX, halfZ, turn, sloped: false }]
  })

/**
 * **Every body a hull meets that is not one of the map's boxes**
 * (lib/game/hullBody.ts, `HullOthers`): each ground vehicle as its own kind's
 * box about its body, where it stands and as it leans (lib/game/hullCollider.ts),
 * the crates, a dead pig's boots, and every pig in the physics at the middle of its box, 160 over
 * its feet (lib/game/pigBox.ts, 0x479860).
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
        pose: colliderPose(one)
      })),
    crates: [...cratesNow(core), ...bootsNow(core)],
    pigs: core
      .everyone()
      .filter((pig) => !out(pig))
      .map((pig) => ({ id: pig.id, ...pigMiddle(pig.position) }))
  }
}
