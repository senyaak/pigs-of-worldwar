// A PICKUP GOES UP, whatever set it off: a round, a blast, its own fuse, a vehicle's
// box, the edge of the map.
//
// `[exe]` 0x465200, `objects/vehicle-touch.md` § The crate's blast (the disasm repo). It
// is off the awake list and out of the physics before its blast is made (0x46528F), so
// its own blast never finds it; then it is gone, and its script command runs
// (lib/game/scenery.ts, `burst`). For a touch, a round and a blast its canopy, if it is
// under one, goes as at any touch (0x4665B1). A fuse's end is no touch and goes straight
// to the blast (0x46515A): no puff, no thud, and the canopy is left hanging
// (lib/game/airDrop.ts, `burntOut`).
//
// In a death match it is reset instead, once its blast is made (0x46482E;
// lib/game/scenery.ts, `comeBack`).
//
// Glue over the modules that own each of those.

import type { MapObject } from '../formats/pog'
import type { AirDrops } from './airDrop'
import type { PickupModel } from './pickupModel'
import type { Point } from './pose'
import type { Scenery } from './scenery'
import type { PickupBody, WokenCrates } from './wokenCrates'

export interface BlowParts {
  scenery: Pick<Scenery, 'burst' | 'comeBack' | 'pickupModel' | 'touched'>
  airDrops: Pick<AirDrops, 'burntOut' | 'taken' | 'touched'>
  wokenCrates: () => Pick<WokenCrates, 'forget'>
  /** Its body where it now is, on its way down included. */
  bodyOf(id: MapObject['id']): PickupBody | null
  /** Its blast, or its cloud (lib/game/crateBlast.ts, `blowCrate`). */
  blast(model: PickupModel, at: Point): void
}

/** What sets one off. */
export enum BlowCause {
  Touch = 'touch',
  Fuse = 'fuse'
}

export function blowPickup(
  id: MapObject['id'],
  cause: BlowCause,
  { scenery, airDrops, wokenCrates, bodyOf, blast }: BlowParts
): void {
  const model = scenery.pickupModel(id)
  const body = bodyOf(id)
  if (model === null || body === null) throw new Error(`the pickup ${id} goes up and is not on the map`)
  const { x, y, z } = body.at
  if (cause === BlowCause.Fuse) airDrops.burntOut(id)
  else {
    scenery.touched(id)
    airDrops.touched(id)
    airDrops.taken(id)
  }
  wokenCrates().forget(id)
  scenery.burst(id)
  blast(model, { x, y, z })
  scenery.comeBack(id)
}
