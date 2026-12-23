// A thrown thing's flight in the exe's own frames.
//
// The physics steps every body once a frame (`FRAME_SECONDS`): it moves the
// place by the velocity the frame began with (0x410EAD), then adds the force —
// plain gravity for a projectile (0x410F12) — and takes 5% off the spin
// (0x4147D0); the contacts are found and answered after that
// (0x4166A0: the step, then the hit walk 0x410C90). The battle's own step is
// finer (`STEP_SECONDS`), so a lob flies each frame's straight line in pieces
// (`driftLob`) and takes the rest at the frame's end (`endLobFrame`).
//
// Its place is not its body's centre. A grenade's collider is a sphere of 64
// (lib/game/projectileCollider.ts), and the ground seats its centre `LOB_LIFT`
// above the ground under it (lib/game/sphereGround.ts); the lob's `y` is kept
// that far under the centre — on flat ground, the ground itself — which is
// where it is tested against water. It is drawn (three/lobSeat.ts), shadowed
// (lib/game/shadow.ts) and burst (lib/game/burstPoint.ts) on the centre.
//
// Pure, game space (Y-down), units a second.

import { FRAME_SECONDS, PLAIN_GRAVITY } from './ballistics'
import { dragSpin } from './contactResponse'
import type { Lobbed } from './grenade'
import type { Point } from './pose'
import { liftCentre, touchGround } from './sphereGround'
import type { SphereTouch } from './sphereGround'
import type { TerrainQuery } from './terrain'

/** How far off a frame's end the battle's clock, or a fuse, may sit and still
 * count as on it: the battle adds sixtieths, which never land exactly on a
 * twenty-fifth. */
const ON_THE_FRAME = 1e-9

/** How many of the exe's frames a lob of this `age` (seconds) has ended. */
export const framesFlown = (age: number): number => Math.floor(age / FRAME_SECONDS + ON_THE_FRAME)

/** Whether a stretch of a flight, from `at` to `to` seconds of age, begins one of the
 * exe's frames: not one of no length, which is a frame's end looked at again. */
export const beginsFrame = (at: number, to: number): boolean =>
  to - at > ON_THE_FRAME && at / FRAME_SECONDS - framesFlown(at) <= ON_THE_FRAME

/** How far under its centre a sphere of `radius` keeps a lob's place: the
 * lift seats the centre the radius less one above the ground
 * (0x40ABFF..0x40AC2B, `movement/heightfield-sphere.md`). */
export const lobLift = (radius: number): number => radius - 1

/**
 * Part of a frame: along the frame's straight line for `seconds`, the fuse
 * running down with it. What a fuse run out does waits for the frame's end
 * (`fuseOut`).
 */
export function driftLob(shot: Lobbed, seconds: number): void {
  shot.x += shot.vx * seconds
  shot.y += shot.vy * seconds
  shot.z += shot.vz * seconds
  shot.fuse -= seconds
}

/**
 * Whether the fuse has run out, asked at a frame's end, after its contacts:
 * the exe's world step runs the physics, the lift out of the ground among it,
 * and only then the updates that count the fuse and burst it
 * (`weapons/fire/grenade-centre.md` § Against the last drawn frame, 0x4A8945
 * before 0x4A895A). So one lying on the ground goes off with its centre
 * seated, never sunk by the frame's fall.
 */
export const fuseOut = (shot: Lobbed): boolean => shot.fuse <= ON_THE_FRAME

/** A frame's end, before its contacts: a frame of plain gravity into the
 * velocity (0x410F12) — none while its body has no gravity in its force list,
 * as a landed ROLLER's has not (lib/game/rollerGravity.ts;
 * `movement/physics.md`) — and the spin drag (0x41483C..0x414883). */
export function endLobFrame(shot: Lobbed): void {
  if (!shot.weightless) shot.vy += PLAIN_GRAVITY * FRAME_SECONDS
  shot.spin = dragSpin(shot.spin)
}

/** The centre of a lob whose collider is a sphere of `radius`. */
export const lobCentre = (shot: Point, radius: number): Point => ({
  x: shot.x,
  y: shot.y - lobLift(radius),
  z: shot.z
})

/**
 * The ground against a lob's sphere at a frame's end: its centre lifted
 * straight up onto the ground if it has sunk into it — so the lob's place is
 * moved in `y` only — and then where the ground touches it, or null.
 */
export function groundLob(shot: Lobbed, query: TerrainQuery, radius: number): SphereTouch | null {
  const centre = liftCentre(query, lobCentre(shot, radius), radius)
  shot.y = centre.y + lobLift(radius)
  return touchGround(query, centre, radius)
}
