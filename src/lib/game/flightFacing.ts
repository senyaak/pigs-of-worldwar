// Which way a flying projectile is TURNED — the two angles the exe's update
// hands the body's rotation each frame it moves, by the exe's rule. Pure: the
// renderer turns them into a mesh's pose (three/noseAlong.ts).
//
// The exe measures the frame's move in whole units: the position cut to an
// integer, less the one it saved last frame (0x436163, 0x4362C1). This takes
// the remake's float movement, so a cut angle can differ from the exe's by
// that rounding — a fraction of a degree at a rocket's speed.
//
// `[exe]` `weapons/fire/projectile-pose.md` (the disasm repo). A row whose
// +0x26 is 1 — every kind but the grenades, the mines and the charges
// (lib/game/projectilePose.ts, `TURNS_TO_FLIGHT`) —
// has its body's 3×3 rewritten by the update every frame it moved
// (0x4361F2..0x436297): from the frame's movement it takes
// `yaw = atan2(dz, dx)` and `tilt = atan2(flat, up)`, each times −2048/π
// (the double at 0x4BC458) and cut to whole 4096ths (0x4AE390), and hands
// them to slot +0x48 (0x4A95A0) as `Ry(yaw) · Rz(tilt)`. A straight-up
// movement is (0, 0), straight down (0, 0x800) (0x43620A..0x43621E). One that
// did not move is left as it was (0x4361DF).
//
// The exe's world is y-UP and the remake's game space is y-down
// (docs/facts/space-and-scale.md), so "up" here is −dy.

/** The exe's angle units: 4096 to the turn. */
const TURN = 4096
/** 0x4BC458: radians to 4096ths, NEGATED — both angles come out turned back.
 * The exe's own double, a hair short of 2048/π, so a level flight's tilt cuts
 * to 1023 rather than 1024. */
const TO_UNITS = -651.8986287636712
/** Half a turn, the straight-down tilt (0x436219). */
const HALF = TURN / 2

/** Cut toward zero, as the exe's float-to-int does (0x4AE390) — and never −0. */
const whole = (value: number): number => Math.trunc(value) || 0

/** The two angles, whole 4096ths, the exe's signs: the body is turned by
 * `Ry(yaw) · Rz(tilt)` in the exe's y-up world. */
export interface FlightFacing {
  yaw: number
  tilt: number
}

/**
 * The angles a projectile that moved by (dx, dy, dz) — game space, y down —
 * is turned to, or null when it did not move and keeps its pose.
 */
export function flightFacing(dx: number, dy: number, dz: number): FlightFacing | null {
  if (dx === 0 && dy === 0 && dz === 0) return null
  const up = -dy
  if (dx === 0 && dz === 0) return { yaw: 0, tilt: up >= 0 ? 0 : HALF }
  return {
    yaw: whole(Math.atan2(dz, dx) * TO_UNITS),
    tilt: whole(Math.atan2(Math.hypot(dx, dz), up) * TO_UNITS)
  }
}

/** 4096ths to radians, as the rotation builders take them (0x4BD760 · 0x4BD764 = π/2048). */
export const facingRadians = (units: number): number => (units * Math.PI) / (TURN / 2)
