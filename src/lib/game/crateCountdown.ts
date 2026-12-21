// THE COUNTDOWN CRATE: a crate or a medal a map command 7 or 8 makes waits,
// hidden, for fifty frames of its own, then switches itself on and comes down.
//
// The three makers of the move-to-objective arms (0x4A7A0D, 0x4A7B6D,
// 0x4A7C55; `script/move-to-objective.md`) hand the pickup constructor 0x32 for
// its sixth argument, the count `[pickup+0x8D]` (0x46420A, 0x464221), and 0 for
// the "just placed" byte, so the crate turn never takes it
// (lib/game/crateTurn.ts). A count not 0 is enough for the constructor's
// hold-back test (0x4644A9): the pickup is put 0xA00 higher, out of the
// physics and not drawn (0x46450D..0x464559), as a made crate waiting for the
// crate turn is.
//
// Its own per-frame update counts it (0x4648B0, run by the world step in every
// mode; `weapons/fire/empty-hand-camera.md`, the row for 0x464BBD): while the
// count is above 0 it raises `[0x537FC0]`, the flag every wait holds on
// (0x464B87), and takes one off (0x464B94). On the frame it reaches 0 the update
// switches the pickup on with 0x466010 (0x464BA4) — drawn, under a new canopy,
// the plane's drone — and it comes down from where it waited. The same frame
// it points the camera at it (0x464BB0..0x464BBD), which is
// senyaak/pigs-of-worldwar#1185's and not built here.
//
// Pure, in seconds: the battle's step counts the frames (`fromExeFrames`).

import type { MapObject } from '../formats/pog'
import { fromExeFrames } from './ballistics'

/** A pickup's id: a made one's, past every map record's. */
type PickupId = MapObject['id']

/** The count the arrival's makers pass: `push 0x32` before each of the three
 * calls of 0x464150 (0x4A7A0D, 0x4A7B6D, 0x4A7C55). */
export const ARRIVAL_COUNT_FRAMES = 0x32

/** …in seconds at the battle's step: 50 frames of 40 ms. */
export const ARRIVAL_COUNT = fromExeFrames(ARRIVAL_COUNT_FRAMES)

/** What a sum of steps may fall short of a whole count by in floating point. */
const COUNT_SLACK = 1e-9

/** The made pickups still counting, in the order made. */
export interface CrateCountdown {
  /** A maker has just built this one with a count of `seconds`. */
  hold(id: PickupId, seconds: number): void
  /** Whether this one is still counting, hidden and out of the world. */
  held(id: PickupId): boolean
  /** Whether any is: the update's `[0x537FC0]`, raised on every frame of a
   * count, the one it ends on included (0x464B87). */
  counting(): boolean
  /** One step of every count; the ones that reached 0 on it, in order — each
   * is switched on (0x464BA4) and counts no more. */
  update(delta: number): PickupId[]
}

export function createCrateCountdown(): CrateCountdown {
  const left = new Map<PickupId, number>()
  return {
    hold: (id, seconds) => {
      left.set(id, seconds)
    },
    held: (id) => left.has(id),
    counting: () => left.size > 0,
    update(delta) {
      const done: PickupId[] = []
      for (const [id, seconds] of left) {
        const now = seconds - delta
        if (now > COUNT_SLACK) {
          left.set(id, now)
          continue
        }
        left.delete(id)
        done.push(id)
      }
      return done
    }
  }
}
