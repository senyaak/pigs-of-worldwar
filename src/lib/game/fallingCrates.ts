// WHAT A CRATE COMING DOWN MEETS ON THE WAY: a pig takes it, a vehicle takes it for the
// acting pig aboard or blows it up.
//
// `[exe]` `objects/vehicle-touch.md`, `movement/pairing.md` (the disasm repo). A pickup
// under its canopy, or falling after it, is an awake body, and the physics step pairs it
// with whatever its box touches, asleep or not (0x416867..0x416896); the pump then calls
// its `OnHit` (0x4A8955, 0x4664F0). So:
//
// - it is taken where the two boxes touch, and never from the ground while it is still
//   over the pig's head; by any pig, whoever's turn it is (0x466690);
// - at its first touch since it was sent no kit is asked, and the crate is gone; one a
//   round or a blast has touched before is asked for as on the ground (0x4665B1);
// - a vehicle takes it for the acting pig if that one is aboard, and otherwise the crate
//   blows up (0x46669F..0x4666C7; lib/game/battle/hullCrates.ts);
// - a drum is tossed by either, and by a vehicle blown up (lib/game/drumToss.ts).
//
// The descent itself is lib/game/airDrop.ts's. A pig under a canopy of its own answers for
// both (lib/game/canopyLanding.ts).
//
// `[gap]` Nothing else in its way is met: in the exe the touch of a building, a prop or
// another crate ends the canopy too (0x4665B1..0x466663), and the crate falls onto it.
// Here it comes down through it to its own spot, and past a pig that is refused it.
//
// Pure, game space (Y-down).

import type { AirDrops } from './airDrop'
import { overlap } from './orientedBox'
import { propBoxAt } from './propBody'
import type { WokenCrateWorld } from './wokenCrates'

export type FallingCrateWorld = Pick<WokenCrateWorld, 'bodyOf' | 'pigs' | 'solids' | 'met' | 'metVehicle'>

/** Every crate coming down, once its fall has taken this step. */
export function meetFallingCrates(airDrops: Pick<AirDrops, 'live'>, world: FallingCrateWorld): void {
  for (const { id } of [...airDrops.live()]) {
    const body = world.bodyOf(id)
    if (body === null) throw new Error(`the crate ${id} is coming down and has no body`)
    const box = propBoxAt(body.at, body.half)
    if (world.pigs().some((pig) => overlap(pig.box, box) && world.met(id, pig.id))) continue
    for (const { box: solid, vehicle } of world.solids(body.at, Math.hypot(...body.half))) {
      if (vehicle !== null && overlap(solid, box) && world.metVehicle(id, vehicle)) break
    }
  }
}
