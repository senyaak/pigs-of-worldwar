// THE HULL LEANS WITH THE GROUND — a pitch and a roll out of four probes.
//
// `[exe]` objects/vehicle-collision.md § Setting the hull down: `0x49E610`
// measures four points under the hull — the corners of a patch half its size,
// turned a quarter round from its length, riding the hull's own rotation — and
// differences their clearances into a slope along the hull and a slope across
// it. Each slope times 64 (0x4BD588), clamped to ±120 (0x4BD58C, 0x4BD590)
// and cut toward zero (0x4AE390), is that frame's turn in 4096ths of a circle:
// about the hull's z for the slope along it (vtbl+0x30, 0x49E6B0), about its
// x for the slope across it (vtbl+0x28, 0x49E6FB). It returns `a² + b²`.
//
// Because the probes ride with the hull, the slopes are what is LEFT between
// the hull's lean and the ground's, and every call turns part of it away: a
// settle over several frames, never a snap.
//
// When it runs (§ Where it runs):
// - built: four times (0x49E200, the loop at 0x49E207);
// - a frame the hull is driven, once it is set down and before its box is
//   tested again (0x49E808, then 0x49E82A): a solid contact then puts the
//   lean back with the rest of the frame (0x49E7A0, lib/game/drive.ts);
// - every frame after it stops, while `[+0x1A4]` holds, until `a² + b²` is
//   under 1000 (0x49D65A);
// - never for the two flyers, whose per-frame goes elsewhere (0x49A82C).
//
// **How it is kept is the remake's**: a pitch and a roll beside the box's yaw,
// each turn added to its angle, where the exe multiplies its 3×3 by a small
// rotation each time. The two agree on what the player sees — the hull ends
// lying along the ground under its probes, at the same rate — and differ only
// in the order tiny rotations compose.
//
// The ground is the landscape alone. Under a hull that touches a solid object
// the exe measures that object's top instead (0x49E970, the probe sphere);
// the remake undoes every such frame, its lean with it (lib/game/drive.ts), so
// only a hull BUILT on an object would ask, and no shipped one is
// (docs/facts/vehicles/set-down-and-lean.md).
//
// Pure, game space, Y-down.

import { FRAME_SECONDS } from './ballistics'
import { HULL_SHAPES } from './vehicles'
import type { HullShape } from './vehicles'
import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import { cornerProbes } from './hullProbes'
import type { Building } from './indoors'
import type { Obstacle } from './obstacles'

/** `[exe]` 0x4BD588: a turn of 64 4096ths per unit of slope. */
export const LEAN_GAIN = 64

/** `[exe]` 0x4BD58C / 0x4BD590: at most 120 4096ths a frame on each axis. */
export const LEAN_STEP = 120

/** `[exe]` 0x49D65A: the settle after a stop ends once `a² + b²` is under this. */
export const LEAN_SETTLED = 1000

/** `[exe]` 0x49E207: a hull is leaned four times when it is built. */
export const LEAN_AT_BUILD = 4

/**
 * The two vehicle kinds that fly: AIRSHIP1 and PP1 (lib/game/vehicles.ts).
 * Their per-frame never reaches the drive or the settle (0x49A82C), and the
 * build-time lean is for kinds 0..4 alone (0x499E3D).
 */
const FIRST_FLYER = 5

/** Whether this vehicle kind leans with the ground at all. */
export const leansWithGround = (kind: number): boolean => kind < FIRST_FLYER

/**
 * A hull's lean (lib/game/hullFrame.ts, `HullTilt`), and the two flags the exe
 * keeps for it.
 */
export interface HullLean extends HullTilt {
  /** `[exe]` `[+0x1A4]`: set by every frame the drive ran (0x49D5EB), cleared
   * once the settle comes under `LEAN_SETTLED` (0x49D661). */
  settling: boolean
  /** The drive ran in the frame just gone — the exe's motion register
   * `[+0xC0]`, which keeps the settle out of a frame the drive has (0x49D5DA)
   * and is cleared at the frame's end (0x49DF47). */
  drove: boolean
}

/** A hull that has never leaned: what every mount starts as. */
export const levelLean = (): HullLean => ({ pitch: 0, roll: 0, settling: false, drove: false })

/** The ground's height under a point, game Y-down (`TerrainQuery.height`). */
export type Ground = (x: number, z: number) => number

/** Where the hull stands across the ground: its centre and its box's yaw
 * (lib/game/obstacles.ts — the model's +x along `(cos turn, −sin turn)`). */
export type HullFootprint = Pick<Obstacle, 'x' | 'z' | 'turn'>

const clampStep = (turn: number): number => Math.max(-LEAN_STEP, Math.min(LEAN_STEP, turn))

/**
 * **One lean, `0x49E610`.** Turns the hull toward the ground under its four
 * corner probes and answers `a² + b²`, the exe's own return.
 *
 * `frames` is how many of the exe's frames this call stands for: one at the
 * build, and a frame's `delta / FRAME_SECONDS` while the battle runs — the
 * drive's own clock (lib/game/drive.ts), so a hull leans as far per unit
 * driven as the original's. The step is the exe's whole-frame step, clamped
 * and cut toward zero, times that.
 */
