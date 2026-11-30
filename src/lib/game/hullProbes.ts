// THE FIVE GROUND PROBES UNDER A HULL — where it measures the ground.
//
// `[exe]` objects/vehicle-collision.md § The contact gather: the probe loop
// (0x49E378..0x49E4D4) halves `[+0x190]`, `[+0x194]`, `[+0x198]` and, for each
// (sx, sz) of the table at 0x4D94F8 — (0,0) (−1,−1) (−1,1) (1,−1) (1,1) —
// puts a probe at (half.x·sx, −half.y, half.z·sz) through the hull's rotation.
// `[+0x190]` is the extent the collider puts ACROSS the hull and `[+0x198]`
// the one along it, so the patch is turned a quarter round from the ellipsoid:
// a TANK's corners stand 96 ahead and behind and 176 to each side. −half.y is
// BELOW the centre in the exe's Y-up space, which is +half.y here.
//
// The lean differences the four corners (lib/game/hullLean.ts); the set-down
// takes all five (lib/game/hullSetDown.ts).
//
// Pure, game space, Y-down.

import type { HullShape } from './hullBody'

/** A point in the hull's own frame, before its rotation. */
export interface HullPoint {
  x: number
  y: number
  z: number
}

/** The probe table at 0x4D94F8, in the exe's order: the centre, then the four
 * corners (−,−) (−,+) (+,−) (+,+). */
const PROBE_SIGNS: readonly (readonly [number, number])[] = [
  [0, 0],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
]

/** All five probes of this kind, in the hull's own frame, in the exe's order. */
export const hullProbes = (shape: HullShape): HullPoint[] =>
  PROBE_SIGNS.map(([sx, sz]) => ({ x: (sx * shape.across) / 2, y: shape.up / 2, z: (sz * shape.along) / 2 }))

/** …and the four corners alone, the ones the lean differences (0x49E626). */
export const cornerProbes = (shape: HullShape): HullPoint[] => hullProbes(shape).slice(1)
