// ONE FRAME'S STEP OF A WALK, taken in the engine's smaller ones.
//
// The exe settles a pig's step once a frame of 40 ms (`scale/frame-rate.md`): it looks
// a whole request ahead, and where something stands there asks where the whole step
// ends (`movement/pig-ground-step.md` § In the walk, `movement/step.md`). The engine
// steps a sixtieth (lib/game/engine.ts `STEP_SECONDS`), 22 of a grunt's 52, and the
// same questions asked at the end of each of those have other answers: a pig then goes
// round what the exe's steps past, and through what it stops at. So the questions are
// asked once a frame here too, about the frame's whole step, and the answer is a
// `Stride` that the engine's steps then take in pieces.
//
// The way it goes is settled with it: a turn made meanwhile shows in the next.
//
// Pure: lib/game/locomotion.ts begins them and takes them.

import type { Point } from './pose'

/** What became of the frame's step. */
export enum Way {
  /** The spot a request ahead is clear: taken whatever stands where it ends, the feet
   * on the ground (0x46B3E3..0x46B52C). */
  Free = 'free',
  /** Something stands there, or the feet are up, but the step's own end is clear
   * (0x478E7C). */
  Clear = 'clear',
  /** Up onto what it meets (0x478F5E). */
  Up = 'up',
  /** To one side of it, at the height the pig has (lib/game/sidestep.ts). */
  Aside = 'aside',
  /** Refused: the pig stands (0x479513). */
  Held = 'held'
}

/** A frame's step under way. A piece taken makes a new one: nothing writes to it. */
export interface Stride {
  readonly way: Way
  /** The way walked, forward or back: another ends it. */
  readonly back: boolean
  /** The facing it was settled on, and how fast it goes along it, units a second,
   * negative backwards. */
  readonly heading: number
  readonly speed: number
  /** …and how fast it goes to the side, `Way.Aside` alone. */
  readonly aside: Readonly<Pick<Point, 'x' | 'z'>>
  /** Whether it is the wall slot's (`inWallSlot`, lib/game/locomotion.ts). */
  readonly slot: boolean
  /** Seconds of the frame still to go. */
  readonly seconds: number
  /** Where its last piece left the pig: anything else that moves the pig ends it. */
  readonly at: Readonly<Pick<Point, 'x' | 'z'>>
}

/** The stride a pig at `at` is in the middle of, asked to walk this way, or null. */
export const underWay = (stride: Stride | null, at: Pick<Point, 'x' | 'z'>, walk: number): Stride | null =>
  stride !== null && walk !== 0 && stride.back === walk < 0 && stride.at.x === at.x && stride.at.z === at.z
    ? stride
    : null
