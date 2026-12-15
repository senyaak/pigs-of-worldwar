// What a blast's sweep PUSHES a body with: the exe's force builder, one
// routine for every body the sweep reaches, a pig and a projectile alike
// (0x40A500, read whole in `weapons/fire/blast-push-projectile.md` § The push,
// the disasm repo). What the player sees:
//
// - the push's strength falls off from the burst itself, the whole force at
//   the burst and a quarter at the blast's radius, with no core (`sweepFalloff`);
// - across, it runs along the bearing from the burst to the body;
// - up, it is twice that strength whatever the bearing — a body beside the
//   burst, under it or straight above it is tossed up the same (`blastPush`);
// - all of it over the body's mass.
//
// The caller says which space the offset is measured in and which body's mass
// it is over: a projectile's sweep (lib/game/blastSweep.ts, `sweepPush`); a
// pig's falloff (lib/game/blast.ts, `burst`).
//
// Pure, game space (Y-down), like the rest of lib/game; a push is a distance a
// frame, the exe's own unit.

import type { Point } from './pose'
import type { Velocity } from './tumble'
import type { Sweep } from './blastSweep'

/**
 * The share of its FORCE a blast's sweep pushes a body with, `distance` from
 * the burst to the body's centre: `1 − 3d/4R` over the phantom's radius `R`,
 * the row's +0x04 (`M = F − 3·F·d / 4R`, 0x40A726..0x40A7D5;
 * `weapons/fire/blast-push-projectile.md`). The whole force at the burst
 * itself and a quarter at the radius, with NO core: the damage's 512 of full
 * points (0x48CC33, `blastFalloff` in lib/game/grenade.ts) is not in it.
 */
export const sweepFalloff = (distance: number, radius: Sweep['radius']): number => 1 - (3 * distance) / (4 * radius)

/**
 * The push a blast of `force` and `radius` adds to a body `off` from the burst
 * (body − burst), over the body's `mass`, a distance a frame (0x40A500):
 * `M = F · (1 − 3d/4R)`, across along the bearing from the burst — `off`
 * made a unit line, times `M` — and up by `2M` whatever the bearing: the
 * vertical is replaced, not scaled (0x40A82A..0x40A83A; the bit that would
 * keep the bearing's own vertical is set by nothing). A body on the burst
 * itself has the direction straight up (0x40A5C0..0x40A629) and nothing
 * across. Y-down, so up is −y.
 */
export function blastPush(force: Sweep['force'], radius: Sweep['radius'], off: Point, mass: number): Velocity {
  const d = Math.hypot(off.x, off.y, off.z)
  const strength = force * sweepFalloff(d, radius)
  const across = d === 0 ? 0 : strength / d / mass
  return { vx: off.x * across, vy: (-2 * strength) / mass, vz: off.z * across }
}
