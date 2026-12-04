// Which way a flying projectile's MODEL is turned, by the exe's rule: the pose
// its constructor gives it, and whether its row turns it to each frame's
// movement after that. Pure: the renderer poses a mesh from these
// (three/lobPose.ts).
//
// `[exe]` `weapons/fire/projectile-pose.md` (the disasm repo). The draw places
// the model by the body's own 3×3 (0x45E1FA..0x45E246), and two things write
// that 3×3 for a projectile in flight:
//
// - **at birth**, the constructor 0x431F00 turns EVERY projectile to
//   `Rx(pitch) · Ry(yaw)` of the aim it was handed — slot +0x48, 0x4A95A0,
//   called at 0x432371 with the pitch `& 0xFFF` (0x43234D) and the yaw
//   `& 0xFFF` (0x432369), and 0 for the third angle;
// - **every frame it moves**, a row whose +0x26 is 1 is turned again to the
//   frame's movement (0x4361F2..0x436297; lib/game/flightFacing.ts). A row
//   whose +0x26 is 0 keeps the birth pose: nothing else writes a flying
//   shot's 3×3 (§ Nothing else writes).
//
// A contact's spin turning it after that is the physics', not this
// (`static-contact-response.md`; senyaak/pigs-of-worldwar#392).

import { yawOfHeading } from './targeting'

/** The exe's angles are kept to one turn of 4096ths by `& 0xFFF`
 * (0x43234D, 0x432369). */
const ONE_TURN = 0xfff

/**
 * The rows whose +0x26 is 1, by kind: turned to their movement every frame
 * they move (`weapons/fire/projectile-pose.md`, the reader 0x4361F2).
 *
 * - **10**, the BAZOOKA's rocket (byte 0x4C21E6);
 * - **34**, the GUIDED MISSILE (0x4C25A6), and **35**, the HOMING MISSILE
 *   (0x4C25CE);
 * - **42**, the MORTAR's shell (0x4C26E6);
 * - **46**, the 15 ROCKET's round (0x4C2786).
 *
 * 0 on every grenade (rows 24..33 and 37) and every mine and charge (38..41,
 * 52, 53) — `weapons/mines.md` § +0x26 — so those fly in their birth pose.
 * The lobs' other rows — the airbursts' kinds 0 and 1, the airship's bomb 2,
 * the mortar's sub-shell 11 and the tank's 48, 49 and 51 — are not read for
 * this byte yet, and fly in their birth pose here until they are.
 */
export const TURNS_TO_FLIGHT: ReadonlySet<number> = new Set([10, 34, 35, 42, 46])

/** Whether a row of this kind is turned to its movement every frame it moves. */
export const turnsToFlight = (kind: number): boolean => TURNS_TO_FLIGHT.has(kind)

/** The two angles the constructor turns a projectile by, 4096ths: the body's
 * 3×3 is `Rx(pitch) · Ry(yaw)` in the exe's y-up world (0x432371). */
export interface BirthPose {
  pitch: number
  yaw: number
}

/**
 * The pose a projectile is born in, off the aim it was thrown at (4096ths, up
 * positive — lib/game/aim.ts) and the heading it left on (radians, this
 * engine's): both kept to one turn, as the constructor keeps them.
 */
export const birthPose = (aim: number, heading: number): BirthPose => ({
  pitch: aim & ONE_TURN,
  yaw: yawOfHeading(heading)
})
