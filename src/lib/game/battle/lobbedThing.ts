// A BOX OF THE MAP OR A CRATE OF THE BATTLE AS A THROWN LOB MEETS IT (lib/game/lobThing.ts):
// a building, something at rest, or something on the move with a speed to push.
//
// `[exe]` `weapons/jetpack-shove-airborne.md` § 3. A crate coming down is awake from the
// drop on, and the touch that costs it its canopy leaves it falling under plain gravity
// with the push in it (0x4665B1..0x4665F1): from then on it is a body like one a blast has
// thrown (lib/game/wokenCrates.ts). The pickups in the air are no crates that lie
// (lib/game/scenery.ts, `remaining`) and are asked for here (`pickupsMetByLob`): every one
// on the awake list is met (0x413160).

import { FRAME_SECONDS, fromExeSpeed } from '../ballistics'
import { isDrum } from '../crateBlast'
import { HULL_MATERIAL } from '../hullFlight'
import type { HullFlight } from '../hullFlight'
import type { AwakeMover } from '../lobPig'
import type { PickupMet, ThingBody } from '../lobThing'
import type { Obstacle } from '../obstacles'
import { meetsBox } from '../projectileBody'
import type { ProjectileBody } from '../projectileBody'
import { propBoxAt } from '../propBody'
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
  const piece = woken.bodyOf(id)
  if (piece === null) return { building: false, awake: wokenCrates.bodyOf(id) }
  return {
    building: false,
    awake: piece,
    touched: ({ x, y, z }) => woken.touched(id, { x: x * FRAME_SECONDS, y: y * FRAME_SECONDS, z: z * FRAME_SECONDS })
  }
}

/** The pickups in the air that the body of a lob touches, each where it is drawn: those
 * awake, and a drum on its way down. A crate coming down is met with those that lie
 * (lib/game/bodyTouch.ts, `crateTouching`); one sinking is in the physics no more. */
export const pickupsMetByLob = (core: BattleCore, body: ProjectileBody): PickupMet[] => {
  const { airDrops, scenery, wokenCrates } = core
  const thrown = wokenCrates.live().filter(({ sinking }) => sinking === 0)
  const drums = airDrops.live().filter(({ id }) => {
    const model = scenery.pickupModel(id)
    return model !== null && isDrum(model)
  })
  const aloft = [
    ...thrown.map(({ id }) => ({ id, y: null })),
    ...drums.map(({ id, drop }) => ({ id, y: drop.y }))
  ]
  return aloft.flatMap(({ id, y }) => {
    const pickup = scenery.bodyOf(id)
    if (pickup === null) throw new Error(`the pickup ${id} is in the air and has no body`)
    const box = propBoxAt(y === null ? pickup.at : { ...pickup.at, y }, pickup.half)
    return meetsBox(body, box) ? [{ id, box }] : []
  })
}
