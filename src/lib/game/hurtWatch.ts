// MODE 16, the hurt pig watched: how long the camera stays on a pig the turn's
// end left under twenty points before the pass looks for the next one.
//
// The pass 0x497760 that found the pig stamps the clock `[game+0x4B0]`
// (0x49785C) and goes to mode 16 (0x497868). Mode 16's arm
// (0x4919DD..0x491A6C, `turns/mode-machine.md` § Modes 15 and 16 in the disasm
// repo) measures the hundredths since that stamp against `[game+0x4AC]`, 298
// (`turns/notes.md` § The start-of-turn timeout): up to HALF of it, 149, nothing
// ends the watch (0x491A2F); past that any input but the pause bit does
// (0x491A37..0x491A43); with none it runs past the whole 298 (0x491A45). Then
// it runs the pass again (0x491A67), once the pig's line is done (0x491A5B).
//
// The computer's side answers mode 16 with a key every frame — its 0x2000, or
// its toggled FIRE when it holds a plan (`frontend/battle-input-bits.md`
// § The readers that take any key; `ai/late-drop.md`) — so on its turn the
// watch is over as soon as the half is.
//
// The beat that holds the battle while it runs is
// lib/game/battle/hurtWatch.ts; this is the watch's own clock.
//
// Pure, like the rest of lib/game.

import type { PigId } from './events'

/** The whole watch, with no key: `[game+0x4AC]`, 0x12A = 298 hundredths. */
export const HURT_WATCH_SECONDS = 0x12a / 100

/** …and how much of it no key can cut: half of it, `sar eax, 1` (0x491A2D),
 * 149 hundredths. */
export const HURT_WATCH_FLOOR_SECONDS = (0x12a >> 1) / 100

export interface HurtWatch {
  /** The pig the pass found: `[game+0x500]` (0x497771). */
  readonly pig: PigId
  /** Seconds since the pass stamped the clock. */
  seconds: number
  /** A key came past the floor. */
  cut: boolean
}

export const watchHurt = (pig: PigId): HurtWatch => ({ pig, seconds: 0, cut: false })

/** Any key: true when it counts — past the floor (0x491A2F) — and the watch is
 * to end. */
export const cutHurtWatch = (watch: HurtWatch): boolean => {
  if (watch.seconds <= HURT_WATCH_FLOOR_SECONDS) return false
  watch.cut = true
  return true
}

/** One step of the watch; true on the step it is over, cut or run out
 * (0x491A45). */
export const hurtWatchOver = (watch: HurtWatch, delta: number): boolean => {
  watch.seconds += delta
  return watch.cut || watch.seconds > HURT_WATCH_SECONDS
}
