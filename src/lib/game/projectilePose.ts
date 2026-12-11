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
// (`static-contact-response.md`; senyaak/pigs-of-worldwar#392). A third
// writer is the landing of a LAID charge, which sets the 3×3 back to none
// (`lobPose` below).

import type { Lobbed } from './grenade'
import { yawOfHeading } from './targeting'

/** The exe's angles are kept to one turn of 4096ths by `& 0xFFF`
 * (0x43234D, 0x432369). */
const ONE_TURN = 0xfff

/** The table at 0x4C2030 has a row for each kind 0..54
 * (`weapons/fire/projectile-pose.md`, `projectile-pose.py`). */
const KINDS = 55

/** The rows whose +0x26 is 0: the grenades (kinds 24..33 and 37), the mines
 * and the charges (38..41, 52, 53). They fly in their birth pose. */
const KEEPS_BIRTH_POSE: ReadonlySet<number> = new Set([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 38, 39, 40, 41, 52, 53])

/**
 * The rows whose +0x26 is 1, by kind: turned to their movement every frame
 * they move (`weapons/fire/projectile-pose.md` § Which rows carry it; the
 * reader 0x4361F2 compares it with 1 at 0x436201). The byte is row +0x26 of
 * the table at 0x4C2030, 40 bytes a kind, copied to the projectile by the
 * constructor (0x432000). `projectile-pose.py` measured it over all 55 rows:
 * 0 on the grenades, mines and charges (`KEEPS_BIRTH_POSE`) and 1 on every
 * other kind of 0..54 — the bullets, the darts, the rockets and missiles, the
 * shells and the bombs, the jetpack's pack (47) — and only ever 0 or 1.
 */
export const TURNS_TO_FLIGHT: ReadonlySet<number> = new Set(
  Array.from({ length: KINDS }, (_, kind) => kind).filter((kind) => !KEEPS_BIRTH_POSE.has(kind))
)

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

/** No turn at all: slot +0x48 handed (0, 0, 0). */
const UNTURNED: BirthPose = { pitch: 0, yaw: 0 }

/**
 * The pose a lob's model wears NOW: the one it was born in — except a laid
 * charge that has come down, which the landing turned back to none. The
 * ground's arm and a body's both call slot +0x48 with (0, 0, 0) as they still
 * it (0x437FBD; 0x4384DF; `weapons/laid-charge-rest.md` § It stops dead), so
 * it lies level and turned the same way on the map whichever way its layer
 * faced; in the air it wears the layer's yaw at a pitch of 0 (0x432371).
 * Nothing turns it after that: one an explosion throws flies and lands
 * level (`Lobbed.unturned`, set by lib/game/lobs.ts `layDown`).
 */
export const lobPose = (shot: Pick<Lobbed, 'aim' | 'heading' | 'unturned'>): BirthPose =>
  shot.unturned ? UNTURNED : birthPose(shot.aim, shot.heading)
