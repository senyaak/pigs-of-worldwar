// MODES 15 AND 16, the hurt pig watched: how long the camera stays on a pig the
// turn's end found dying, or left under twenty points, before the game goes on.
//
// The pass 0x497760 that found the pig stamps the clock — `[game+0x4A8]` for a
// dying one (0x4977F0), `[game+0x4B0]` for a hurt one (0x49785C) — and goes to
// mode 15 (0x4977FC) or 16 (0x497868). Both arms (0x491908..0x4919BA,
// 0x4919DD..0x491A6C; `turns/mode-machine.md` § Modes 15 and 16 in the disasm
// repo) measure the hundredths since that stamp against `[game+0x4A4]` or
// `[game+0x4AC]`, both 298 (`turns/notes.md` § The start-of-turn timeout): up
// to HALF of it, 149, nothing ends the watch (0x49195E, 0x491A2F); past that
// any input but the pause bit does (0x491966..0x491972, 0x491A37..0x491A43);
// with none it runs past the whole 298 (0x491974, 0x491A45).
//
// Then the watched pig decides, on that step: mode 15 goes on to mode 14's wait
// only once its pig is dead and gone, state 8 (0x49198A..0x4919B0); mode 16
// runs the pass again once the pig's line is done (0x491A5B, 0x491A67). With
// the pig not done the arm stays, and the next step asks it all again: a key
// counts on the step it is down, not after (`cutHurtWatch`).
//
// The computer's side answers both arms with a key every frame — its 0x2000,
// or its toggled FIRE when it holds a plan (`frontend/battle-input-bits.md`
// § The readers that take any key; `ai/late-drop.md`) — so on its turn the
// watch is over as soon as the half is.
//
// The beat that holds the battle while it runs is
// lib/game/battle/hurtWatch.ts; this is the watch's own clock.
//
// Pure, like the rest of lib/game.

import type { PigId } from './events'

/** The whole watch, with no key: `[game+0x4A4]` and `[game+0x4AC]`, both
 * 0x12A = 298 hundredths. */
export const HURT_WATCH_SECONDS = 0x12a / 100

/** …and how much of it no key can cut: half of it, `sar eax, 1` (0x491A2D),
 * 149 hundredths. */
export const HURT_WATCH_FLOOR_SECONDS = (0x12a >> 1) / 100

export interface HurtWatch {
  /** The pig the pass found: `[game+0x500]` (0x497771). */
  readonly pig: PigId
  /** Mode 15, a dying pig watched until it is gone; else mode 16, a hurt
   * one. */
  readonly dying: boolean
  /** Seconds since the pass stamped the clock. */
  seconds: number
  /** A key came past the floor since the last step. */
  cut: boolean
}

/** Mode 16: the pass found a pig left under twenty points (0x497868). */
export const watchHurt = (pig: PigId): HurtWatch => ({ pig, dying: false, seconds: 0, cut: false })

/** Mode 15: the pass found a corpse and marked it for its dying (0x4977FC). */
export const watchDying = (pig: PigId): HurtWatch => ({ pig, dying: true, seconds: 0, cut: false })

/** Any key: true when it counts — past the floor (0x49195E, 0x491A2F) — and
 * the watch is over on the next step. */
export const cutHurtWatch = (watch: HurtWatch): boolean => {
  if (watch.seconds <= HURT_WATCH_FLOOR_SECONDS) return false
  watch.cut = true
  return true
}

/**
 * One step of the watch; true on the step it ends: over — cut, or run out
 * (0x491974, 0x491A45) — with its pig `done` on that step. The key is that
 * step's own and is spent by it, so a key while the pig is not done yet ends
 * nothing.
 */
export const hurtWatchOver = (watch: HurtWatch, delta: number, done: boolean): boolean => {
  watch.seconds += delta
  const over = watch.cut || watch.seconds > HURT_WATCH_SECONDS
  watch.cut = false
  return over && done
}
