// A DRUM TOUCHED UNDER ITS PARACHUTE, by a pig or a vehicle: it is thrown, and it rings.
//
// `[exe]` `objects/vehicle-touch.md` § Under its parachute (the disasm repo). The first
// touch of a pickup since it was sent down ends its canopy whoever makes it
// (0x4665B1..0x466649; lib/game/airDrop.ts). A crate is then handed over or goes up, and a
// drum is tossed instead (0x466747..0x46677D): 128 a frame, 45° up, a whole random turn of
// bearing off the battle's stream, SET over the speed it came down at, with `I_METAL` at
// 40/100. Then it is as on the ground: a pig does nothing more to it, and a vehicle blows it
// up (0x46690D..0x46691B; lib/game/battle/hullCrates.ts).
//
// A pig WALKING HOME takes a point off it first (0x47752F): its own arm runs ahead of the
// drum's (0x4A8B4C, 0x4A8B5D), and the throw that arm gives, 64 a frame away from the pig,
// is written over by the drum's (`movement/walk-contacts.md`).
//
// `[gap]` Where the DRUM's own step makes the touch the two arms run the other way round,
// and it flies off at the pig's 64. Here every touch is taken for the pig's: #1589.
//
// Pure, game space (Y-down).

import { HOME_THROW_DAMAGE } from './battle/homeThrow'
import type { MapObject } from '../formats/pog'
import { isDrum } from './crateBlast'
import type { Emit } from './events'
import type { PickupModel } from './pickupModel'
import type { Rand } from './random'
import { ANGLE_UNITS } from './targeting'
import { flingVelocity } from './tumble'
import type { PickupBody, WokenCrates } from './wokenCrates'

/** How hard: 0x80 units a frame (0x466747..0x46676E). */
export const DRUM_TOSS_SPEED = 0x80

export interface DrumTossWorld {
  /** Which pickup on the map this is, or null for one no longer there. */
  model(id: MapObject['id']): PickupModel | null
  /** Whether nothing has touched it since it was sent down, `[crate+0x84]`. */
  parachuting(id: MapObject['id']): boolean
  /** Something has touched it (lib/game/scenery.ts, `touched`). */
  touched(id: MapObject['id']): void
  /** It is hit for this much, in 128ths (lib/game/pickupDamage.ts). */
  hit(id: MapObject['id'], amount: number): void
  wokenCrates(): Pick<WokenCrates, 'wake' | 'launch'>
  /** Its body where it now is. */
  bodyOf(id: MapObject['id']): PickupBody | null
  /** The battle's stream as the exe's `rand()`. */
  rand: Rand
}

/** The first touch of this drum on its way down, `home` a pig's walking home. Whether it was
 * that, and the drum is now tossed: false for anything else, which is left as it is. */
export function tossDrum(id: MapObject['id'], home: boolean, world: DrumTossWorld, emit: Emit): boolean {
  const model = world.model(id)
  if (model === null || !isDrum(model) || !world.parachuting(id)) return false
  if (home) world.hit(id, HOME_THROW_DAMAGE)
  world.touched(id)
  const woken = world.wokenCrates()
  // The canopy, the puff and the thud come with the wake (lib/game/crateWorld.ts, `woke`).
  woken.wake(id)
  const bearing = ((world.rand() & (ANGLE_UNITS - 1)) * 2 * Math.PI) / ANGLE_UNITS
  woken.launch(id, flingVelocity(DRUM_TOSS_SPEED, bearing))
  const body = world.bodyOf(id)
  if (body === null) throw new Error(`the drum ${id} is tossed and has no body`)
  const { x, y, z } = body.at
  emit({ kind: 'drumTossed', id, at: { x, y, z } })
  return true
}
