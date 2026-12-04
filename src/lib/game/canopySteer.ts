// THE PAD STEERS A LET-GO JETPACK PILOT DOWN UNDER ITS CANOPY.
//
// Read whole in `weapons/jetpack-let-go.md` (the disasm repo), the arm of the
// input call of modes 11 and 13 for the acting pig holding no shot and under a
// canopy (0x494945..0x495191). Each frame it drifts the pilot sideways by the
// pad, relative to the way the pig faces, and writes the move straight into
// the body's x and z — no velocity, and nothing here turns the pig. The canopy
// still falls at its own pace (lib/game/parachute.ts). What the player sees:
//
// - UP alone drifts it 8 forward, DOWN alone 8 back, LEFT alone 8 to its left
//   and RIGHT alone 8 to its right; both keys of a pair together move nothing
//   on that axis (0x49495D..0x494962, 0x494B11..0x494B18);
// - with no walk key down, the stick does it instead, up to 7 a frame
//   (a byte halved, 0x4947FB..0x494833, then divided by 8, 0x494D21..0x494D30);
// - and the pilot stays inside ±12288 (0x4950C2..0x495187).
//
// Pure: the pad and a place in, a place out.

import type { Intent } from './controls'
import type { StickBytes } from './stick'
import { yawOfHeading } from './targeting'
import { along } from './targetView'
import { WORLD_LIMIT } from './terrain'

/** What one key moves the pilot a frame: the `push 8` before each of the four
 * key arms' 0x44E620 (0x49499B, 0x494A73, 0x494B49, 0x494C43). */
export const CANOPY_KEY_STEP = 8

/** The exe's quarter and half turn, in its 4096ths. */
const QUARTER = 0x400
const HALF = 0x800

/** What the player's hands are on, as the canopy reads them each frame. */
export interface CanopyInput {
  /** The walk keys' axes as the steering set hands them over
   * (lib/game/controls.ts): `walk` +1 is UP (bit 1), −1 DOWN (bit 2); `turn`
   * −1 is LEFT (bit 4), +1 RIGHT (bit 8). A pair held together is 0. */
  walk: Intent['walk']
  turn: Intent['turn']
  /** Whether any walk key is down, a cancelling pair included — the input
   * word's bits 0xF, which keep the stick out (0x494CD9). */
  walkKeys: Intent['walkKeys']
  /** This pass's stick bytes, `[game+0x444]` (lib/game/stick.ts). */
  stick: StickBytes
}

/** Hands off: what a fresh canopy starts from. */
export const CANOPY_STILL: CanopyInput = { walk: 0, turn: 0, walkKeys: false, stick: [0, 0, 0, 0] }

/** A whole-number distance along an exe angle, by the exe's own polar helper
 * 0x44E620 (each axis truncated off its tables). */
const step = (d: number, yaw: number): { x: number; z: number } => along(d, yaw & 0xfff)

/** `x / 8` toward zero — the `cdq; and edx, 7; add; sar 3` at 0x494D24..0x494D30. */
const eighth = (v: number): number => Math.trunc(v / 8)

/**
 * The moves one frame of the pad makes, in order: forward or back first, then
 * to a side (0x494952..0x494C45 for the keys, 0x494CE6..0x49507D for the stick).
 * `heading` is the pig's own; each move is a whole-number step off its exe yaw.
 */
export function canopyMoves(input: CanopyInput, heading: number): { x: number; z: number }[] {
  const yaw = yawOfHeading(heading)
  const moves: { x: number; z: number }[] = []
  if (input.walkKeys) {
    if (input.walk > 0) moves.push(step(CANOPY_KEY_STEP, yaw))
    else if (input.walk < 0) moves.push(step(CANOPY_KEY_STEP, yaw - HALF))
    if (input.turn < 0) moves.push(step(CANOPY_KEY_STEP, yaw + QUARTER))
    else if (input.turn > 0) moves.push(step(CANOPY_KEY_STEP, yaw - QUARTER))
    return moves
  }
  // The handler's halves: X/2 and −(Y/2), each toward zero (0x4947FB..0x494833).
  const forward = -Math.trunc(input.stick[1] / 2)
  const right = Math.trunc(input.stick[0] / 2)
  if (forward > 0) moves.push(step(eighth(forward), yaw))
  else if (forward < 0) moves.push(step(eighth(-forward), yaw - HALF))
  if (right < 0) moves.push(step(eighth(-right), yaw + QUARTER))
  else if (right > 0) moves.push(step(eighth(right), yaw - QUARTER))
  return moves
}

/**
 * Where one frame of the pad puts a pilot at `at`: each move added to the
 * position cut to a whole number (0x4AE390 before each add), and the box of
 * ±12288 once anything moved (0x495080..0x495187).
 */
export function steerCanopy(at: { x: number; z: number }, input: CanopyInput, heading: number): { x: number; z: number } {
  const moves = canopyMoves(input, heading)
  if (moves.length === 0) return { x: at.x, z: at.z }
  let { x, z } = at
  for (const move of moves) {
    x = Math.trunc(x) + move.x
    z = Math.trunc(z) + move.z
  }
  return {
    x: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, x)),
    z: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, z))
  }
}
