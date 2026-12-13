// Whether a pig's box, put 32 lower than its feet, meets the GROUND: the
// landscape half of the sweep the walk's one fall turns on.
//
// `[exe]` movement/walk-off.md § The walk's one fall: `TryMove`'s step down
// sweeps the box moved to the candidate, 32 lower (0x47956F, 32.0 at
// 0x4BD340); nothing met is its return of 2 (0x4795B2 → 0x479683), the walk's
// only fall. The walk reaches `TryMove` only with an object in the way or the
// feet up, so on open ground this is never asked (§ On open ground the walk
// never leaves the ground). 0x47D800's second sweep is the same box 32 lower
// (0x47D9A1, § Thrown afterwards).
//
// The box is a pig's: half-extents 80, 160, 80, never turned (the box class
// 0x4BC070, `movement/pig-ground-step.md`; read again at 0x47D8A1,
// `turns/drop-and-shove.md`). The landscape is met when one of its corners has
// the ground under it at or above it, both whole (0x40E80C) — `groundBox`, the
// heightfield's own test. Its bottom face lies at the pig's feet (`GetGroundY`,
// the ground under the centre + 160, 0x47988B..0x47989C), so on a plane the
// uphill corners always touch: only ground falling away under every side —
// off the edge of an object, or a crest — leaves all four bottom corners more
// than 32 over it.
//
// Pure, game space, Y-down.

import { groundBox } from './boxGround'
import type { GroundUnder } from './boxGround'
import { STEP_DOWN } from './movement'
import { toExeY } from './terrain'

/** A pig's box, half-extents in the exe's units: 80 across, 160 tall, 80 deep
 * (0x4BC070, `movement/pig-ground-step.md`; 0x47D8A1, `turns/drop-and-shove.md`). */
export const PIG_BOX_HALF: readonly [number, number, number] = [80, 160, 80]

/** The exe's 32 a sweep looks lower (0x4BD340), in its own units. */
const SWEEP_LOWER = toExeY(STEP_DOWN)

const UNTURNED = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
] as const

/**
 * Whether the pig's box at (x, z), its feet at `footY` and then put 32 lower,
 * meets the landscape: a corner with the ground under it at or above it.
 */
export function groundWithin(ground: GroundUnder, x: number, z: number, footY: number): boolean {
  // The box lives in the exe's space, heights doubled, Y-down (lib/game/boxGround.ts).
  const bottom = toExeY(footY) + SWEEP_LOWER
  const box = { centre: { x, y: bottom - PIG_BOX_HALF[1], z }, axes: UNTURNED, half: PIG_BOX_HALF }
  return groundBox(box, ground, false) !== null
}