export function leanStep(
  lean: HullLean,
  at: HullFootprint,
  shape: HullShape,
  ground: Ground,
  frames: number
): number {
  const { tilt, measured } = leanTo(lean, at, shape, ground, frames)
  lean.pitch = tilt.pitch
  lean.roll = tilt.roll
  return measured
}

/**
 * **The same lean, answered and not taken**: the tilt `0x49E610` would leave
 * the hull at, and its `a² + b²`. A driven frame asks it before it knows
 * whether the frame stands, since the exe tests the box AFTER the lean
 * (lib/game/drive.ts, `DriveWorld.lean`).
 */
export function leanTo(
  lean: HullTilt,
  at: HullFootprint,
  shape: HullShape,
  ground: Ground,
  frames: number
): { tilt: HullTilt; measured: number } {
  const rotate = leanBasis(at.turn, lean)
  // A probe's CLEARANCE: how far it stands above the ground under it. Its
  // height is the hull's centre plus the turned offset, and the centre drops
  // out of every difference below, so only the offset is kept.
  const clear = cornerProbes(shape).map((local) => {
    const p = rotate(local)
    return ground(at.x + p.x, at.z + p.z) - p.y
  })
  const [c1, c2, c3, c4] = clear
  // The slope along the hull's x and across it, over the probes' spacing
  // (0x49E626..0x49E664).
  const along = (c3 + c4 - (c1 + c2)) / (2 * shape.across)
  const across = (c2 + c4 - (c1 + c3)) / (2 * shape.along)
  const a = clampStep(along * LEAN_GAIN)
  const b = clampStep(across * LEAN_GAIN)
  // Each turn closes the gap it measured: ground rising ahead leaves the nose
  // probes LESS clearance, `a` comes out negative and the nose goes up, which
  // is a negative pitch here; ground rising to +z gives a negative `b` and a
  // positive roll. The exe's own signs (−a about z, +b about x) are the same
  // turns in its Y-up space.
  return {
    tilt: { pitch: lean.pitch + Math.trunc(a) * frames, roll: lean.roll - Math.trunc(b) * frames },
    measured: a * a + b * b
  }
}

/** **Built**: four leans, whole frames each (0x49E200). */
export function leanAtBuild(lean: HullLean, at: HullFootprint, shape: HullShape, ground: Ground): void {
  for (let i = 0; i < LEAN_AT_BUILD; i++) leanStep(lean, at, shape, ground, 1)
}

/** Whether this mount is a hull that leans: a vehicle of a ground kind. */
export const leans = (one: Pick<Building, 'mount' | 'kind'>): boolean =>
  one.mount === 'vehicle' && leansWithGround(one.kind)

/** Whether a mount is one of the two flyers, whose per-frame goes to their
 * flight and never to the drive (0x49A81E..0x49A82C): nothing drives it, and it
 * seats nobody (0x49A490's one caller is the drive, 0x49DF50;
 * `objects/airship-boarding.md`). */
export const flies = (one: Pick<Building, 'mount' | 'kind'>): boolean =>
  one.mount === 'vehicle' && !leansWithGround(one.kind)

/** **Every hull on the map as the battle is built**, each leaned four times
 * where it was placed (0x499E3D calls 0x49E200 from the constructor). */
export function leanBuilt(mounts: readonly Building[], ground: Ground): void {
  for (const one of mounts) {
    if (leans(one)) leanAtBuild(one.lean, one.box, HULL_SHAPES[one.kind], ground)
  }
}

/**
 * **A frame the drive ran.** The motion register is up whether or not the move
 * stood (0x49D5DA, 0x49D5EB). The lean itself is the drive's
 * (lib/game/drive.ts): leaned at 0x49E808 and tested with the box at
 * 0x49E82A, it is `tilt` — the new one when the frame stood, the one it
 * began with when something solid undid it (0x49BE25..0x49BEAC).
 */
export function leanDriven(lean: HullLean, tilt: HullTilt): void {
  lean.drove = true
  lean.settling = true
  lean.pitch = tilt.pitch
  lean.roll = tilt.roll
}

/** The lean a driven frame asks for where it was set down (0x49E808), on the
 * drive's own clock: `delta / FRAME_SECONDS` of the exe's frames. */
export const leanDrivenTo = (
  lean: HullTilt,
  at: HullFootprint,
  shape: HullShape,
  ground: Ground,
  delta: number
): HullTilt => leanTo(lean, at, shape, ground, delta / FRAME_SECONDS).tilt

/** Whether `leanSettle` leans this frame: a frame after the drive's, while the
 * settle holds — the frames the exe also sets the hull down on (0x49D5FA,
 * lib/game/hullSetDown.ts). */
export const settlesNow = (lean: Pick<HullLean, 'drove' | 'settling'>): boolean => !lean.drove && lean.settling

/**
 * **Every hull, every frame**: the settle after a stop (0x49D5FA..0x49D716).
 * A frame the drive had is its own and is only cleared here; one after it
 * leans again until the settle comes under `LEAN_SETTLED`.
 */
export function leanSettle(
  lean: HullLean,
  at: HullFootprint,
  shape: HullShape,
  ground: Ground,
  delta: number
): void {
  if (lean.drove) {
    lean.drove = false
    return
  }
  if (!lean.settling) return
  if (leanStep(lean, at, shape, ground, delta / FRAME_SECONDS) < LEAN_SETTLED) lean.settling = false
}
