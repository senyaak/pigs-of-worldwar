// THE STICK DOWN THE SIGHTS — what the rifle cam and the barrel cam make of a
// joystick's two bytes, one exe frame at a time (`frontend/analog-input.md`
// § The readers, axis by axis, and § The rifle and barrel cams' size; the
// sights handler 0x495690, its arm for camera modes 0x0E and 0x11, 0x495B29).
//
// The arm runs the walk keys first and the stick after them, and only on a
// frame no walk key is down (0x495E7A). Each axis is the same rule:
//
// - THIS pass's half picks the side — Y halved and negated for the aim
//   (0x495E87), X halved for the turn (0x496019); a half of 0 leaves that
//   axis alone;
// - LAST pass's half picks the size — `[game+0x44C]`, the bytes one pass
//   late (0x4956E0..0x49570B). Up to 0x20 either way the accumulator is set
//   to it over 16, toward zero: 0, 1 or 2. Past 0x20 the accumulator ramps
//   by 1 a pass to 16, the keys' own ramp (lib/game/aim.ts, `SIGHT_TOP`). The
//   line is not even: a plus half ramps only past 0x20 (`jg`, 0x495E9D,
//   0x496116), a minus half already at −0x20 (`jle`, 0x495F5D, 0x496034);
// - for 11 SNIPER RIFLE and 64 BINOCULARS the step is scaled by what is left
//   of the zoom, `(0x1000 − zoom) × step` over 0x1000 toward zero, and never
//   under 1 — even when the accumulator is 0 (0x495EF3..0x495F2B,
//   0x49609A..0x4960CB).
//
// So the first pass of a push moves nothing, last pass's byte being 0 — save
// under the zoom, whose floor is 1. A small push creeps one or two a pass, a
// push past half-way speeds up as a held key does.
//
// The two accumulators are the keys' own, `[game+0x300]` for the aim and
// `[game+0x304]` for the turn: a key writes them (0x495B5A, 0x495DB8) and
// the stick's ramp goes on from what is there.
//
// Pure: numbers in, numbers out.

import type { StickByte, StickBytes } from './stick'
import { SIGHT_TOP } from './aim'

/** Every reader halves a byte toward zero first (`cdq; sub; sar 1`,
 * 0x495699..0x4956FF). */
const half = (byte: StickByte): number => Math.trunc(byte / 2)

/** `di` = 0x20 from 0x495E5F: up to it, last pass's half sets the step;
 * past it, the ramp. */
export const STICK_SPAN = 0x20

/** The zoom's full measure: what is left of it scales the step
 * (0x495EF3..0x495F17). */
const ZOOM_WHOLE = 0x1000

/** The arm's two accumulators, `[game+0x300]` (the aim) and `[game+0x304]`
 * (the turn), shared with the walk keys. */
export interface ScopeRamps {
  aim: number
  turn: number
}

/** What one pass of the stick hands on: the aim to `ChangeAimAngle`
 * (0x496014), positive up, and the turn to the pig's slot +0x20 (0x496089,
 * 0x496102, 0x496167, 0x4961B5, 0x4961F9), positive right — each in
 * 4096ths of a turn. */
export interface ScopeStep {
  aim: number
  turn: number
}

/**
 * The size of one axis's step: last pass's half up to 0x20 on the side now
 * pushed sets the accumulator to it over 16, toward zero (`and edx, 0xf;
 * sar 4`: 0x495E9F..0x495EAB, 0x495F5F..0x495F6D, 0x496036..0x496044,
 * 0x496118..0x496124); past it the accumulator ramps by 1 to 16
 * (0x495EB3..0x495EC6, 0x495F75..0x495F88, 0x49604C..0x49605F,
 * 0x49612C..0x49613F). The answer is the accumulator, taken on the side
 * pushed: negative only when the stick has swung across since last pass.
 */
function sized(ramp: number, side: number, last: number): number {
  if (side > 0) return last > STICK_SPAN ? Math.min(ramp + 1, SIGHT_TOP) : Math.trunc(last / 16)
  return last <= -STICK_SPAN ? Math.min(ramp + 1, SIGHT_TOP) : -Math.trunc(last / 16)
}

/** The zoom's scaling of a step, toward zero, never under 1
 * (0x495EF3..0x495F2B and its three siblings). */
const zoomed = (ramp: number, zoom: number): number => {
  const scaled = Math.trunc(((ZOOM_WHOLE - zoom) * ramp) / ZOOM_WHOLE)
  return scaled < 1 ? 1 : scaled
}

/**
 * One pass of the stick down the rifle or barrel cam. `now` and `last` are
 * this pass's bytes and last pass's (`[game+0x444]`, `[game+0x44C]`);
 * `zoom` the sniper's zoom when 11 or 64 is in hand, else null; `ramps` the
 * accumulators, written as the arm writes them. The caller asks only on a
 * frame no walk key is down (0x495E7A).
 *
 * Down the sights the stick is a flight stick, as the walk keys are there:
 * forward points the weapon DOWN (the aim gets minus the step, 0x495EDC..
 * 0x495EEE, as FORWARD's 0x495B83..0x495B95), right turns right.
 */
export function scopeStick(
  ramps: ScopeRamps,
  now: StickBytes,
  last: StickBytes,
  zoom: number | null
): ScopeStep {
  const step = { aim: 0, turn: 0 }
  const scale = (ramp: number): number => (zoom === null ? ramp : zoomed(ramp, zoom))
  // The aim: Y halved and negated (0x4956AF..0x4956C3, 0x4956F0..0x49570B).
  const up = -half(now[1])
  if (up !== 0) {
    ramps.aim = sized(ramps.aim, up, -half(last[1]))
    step.aim = up > 0 ? -scale(ramps.aim) : scale(ramps.aim)
  }
  // The turn: X halved (0x495699..0x4956AB, 0x4956E0..0x4956EC).
  const right = half(now[0])
  if (right !== 0) {
    ramps.turn = sized(ramps.turn, right, half(last[0]))
    step.turn = right > 0 ? scale(ramps.turn) : -scale(ramps.turn)
  }
  return step
}
