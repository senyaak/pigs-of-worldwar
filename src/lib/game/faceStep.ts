// THE COMPUTER'S TURN TO FACE — 0x448860, read whole (0x448860..0x448A5C;
// `ai/walk/shot-walk.md` § The shot's walk, `ai/executor-arms.md` § 0x447A50
// for kinds 0x100, 0x400 and 0x10000).
//
// An arm that wants its pig facing something asks this once an exe frame. It
// takes the place of the object it is handed, or of the controller's target
// `[ai+0x3C4]` when handed none (0x44886C..0x4488D8), the bearing to it from
// the pig by 0x44E8E0 (0x4489EF), and the pig's own yaw out of its slot +0x44
// (0x448A08). While the yaw is more than 0x20 off the bearing it answers a
// turn key, 4 or 8, the shorter way round; facing, 0 (0x448A0B..0x448A51).
// The two are compared as they are, with no wrap.
//
// The key is the player's own: its accumulator ramps it as a held key
// (lib/game/actuator.ts, the `face` order). A pig seated in a vehicle has the
// hull's yaw (the seat 0x49A490), and `Pig::Turn` hands the key to the hull
// (0x46AF4C..0x46AF6C), which turns by half of it (lib/game/drive.ts): so in a
// vehicle this turns the hull (`ai/vehicle-driver.md` § It turns the hull).
//
// Pure: a place, a heading and a point in, a key or nothing out.

import { TurnBit } from './stepBack'
import { bearingOf, yawOfHeading } from './targeting'

/** More than this off and the pig turns (`cmp eax, 0x20; jle`, 0x448A1C). */
export const FACE_WITHIN = 0x20

/** Half a turn: which way round is the shorter (0x448A27, 0x448A44). */
const HALF = 0x800

/**
 * **The turn key the shorter way round** for a yaw `off` past the bearing,
 * `yaw − bearing` unwrapped: bit 4 raises the yaw, bit 8 lowers it
 * (0x448A21..0x448A51; the fire's own turn is the same, 0x448BB1).
 */
export const shorterWay = (off: number): TurnBit =>
  (off < 0 && off >= -HALF) || off > HALF ? TurnBit.Left : TurnBit.Right

/** **0x448860's word for one frame**: the turn key while the yaw is more than
 * 0x20 off the bearing, both in 4096ths, else null — facing. */
export function faceStep(yaw: number, bearing: number): TurnBit | null {
  const off = yaw - bearing
  return Math.abs(off) <= FACE_WITHIN ? null : shorterWay(off)
}

/**
 * **0x448860 for a pig at `me` facing `at`**: the bearing 0x44E8E0 from the
 * pig's place to the point's, and the pig's heading as an exe yaw, whole
 * (lib/game/targeting.ts). The brain asks it to know whether its pig faces,
 * and the hands once an exe frame of the `face` order, so the two agree.
 */
export function faceTurn(
  me: { x: number; z: number; heading: number },
  at: { x: number; z: number }
): TurnBit | null {
  const bearing = bearingOf({ x: me.x, y: 0, z: me.z }, { x: at.x, y: 0, z: at.z }).yaw
  return faceStep(yawOfHeading(me.heading), bearing)
}
