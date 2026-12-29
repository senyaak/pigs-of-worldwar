// A PIG'S OWN WEAPON FIRED FROM A SEAT — 17 MEDIC DART and 33 MEDICINE BALL out
// of a vehicle, the two the computer's medic takes up in one. Not the mount's
// gun: that is lib/game/barrel.ts.
//
// `[exe]` `weapons/heal-from-vehicle.md` § `Pig::Shoot` from a vehicle: the round
// leaves the hidden pig's hand, as it does on foot, and the hidden pig stands at
// the hull's middle and faces the hull's way (0x49A5F2..0x49A652). It leaves at the
// pig's OWN aim (0x47ACB0, 0x47B24E; lib/game/ownAim.ts), which is not the barrel's
// angle: taking the weapon up in a seat lifts the barrel to 45° and leaves the pig's
// own where it was (0x4691B1..0x469250). So a round the computer aimed with the
// barrel leaves under it: a defect of the exe, built as it is
// (docs/facts/exe-fixes.md).
//
// Nothing takes the hull out of the physics for it, so the round can meet the hull
// it is born in: the ball in lib/game/lobs.ts (`meetSeat`), the dart as any round
// meets a box its frame began inside of (lib/game/frameWay.ts).
//
// Pure, game space (Y-down).

import type { Mounted } from './barrel'
import type { Pig } from './game'
import type { Obstacle } from './obstacles'
import type { Point } from './pose'
import { aboutY, turn } from './quaternion'
import { PIG_HEADING_OFFSET } from './skeleton'
import { SKILL } from './skills'

/** A place off a seated pig's body, in the pig's own frame. */
interface Reach {
  /** The way the pig faces. */
  forward: number
  /** Toward the arm of bone 5, the model's +z. */
  side: number
  up: number
}

/**
 * Where the hidden pig's hand puts each round, off the middle of the hull.
 *
 * Not asked of the pose, for a seated pig wears no pose of its own to ask: it is
 * always the same whole frame of the same clip (`weapons/heal-from-vehicle.md` §
 * The round and its own hull, measured off `pig.hir` and `MCAP.MAD` by
 * `weapons/heal-from-vehicle.py`):
 *
 * - the ball at frame 13 of clip 19, whose event 65 throws it before the pose
 *   moves on (0x47337F, then 0x46E422), by row 2 of 0x4D0EE0 (0x47A128);
 * - the dart at frame 0 of clip 28, which the turn's opening gives the pig
 *   (0x4725BE..0x4725D0), by row 0xF (0x47A0DC). In the turn it got in, it wears the
 *   door's last frame, which is the same place but 50.4 to the side: `[gap]`, 8
 *   units not told apart.
 */
export const SEAT_HAND: Readonly<Partial<Record<number, Reach>>> = {
  [SKILL.MEDIC_DART]: { forward: 143.56, side: 58.43, up: -192.52 },
  [SKILL.MEDICINE_BALL]: { forward: -34.9, side: 69.46, up: 160.32 }
}

/**
 * The shot of a pig whose body is at `seat` (lib/game/indoors.ts, `seatedAt`), or
 * null for a skill no seat's hand fires. The place is cut to whole numbers, toward
 * zero, as 0x440FB0 cuts it (0x44106E, 0x441081, 0x441091): the dart's is a half
 * under the bottom of a tank, so the cut is what puts it in the hull or under it.
 */
export function seatShot(pig: Pig, seat: Point, carrier: Obstacle['id'], skill: number, aim: number): Mounted | null {
  const hand = SEAT_HAND[skill]
  if (hand === undefined) return null
  // The model faces +x and is turned as the scene turns a pig's art
  // (lib/game/skeleton.ts, `jointToWorld`).
  const off = turn(aboutY(pig.heading + PIG_HEADING_OFFSET), { x: hand.forward, y: 0, z: hand.side })
  return {
    // Y counts down, so up is a smaller y.
    from: { x: Math.trunc(seat.x + off.x), y: Math.trunc(seat.y - hand.up), z: Math.trunc(seat.z + off.z) },
    heading: pig.heading,
    aim,
    carrier
  }
}
