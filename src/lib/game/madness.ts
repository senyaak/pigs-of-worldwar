// MADNESS — a timer on the pig, and the run it sets going once the canister
// that set it is finished.
//
// The exe's status word is `[pig+0x3A4]` and the madness is its bit 4, with a
// timer of its own beside it, `[pig+0x3AE]`, and a RELEASED byte,
// `[pig+0x3B0]`. The read is `weapons/gas.md` § MADNESS in the disasm repo:
//
// - the 0x5F cloud's touch (0x477A25) ORs the bit in and writes the timer
//   **250** on every touch (0x477B09), so each cloud that catches the pig
//   rewinds it. That is the only writer that raises the timer;
// - the timer counts only while the pig is released (0x46D214), and the one
//   writer of released is 0x437600, which sets it on EVERY pig on the list
//   (0x437616) and hands each pig with a running timer to the camera, the last
//   one holding it (0x49EC20). Its callers are the end of a madness canister:
//   the pop (0x432D0E) and the sinking (0x437D70). So a pig caught while the
//   canister still flies only twitches in place; the run starts at the pop;
// - released, the pig update counts it down a frame at a time and at zero
//   takes the bit off and clears released (0x46D218..0x46D23D);
// - any damage above zero cuts it to 25 frames at most (`Pig::TakeDamage`,
//   0x467BE1), whatever the cause, so water and gunfire end it early;
// - `Pig::Heal`'s tail zeroes the status word and the timers beside it
//   (0x4680A6), and the end-of-turn pass 0x467EC0 zeroes the timer and
//   released (0x467EDE), so an uncaught pig's released does not outlive the
//   turn.
//
// The bit is never up without the timer: the touch sets both, and the only
// clearings either take both or come after the wait has already seen the
// timer out (lib/game/battle/waits.ts). So `mad` here is the timer.
//
// What a mad pig DOES each frame is lib/game/madRun.ts. Per-pig state lives
// out of the Pig type, the way the poison's and the freeze's do.
//
// Pure, like the rest of lib/game.

import type { Emit, PigId } from './events'
import type { Pig } from './game'

/** The touch's timer, frames: `[pig+0x3AE] = 250` (0x477B09). Ten seconds at
 * the battle's 25 a second (`FRAME_SECONDS`, lib/game/ballistics.ts). */
export const MAD_FRAMES = 250

/** What any damage above zero leaves of it, frames at most (0x467BE1). */
export const SOBER_FRAMES = 25

export interface Madness {
  /** A cloud's touch: the bit on and the timer rewound to 250 (0x477B09).
   * Only a fresh one is announced. */
  afflict(pig: Pig): void
  /**
   * The canister is finished — popped or sunk: 0x437600, released on every pig
   * of `pigs`. Answers the pig the camera is handed, the last of them with a
   * running timer, or null when none has one.
   */
  release(pigs: readonly Pig[]): Pig | null
  /** The pig the last release handed the camera, or null. */
  camera(): PigId | null
  /** Damage above zero landed on this pig: what is left is 25 frames at most
   * (0x467BE1). */
  hurt(pig: PigId, amount: number): void
  /** Take it off — the tail of `Pig::Heal` (0x4680A6), through the `healed`
   * event. Silent, like the poison's cure. */
  cure(pig: PigId): void
  /** The end-of-turn pass over every pig (0x467EC0, 0x467EDE): timer and
   * released zeroed. */
  settle(): void
  /** Whether the timer is up — bit 4 with it. */
  mad(pig: Pig): boolean
  /** …and whether the pig has been released, so the timer counts and it runs. */
  loose(pig: Pig): boolean
  /** One frame of the pig update's countdown (0x46D214..0x46D23D): a released
   * pig's timer down by one. True on the frame it runs out. */
  countDown(pig: Pig): boolean
  /** Drop the lot — a new battle. */
  clear(): void
}

export function createMadness(emit: Emit): Madness {
  /** `[pig+0x3AE]` by pig id, frames; absent is 0. */
  const timers = new Map<PigId, number>()
  /** `[pig+0x3B0]`: who is released. */
  const released = new Set<PigId>()
  let camera: PigId | null = null

  return {
    afflict(pig) {
      const fresh = !timers.has(pig.id)
      timers.set(pig.id, MAD_FRAMES)
      if (fresh) emit({ kind: 'maddened', pig: pig.id })
    },
    release(pigs) {
      let held: Pig | null = null
      for (const pig of pigs) {
        released.add(pig.id)
        if (timers.has(pig.id)) held = pig
      }
      if (held !== null) camera = held.id
      return held
    },
    camera: () => camera,
    hurt(pig, amount) {
      if (amount <= 0) return
      const left = timers.get(pig)
      if (left !== undefined && left > SOBER_FRAMES) timers.set(pig, SOBER_FRAMES)
    },
    cure(pig) {
      timers.delete(pig)
      released.delete(pig)
    },
    settle() {
      timers.clear()
      released.clear()
      camera = null
    },
    mad: (pig) => timers.has(pig.id),
    loose: (pig) => timers.has(pig.id) && released.has(pig.id),
    countDown(pig) {
      const left = timers.get(pig.id)
      if (left === undefined || !released.has(pig.id)) return false
      if (left > 1) {
        timers.set(pig.id, left - 1)
        return false
      }
      timers.delete(pig.id)
      released.delete(pig.id)
      return true
    },
    clear() {
      timers.clear()
      released.clear()
      camera = null
    }
  }
}
