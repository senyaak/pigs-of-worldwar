// A PIG'S OWN WEAPON FIRED FROM A SEAT — 17 MEDIC DART and 33 MEDICINE BALL out
// of a vehicle, the two the computer's medic takes up in one. Not the mount's
// gun: that is lib/game/barrel.ts.
//
// `[exe]` `weapons/heal-from-vehicle.md` § `Pig::Shoot` from a vehicle: the round
// leaves the hidden pig's hand, as it does on foot, and the hidden pig stands at
// the hull's middle and faces the hull's way (0x49A5F2..0x49A652). It leaves at the
// pig's OWN aim, `[pig+0x304]` (0x47ACB0, 0x47B24E), which is not the barrel's
// angle: taking the weapon up in a seat lifts the barrel by 0x200 and leaves the
// pig's own where it was (0x4691B1..0x469250), and from there the pitch keys move
// both by the same change (0x46A821, 0x46A8B6), each inside its own limits.
//
// So a round the computer aimed with the barrel leaves 45° under it: a defect of
// the exe, built as it is (docs/facts/exe-fixes.md).
//
// Pure, game space (Y-down).

import { AIM_LIMIT } from './aim'
import type { Mounted } from './barrel'
import { muzzleOffset } from './bullets'
import type { Pig } from './game'
import type { Obstacle } from './obstacles'
import { HAND_BONE } from './pose'
import type { Point, Pose } from './pose'

export interface SeatAim {
  /**
   * One frame of the acting pig: `handed` is what the sights handed the aim
   * (lib/game/sights.ts, `handed`), kept only of a pig in a seat.
   */
  advance(pig: Pig, seated: boolean, handed: number): void
  /** The pig's own aim in its seat, 4096ths, positive up. */
  of(pig: Pig): number
}

/**
 * The own aim of every pig in a seat.
 *
 * It is 0 as the computer's pig gets in: its request for the door puts the weapon
 * in hand away on foot first (0x49064F), which levels the aim (0x4691A5). Nothing
 * inside sets it but the pitch keys, so it is kept from turn to turn until the
 * pig gets out.
 */
export function createSeatAim(): SeatAim {
  const aims = new Map<Pig['id'], number>()
  const of = (pig: Pig): number => aims.get(pig.id) ?? 0
  return {
    of,
    advance(pig, seated, handed) {
      if (!seated) aims.delete(pig.id)
      // ±0x3FF, the pig's own limits (0x46A82F..0x46A846).
      else if (handed !== 0) aims.set(pig.id, Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, of(pig) + handed)))
    }
  }
}

/** The thrown family's row of 0x4D0EE0, row 2, off the hand bone
 * (`weapons/shoot.md` § the points, 0x47A128): where the MEDICINE BALL leaves. */
const THROWN_FROM: Point = { x: 0, y: 0, z: 100 }

/**
 * The shot of a pig whose body is at `seat` (lib/game/indoors.ts, `seatedAt`),
 * from its weapon's row in its hand's space. `pig.position` keeps the pig's own
 * height, its soles', so the posed point is moved to a pig whose BODY is at the
 * seat. Null when the pig has no posed hand to ask.
 */
export function seatShot(
  pose: Pose,
  pig: Pig,
  seat: Point,
  carrier: Obstacle['id'],
  skill: number,
  aim: number
): Mounted | null {
  const hand = pose.boneToWorld(pig, HAND_BONE, muzzleOffset(skill) ?? THROWN_FROM)
  if (hand === null) return null
  const soles = seat.y + pig.body.footOffset
  return {
    from: {
      x: hand.x - pig.position.x + seat.x,
      y: hand.y - pig.position.y + soles,
      z: hand.z - pig.position.z + seat.z
    },
    heading: pig.heading,
    aim,
    carrier
  }
}
