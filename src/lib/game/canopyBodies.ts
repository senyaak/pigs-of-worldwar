// The bodies a canopy can come down on, as they now stand: the map's boxes, the
// other pigs, the crates and the promotion points, the projectiles and the HIDE
// decoys — and which of them MOVE.
//
// `[exe]` `parachute/object-landing.md` § The gate, 0x479AD4..0x479B01: a body
// moves when it is of the moving class and on the awake list. Of the pigs that
// is one in the air — jumping, thrown, under a canopy of its own; one that
// stands, walks or gets up is asleep. Of the rest it is a hull that has been
// tossed, a crate still coming down, and every projectile but a mine or a charge
// stilled where it lies (lib/game/canopyContact.ts).
//
// Out of the list, as out of the physics (0x406A3C..0x406A42): a pig inside a
// building or a vehicle, one under HIDE, one on a jetpack, one waiting off the
// field, a corpse whose dying plays, and a projectile the water has put out.
// A pig still LYING is in it, and so is the decoy of one under HIDE. No other
// projectile is left out: the pairing asks nothing of a body's type
// (`movement/pairing.md`).

import { CanopyBodyKind } from './canopyContact'
import type { CanopyBody, FiledProjectile } from './canopyContact'
import { decoyBox } from './decoyBox'
import type { Pig } from './game'
import type { Decoy } from './hide'
import { MAX_SLOTS } from './inventory'
import type { Obstacle, ObstacleField } from './obstacles'
import { PIG_HALF } from './pigBox'
import type { Pickup } from './pickups'
import { pickupModelOf } from './pickupModel'
import type { MapObject } from '../formats/pog'
import { filedBox } from './propBox'
import type { PickupBody } from './wokenCrates'

export interface CanopyBodiesWorld {
  /** The map's records as fielded, for what each box is. */
  objects: readonly MapObject[]
  obstacles: Pick<ObstacleField, 'around'>
  /** Whether this record is a hull in the air (lib/game/battle/toss.ts). */
  tossed(id: Obstacle['id']): boolean
  pigs(): readonly Pig[]
  /** Whether this pig's body is out of the physics. */
  out(pig: Pig): boolean
  /** Whether this pig is off the ground. */
  inTheAir(pig: Pig): boolean
  /** The crates and points on the map (lib/game/scenery.ts, `remaining`). */
  pickups(): readonly Pickup[]
  /** How far off its resting place one still coming down is, Y-down; null for
   * one at rest (lib/game/airDrop.ts). */
  descending(id: Pickup['id']): number | null
  /** The drums on their way down, each where it has got to. */
  drumsDown(): readonly PickupBody[]
  /** Every projectile in the physics, flying or lying. */
  projectiles(): readonly FiledProjectile[]
  /** The disguises standing (lib/game/hide.ts). */
  decoys(): readonly Decoy[]
}

/** Whether a pig with its canopy up lands on this pickup: a weapon crate, met
 * with a full kit (0x4775EF..0x477606), and nothing else. A drum at rest is among the
 * map's boxes, and one coming down refuses it, as a body that moves. */
const heldUp = (pig: Pig, pickup: Pickup): boolean =>
  pickup.kind === 'crate' && pickup.skill !== null && pig.carrying.length >= MAX_SLOTS

export function createCanopyBodies(world: CanopyBodiesWorld): (pig: Pig, x: number, z: number) => CanopyBody[] {
  /** The records of the pickup class; the ones that stand as solid boxes are the
   * drums. */
  const pickupBoxes = new Set(world.objects.filter(({ name }) => pickupModelOf(name) !== null).map(({ id }) => id))

  return (pig, x, z) => [
    ...world.obstacles.around(x, z, PIG_HALF[0]).map(
      (box): CanopyBody => ({
        kind: CanopyBodyKind.Object,
        box,
        moving: world.tossed(box.id),
        pickup: pickupBoxes.has(box.id)
      })
    ),
    ...world
      .pigs()
      .filter((other) => other !== pig && !world.out(other))
      .map((other): CanopyBody => ({ kind: CanopyBodyKind.Pig, pig: other, moving: world.inTheAir(other) })),
    ...world.pickups().map((pickup): CanopyBody => {
      const lift = world.descending(pickup.id)
      const { body } = pickup
      return {
        kind: CanopyBodyKind.Pickup,
        id: pickup.id,
        box: lift === null ? body : { ...body, top: body.top + lift, bottom: body.bottom + lift },
        moving: lift !== null,
        held: heldUp(pig, pickup)
      }
    }),
    ...world.drumsDown().map(({ id, at, half }): CanopyBody => {
      const box = { ...filedBox(at, half), id, sloped: false }
      return { kind: CanopyBodyKind.Pickup, id, box, moving: true, held: false }
    }),
    ...world
      .decoys()
      .map((decoy): CanopyBody => ({ kind: CanopyBodyKind.Object, box: decoyBox(decoy), moving: false, pickup: false })),
    ...world.projectiles().map((one): CanopyBody => ({ kind: CanopyBodyKind.Projectile, ...one }))
  ]
}
