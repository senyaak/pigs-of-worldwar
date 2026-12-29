// One step of ground movement, following the original's walk: `Pig::Walk`
// (0x46AA10), its probe 0x478B80 and `UpdateMovement` (0x46B1E0). Pure: it
// takes a position and a heading, and says where the pig ends up.
//
// A pig walks in a STRAIGHT LINE, and the ground never refuses a step and
// never ends one: the probe passes the landscape at any slope, and
// `UpdateMovement` puts the pig on the ground under the candidate however far
// that is down (0x46B511, written 0x46B52C) — `[exe]` movement/walk-off.md
// § On open ground the walk never leaves the ground. What stops a pig is the
// edge of the world; what makes it leave the ground is walking off an object
// (lib/game/locomotion.ts, lib/game/nothingUnder.ts).
//
//   1. cut the candidate to the world limits, x and z each by itself (0x46B461..0x46B494,
//      0x478D40..0x478D72) — neither left to move, refuse
//   2. otherwise walk what is left; the caller takes the ground height with it
//
// The wall flag does not block either (0x46B3E3..0x46B52C, `movement/walls.md`).
// What keeps a pig from climbing a wall is the slot it walks in there and the
// wedge counter (lib/game/locomotion.ts).

import { fromExeSpeed } from './ballistics'
import { clampToWorld } from './terrain'
import type { WalkGrant } from './walkGrant'

/**
 * What one press of forward ASKS for, in exe units a logic frame.
 *
 * Everything that drives a pig asks for the same fixed 64: the player's
 * input handler (0x492bcc forward, 0x492bdf back), and every AI state that
 * walks (0x46d478, 0x46dda6, 0x46e106). There is no analogue stick and no
 * accelerating gait — the number below is the whole of the walking speed.
 */
export const WALK_REQUEST = 64

/**
 * How fast a pig of this walk GRANT walks, world units per second — the exe's,
 * not a taste.
 *
 * `Pig::Walk` (0x46aa10) turns the request into the per-frame distance that
 * `UpdateMovement` then hands to `TryMove` out of +0x33c:
 *
 *   nDist = request * grant / 16      ; 0x46ad0d, the grant at [pig+0x3bc]
 *   health > 3200 -> as is; > 1280 -> two thirds; below -> a third
 *
 * The grant is the pig's record's (lib/game/walkGrant.ts): a healthy grunt's
 * 13 covers `64 * 13 / 16` = 52 units a frame, a commando's 15 covers 60.
 * Health is absolute, not a fraction: the bands bite at 25 and 10 points
 * whatever the pig started with (lib/game/locomotion.ts, `WOUND_SPEED`).
 * Nothing stands over that distance: the frame's step is the exe's, and so
 * is everything taken off it — the running jump and the fall's 1.5
 * (`movement/walk-speed.md`).
 */
export const walkSpeed = (grant: WalkGrant): number =>
  fromExeSpeed((WALK_REQUEST * grant) / 16)

/**
 * Backwards is exactly half, and it is not the grant that halves it:
 * `Pig::Walk` clamps its argument to -32 (0x46aa1a, again at 0x46aa7e)
 * BEFORE the grant scales it, so the -64 the player asks for arrives as
 * -32 and a grunt backs up at 26 units a frame, a commando at 30.
 */
export const walkBackSpeed = (grant: WalkGrant): number => fromExeSpeed((WALK_BACK_REQUEST * grant) / 16)

/** The most a backward request can ask for: `Pig::Walk` clamps its argument at
 * -32 (`cmp ebx,0FFFFFFE0h` at 0x46aa1a, again at 0x46aa7e). */
export const WALK_BACK_REQUEST = 32

/** How far under the feet a sweep looks for something to stand on before the
 * pig is standing on nothing (exe 0x4BD340, 32.0; lib/game/nothingUnder.ts). */
export const STEP_DOWN = 32

/** A fall keeps this much of the walking speed horizontally
 * (exe `|nDist| * 3 / 2`). */
export const FALL_SPEED_FACTOR = 1.5

/** Less than this left by the cut is nothing: the sine of a half turn is not quite 0. */
const NOTHING_LEFT = 1e-6

export type MoveOutcome =
  /** The world limits ate the whole step — the only refusal there is. */
  | 'limit'
  /** Moved. */
  | 'moved'

export interface MoveResult {
  outcome: MoveOutcome
  x: number
  z: number
}

/**
 * Try to walk `distance` world units from (x, z) along `heading`.
 * `distance` is negative walking backwards, as in the original.
 */
export function step(
  x: number,
  z: number,
  heading: number,
  distance: number,
  /**
   * Whether the line holds this step. The exe's test is compiled in behind one
   * gate: the pig is the acting one and the mode is not 13 (0x478D32,
   * `terrain/boundary.md`). A pig on its way home is neither.
   */
  heldAtLimit: boolean = true
): MoveResult {
  const wantX = x + Math.sin(heading) * distance
  const wantZ = z + Math.cos(heading) * distance
  const { x: toX, z: toZ } = heldAtLimit ? clampToWorld(wantX, wantZ) : { x: wantX, z: wantZ }
  // Neither axis left to move, and only then, is the step refused (0x478DA3..0x478DD2):
  // a step cut on one goes on along the line with the other.
  const cut = toX !== wantX || toZ !== wantZ
  if (cut && Math.abs(toX - x) < NOTHING_LEFT && Math.abs(toZ - z) < NOTHING_LEFT) return { outcome: 'limit', x, z }
  // No drop ends the step: `UpdateMovement`'s probe arm takes a step 500 down
  // like a level one, in the same frame (0x46B3F1..0x46B6B1,
  // `movement/walk-off.md`). And no wall refusal, because the original has
  // none (0x46B3E3..0x46B52C): the pig walks in, crawls in the wall slot and is
  // thrown out by the wedge counter (lib/game/locomotion.ts). The material
  // `0x415590` gives a wall tile is a FLYING pig's: a walking one queues no
  // contact (0x478C12..0x478C24).
  return { outcome: 'moved', x: toX, z: toZ }
}
