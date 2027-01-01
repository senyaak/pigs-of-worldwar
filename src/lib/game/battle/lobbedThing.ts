// A BOX OF THE MAP OR A CRATE OF THE BATTLE AS A THROWN LOB MEETS IT (lib/game/lobThing.ts):
// a building, something at rest, or something on the move with a speed to push.
//
// `[exe]` `weapons/jetpack-shove-airborne.md` § 3. A crate coming down is awake from the
// drop on, and the touch that costs it its canopy leaves it falling under plain gravity
// with the push in it (0x4665B1..0x4665F1): from then on it is a body like one a blast has
// thrown (lib/game/wokenCrates.ts).

import { FRAME_SECONDS, fromExeSpeed } from '../ballistics'
import { HULL_MATERIAL } from '../hullFlight'
import type { HullFlight } from '../hullFlight'
import type { AwakeMover } from '../lobPig'
import type { ThingBody } from '../lobThing'
import type { Obstacle } from '../obstacles'
import type { BattleCore } from './core'

const thrown = (flight: HullFlight): AwakeMover => ({
  velocity() {
    const { x, y, z } = flight.velocity
    return { x: fromExeSpeed(x), y: fromExeSpeed(y), z: fromExeSpeed(z) }
  },
  material: () => HULL_MATERIAL,
  struck({ x, y, z }) {
    flight.velocity = { x: x * FRAME_SECONDS, y: y * FRAME_SECONDS, z: z * FRAME_SECONDS }
  }
})

/** What the lob that touches the box or the crate `id` comes off. */
export const thingMetByLob = (core: BattleCore, id: Obstacle['id']): ThingBody => {
  const { airDrops, indoors, woken, wokenCrates } = core
  const mount = indoors.all().find((one) => one.id === id)
  if (mount !== undefined) {
    return { building: mount.mount === 'building', awake: mount.flight === null ? null : thrown(mount.flight) }
  }
  if (airDrops.live().some((one) => one.id === id)) wokenCrates.wake(id)
  return { building: false, awake: woken.bodyOf(id) ?? wokenCrates.bodyOf(id) }
}
