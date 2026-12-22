// How WINDED a pig is: the exe's `[pig+0x1b8]` (`movement/walk-speed.md`, "The
// wound", and `weapons/fire/blast-fatigue-retraction.md`, which lists every
// instruction that touches it).
//
// Its legs move it once a frame, in the pig's own update, for every pig:
//
// - `Pig::Walk` raises one bit of the movement byte `[pig+0x318]` for the step it
//   asked for — water, the wall slot, forward or back (0x46adfe..0x46af18) — and
//   the next update hands the byte to `Pig::UpdateMovement`, which adds 1 for
//   forward, 2 for the wall slot or the water and nothing for back
//   (0x46b22f..0x46b289);
// - the wounded run cycles, clips 1 and 2, add 1 more to the forward step's: on
//   the frame one is picked (0x46C4DA, 0x46C4F3) or, on every later one, where
//   its cursor moves (0x46C5C6), never both (0x46C533). It goes with the clip
//   that is worn and not with the health (lib/game/locomotion.ts, `runCycle`);
// - a byte with no bit up, a pig nobody walked, takes 1 off instead (0x46d563 for
//   the acting pig, 0x46d73b for the rest). A pig in the air is never walked
//   (`Pig::Walk` returns on state 5, 0x46aa32), so it drains too.
//
// `Pig::Update` then clamps it to 0..300 (0x46dcb2..0x46dccf), and a hard landing
// adds 60 (lib/game/landing.ts). At 250 the idle picker stands the pig in clip 29
// (0x472210, `anim/idle.md`), as it does for ten points or under.
//
// The blows add to it as they land:
//
// - a blast, twice the damage its arm of `Pig::OnHit` deals, in 128ths of a
//   point, right after `TakeDamage` (0x477C54; `blowExertion` below,
//   lib/game/blast.ts);
// - a round's direct hit, `Pig::HitByProjectile`, twice the damage it deals
//   the same way, on the first hit (0x47883E) and on a later pellet that pays
//   (0x4788B5; lib/game/bullets.ts);
// - the melee, its weapon's knockback, 75 to 200 (0x478621; lib/game/melee.ts,
//   lib/game/strikes.ts).
//
// And the key-frame events: 22, the heave, adds 50 (0x473C0F,
// lib/game/heave.ts); 36, the celebrations' whoop, adds 8 behind its gate and
// roll (0x474243, 0x4741BA..0x4741E5; lib/game/clipNoises.ts).
//
// Pure: pigs in, their counters out.

import { FRAME_SECONDS } from './ballistics'
import type { Pig } from './game'
import { isDead, woundBand } from './health'
import { DAMAGE_UNIT } from './projectile'

/** The bit `Pig::Walk` raised this frame, as `UpdateMovement` reads it. */
export enum Effort {
  /** No bit: nobody walked the pig. */
  Still = 'still',
  /** Bit 1, the forward step, in the sound run cycle. */
  Forward = 'forward',
  /** Bit 1 in a wounded run cycle, clip 1 or 2, which adds one of its own. */
  Limping = 'limping',
  /** Bit 2, the backward step. */
  Back = 'back',
  /** Bit 0x10, the wall slot, or bit 0x20, the water: the two that add 2. */
  Hard = 'hard'
}

/** What a frame of each does to the counter. */
export const EXERTION_PER_FRAME: Readonly<Record<Effort, number>> = {
  // exe: weapons/fire/blast-fatigue-retraction.md, 0x46d563 / 0x46d73b — one off a frame.
  [Effort.Still]: -1,
  // exe: movement/walk-speed.md, 0x46b254 — one on, for bit 1.
  [Effort.Forward]: 1,
  // exe: movement/walk-speed.md, 0x46b254 and 0x46c4da / 0x46c4f3 or 0x46c5c6 — the
  // forward bit's one, and the wounded cycle's: its pick's or its cursor's.
  [Effort.Limping]: 2,
  // exe: 0x46b257 — bit 2 takes its step and skips the write at 0x46b289.
  [Effort.Back]: 0,
  // exe: 0x46b287 — two on (set at 0x46b23d), for bits 0x10 and 0x20.
  [Effort.Hard]: 2
}

/** The counter's own clamp, 0..300 (0x46dcb8). */
export const EXERTION_MAX = 300

/** The idle picker's test 9: 250 and up (0x47221d, `anim/idle.md`). */
export const WINDED_AT = 250

/** Add to the counter, held inside its clamp. */
export const exert = (pig: Pig, amount: number): void => {
  pig.exertion = Math.min(EXERTION_MAX, Math.max(0, pig.exertion + amount))
}

/** What a blow of `points` adds: twice the damage, counted in the 128ths
 * `TakeDamage` is handed (`lea eax,[edi+edi]` beside the write at 0x477C64 for a
 * blast; `shl eax,1` at 0x478855 and 0x4788C5 for a round). A blow of a point
 * gives 256, past the winded 250; two points or more meet the clamp's 300. */
export const blowExertion = (points: number): number => 2 * points * DAMAGE_UNIT

/** Whether the pig stands winded: clip 29, the same stand ten points buys. */
export const winded = (pig: Pig): boolean => pig.exertion >= WINDED_AT

/** The idle picker's tests 8 and 9 together — ten points or under, or winded
 * (0x472210): whether an unarmed pig stands in clip 29 rather than its
 * ordinary stand. */
export const standsWounded = (pig: Pig): boolean => woundBand(pig.health) === 2 || winded(pig)

/**
 * One frame of every living pig's legs. `effortOf` answers the bit raised for
 * a pig since the last call and lowers it, the way the update spends the
 * movement byte; a pig nothing is walking answers `Still`.
 */
export function tireAll(pigs: readonly Pig[], effortOf: (pig: Pig) => Effort, delta: number): void {
  for (const pig of pigs) {
    if (isDead(pig)) continue
    exert(pig, (EXERTION_PER_FRAME[effortOf(pig)] * delta) / FRAME_SECONDS)
  }
}
