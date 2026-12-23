// A thrown pig's SPIN about its own vertical axis.
//
// Play: "Летящая свинья вроде ещё крутится вокруг своей оси." The exe agrees
// (`movement/flight-spin.md`): one dword on the pig, `[pig+0x220]`, a rate in
// 4096ths of a turn a frame. A blast's sweep adds to it (0x40A3EB..0x40A414),
// the flying arm of the pig's update adds it to the yaw every frame
// (0x46EACA), every contact in flight halves it (0x47725C, 0x4776DF), and the
// settle that ends the flight zeroes it (0x471600). Nothing else writes it, so
// a blade's, a bullet's or a wall's throw gives none. A corpse takes a blast's as
// the living do and shows it when it next flies (lib/game/corpses.ts, `keepSpin`).
//
// This file is the arithmetic; the flight carries the number
// (`LocomotionState.spin`, lib/game/locomotion.ts) and the blast hands it out
// (lib/game/blast.ts).
//
// Pure. Game space and seconds like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'

/** A whole turn in the exe's angle units: the yaw is kept `& 0xFFF`. */
export const SPIN_UNITS = 4096

/** A spin: whole 4096ths of a turn a frame, signed, the exe's `[pig+0x220]`. */
export type Spin = number

/**
 * The spin a blast's push gives a pig, signed, in 4096ths of a turn a frame.
 *
 * `push` is the sweep's push before the direction, `FORCE × falloff / mass`
 * in exe units a frame (lib/game/blast.ts `flingSpeed` is the same number
 * converted), and `along` the line from the burst to the body.
 *
 * The exe's velocity add is `(dir.x·M, 2M, dir.z·M) / mass` — the vertical
 * REPLACED by twice the push, whatever the direction (0x40A82A..0x40A83A,
 * `weapons/fire/phantom-sweep.md`), with `dir` the unit line and straight up
 * at zero distance. The spin is twice the truncated length of that add
 * (0x40A3CF..0x40A3D6, 0x40A3F4..0x40A414), and a coin picks its sign: the
 * low bit of a roll, clear taking it away and set adding it (0x40A3EB).
 * `coin` is a roll of the battle's own stream in [0, 1); its lower half is
 * the clear bit.
 */
export function blastSpin(push: number, along: { x: number; y: number; z: number }, coin: number): Spin {
  const span = Math.hypot(along.x, along.y, along.z)
  const dirX = span > 0 ? along.x / span : 0
  const dirZ = span > 0 ? along.z / span : 0
  const size = 2 * Math.trunc(push * Math.hypot(dirX, 2, dirZ))
  return coin < 0.5 ? -size : size
}

/**
 * A contact in flight HALVES the spin, rounding toward zero, at both contact
 * sites (0x47724B..0x47725C for the landscape, 0x4776D2..0x4776DF for an
 * object), so 1 and −1 both become 0.
 */
export const halveSpin = (spin: Spin): Spin => (spin / 2) | 0

/** How far a spin turns the pig in `delta` seconds, in radians: the exe adds it
 * to the yaw once a frame (0x46EACA). */
export const spinTurn = (spin: Spin, delta: number): number =>
  ((spin * 2 * Math.PI) / SPIN_UNITS) * (delta / FRAME_SECONDS)
