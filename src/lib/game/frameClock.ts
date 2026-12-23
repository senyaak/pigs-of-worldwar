// WHICH OF THE EXE'S FRAMES a flight is in, off its age in seconds.
//
// The battle's own step is finer than a frame (lib/game/engine.ts, `STEP_SECONDS`), so
// whatever happens on a frame asks this one count: the lobs, the two missiles and the
// launch hold of whoever let them go. Two things begun together then end their frames
// together; a frame taken off a running sum drifts a step from one counted.
//
// Pure.

import { FRAME_SECONDS } from './ballistics'

/** How far off a frame's end the battle's clock, or a fuse, may sit and still
 * count as on it: the battle adds sixtieths, which never land exactly on a
 * twenty-fifth. */
export const ON_THE_FRAME = 1e-9

/** How many of the exe's frames a flight of this `age` (seconds) has ended. */
export const framesFlown = (age: number): number => Math.floor(age / FRAME_SECONDS + ON_THE_FRAME)

/** Whether a stretch of a flight, from `at` to `to` seconds of age, begins one of the
 * exe's frames: not one of no length, which is a frame's end looked at again. */
export const beginsFrame = (at: number, to: number): boolean =>
  to - at > ON_THE_FRAME && at / FRAME_SECONDS - framesFlown(at) <= ON_THE_FRAME
