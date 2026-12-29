// After the blow: the game stops and shows you what you did.
//
// Knocking something down does not hand the turn straight back. The exe puts
// the game into a WAIT (0x495288, and a second copy of the same at 0x495340)
// and will not move on until every one of these agrees (turns/aftermath.md
// § The wait): no pig is still mad (0x495288); no projectile is still live
// (0x49529b), and that has held for its QUIET FRAMES (0x4952d3); nothing was
// placed on the map this frame (0x4952dd); the sergeant has finished talking,
// in training (0x4952fb); and no pig was left on nothing or pressed deep into
// another body (0x49530b, lib/game/battle/dropAndShove.ts). Only then does it go
// on with the turn (0x495316).
//
// How many is the flag `[game+0x518]`'s to say, read again on every frame
// (0x4952BC): fifteen while it is up, ONE while it is down
// (lib/game/battle/aftermathBeat.ts says when that is). They are counted by one
// frame counter (0x415420) that every objection on that list resets to zero, so
// they are QUIET ones, a beat after the world has settled rather than a beat
// after the blow.
//
// And the camera goes to look. `0x4661a0` walks the pickup list for anything
// flagged "just placed" (`[obj+0x8F]`, set by both placement arms), gives the
// first one to the camera as its subject and asks for **mode 0** — the
// ordinary chase distance, on a crate instead of a pig (0x4661c2). So the
// parachute coming down IS the wait, which is what play remembers.
//
// Pure, in seconds. What counts as busy is the scene's to say.

import { fromExeFrames } from './ballistics'
import type { Pig } from './game'
import type { MapObject } from '../formats/pog'
import type { Point } from './pose'

/**
 * The quiet frames a beat's wait asks for while `[game+0x518]` is up —
 * the "watch the hurt" flag `Game::EndTurn` raises (0x4944b0): the end of a
 * turn, the aftermath of a blow, and the death the turn manager's pass then
 * marks. `n = 15` at 0x4952BC, counted by `0x415420` (turns/aftermath.md).
 */
export const BEAT_QUIET_FRAMES = 15

/**
 * `0x415420(15)` — the quiet the game wants before it hands the turn back:
 * fifteen frames at the battle's step, 0.6 s (`FRAME_SECONDS`, 1/25,
 * `scale/frame-rate.md`, 0x48F02B).
 */
export const SETTLE = fromExeFrames(BEAT_QUIET_FRAMES)

/** `0x415420(1)` — the quiet with `[game+0x518]` down (0x4952BC..0x4952D3): the
 * turn goes on after it, so one battle step of 40 ms is all there is. */
export const SETTLE_KEPT = fromExeFrames(1)

/** A thing the wait's camera follows as it moves, by what it is and its id. */
export type Followed = `crate:${MapObject['id']}` | `pig:${Pig['id']}`

export interface Aftermath {
  /** What the camera is on: where the thing fell, or the crate coming down to
   * replace it. Game space, Y-down. */
  at: Point
  /** Whose place that is, or null for a spot that nothing moves on: the picture
   * is drawn between two steps of the SAME thing and never from one to another
   * (0x49FD12..0x49FD86; renderer three/battle/drawn.ts). */
  on: Followed | null
  /** The pig the crate turn left the chase on, the crate refused
   * (lib/game/crateTurn.ts); null while the camera is anything's to take. */
  keeps: Pig['id'] | null
  /** Seconds of quiet counted so far, the counter `[0x4DE9D4]`. */
  quiet: number
}

export const beginAftermath = (at: Point, on: Followed | null = null): Aftermath => ({
  at: { x: at.x, y: at.y, z: at.z },
  on,
  keeps: null,
  quiet: 0
})

/** Look at something that moves — a crate takes the camera off the thing it
 * replaces. */
export function watchAftermath(aftermath: Aftermath, at: Point, on: Followed): void {
  aftermath.on = on
  aftermath.at.x = at.x
  aftermath.at.y = at.y
  aftermath.at.z = at.z
}

/** What a sum of steps may miss a whole number of frames by. */
const ROUNDING = 1e-9

/**
 * One frame. `busy` is anything the exe's own list would object to, and play
 * named the set: a projectile still in the air, damage still landing, a pig
 * still swimming for the shore, a body still coming apart, the blow's own
 * animation, and the crate all the way down to the ground and through
 * whatever it lands with. Whatever the scene can answer for goes in there.
 * `asked` is the quiet the wait asks for on THIS frame, `SETTLE` or `SETTLE_KEPT`:
 * a flag that goes up mid-wait makes the rest of it longer (0x4952BC). True when
 * the wait is over.
 *
 * There is NO ceiling on this. One was tried — three seconds flat, because a
 * crate that started down through the smoke of the thing it replaced dragged
 * the hold out to four and a half — but that was the interruption's fault
 * rather than the crate's, and with the blow finishing first play wants the
 * descent watched to the end: "нужно ждать пока сундук упадёт на землю", and
 * only then the quiet frames.
 */
export function advanceAftermath(aftermath: Aftermath, delta: number, busy: boolean, asked: number): boolean {
  if (busy) {
    aftermath.quiet = 0
    return false
  }
  aftermath.quiet += delta
  return aftermath.quiet >= asked - ROUNDING
}
