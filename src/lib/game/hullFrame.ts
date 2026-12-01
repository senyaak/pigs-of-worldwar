// THE HULL'S ROTATION — its yaw and its lean, as one turn of its own frame.
//
// `[exe]` objects/vehicle-collision.md § The box turns with the hull: the
// drive's yaw (0x4A8430 → 0x4A847E) and the two leans (0x4A83EE, 0x4A850E)
// all write the one 3×3 at `[body+0x20]`, and everything that asks where a
// part of the hull is takes it through that matrix: the ground probes
// (0x49E4D4, lib/game/hullProbes.ts), the box swept against the world
// (0x40275E, 0x404290, 0x40851E, 0x40E786; lib/game/hullBody.ts), the art.
//
// The remake keeps the three angles apart — the box's yaw, a pitch and a roll
// (lib/game/hullLean.ts says why) — and this is the one place they are
// composed back into a turn.
//
// Pure, game space, Y-down.

import type { HullPoint } from './hullProbes'

/** The 4096ths of a circle a lean is counted in, the yaw's own unit (0x417D20). */
const CIRCLE = 4096

/**
 * A hull's lean, in 4096ths of a circle, in game space (Y-down), about the
 * hull's own z and x after its yaw: a NEGATIVE pitch lifts the nose (the
 * model's +x), a POSITIVE roll lifts its +z side (`leanBasis`).
 */
export interface HullTilt {
  pitch: number
  roll: number
}

const radians = (units: number): number => (units / CIRCLE) * 2 * Math.PI

/**
 * **The hull's rotation**, `Ry(turn) · Rz(pitch) · Rx(roll)` in game space:
 * where a point of the hull's own frame ends up. The yaw is the box's, which
 * sends the model's +x to `(cos turn, 0, −sin turn)`; the renderer composes the
 * same three in the same order (three/mountArt.ts).
 */
export function leanBasis(turn: number, lean: HullTilt): (local: HullPoint) => HullPoint {
  const cy = Math.cos(turn)
  const sy = Math.sin(turn)
  const cp = Math.cos(radians(lean.pitch))
  const sp = Math.sin(radians(lean.pitch))
  const cr = Math.cos(radians(lean.roll))
  const sr = Math.sin(radians(lean.roll))
  return ({ x, y, z }) => {
    // Roll about x…
    const y1 = y * cr - z * sr
    const z1 = y * sr + z * cr
    // …pitch about z…
    const x2 = x * cp - y1 * sp
    const y2 = x * sp + y1 * cp
    // …and the yaw about the vertical.
    return { x: x2 * cy + z1 * sy, y: y2, z: -x2 * sy + z1 * cy }
  }
}
