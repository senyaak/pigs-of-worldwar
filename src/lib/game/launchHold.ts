// THE LAUNCH HOLD: the frames a thrower's body is out of the world for.
//
// Every fire arm writes 0x0A to the firer's `[pig+0x1A2]` and sets bit 0 of its
// body's `[+0x44]`; its Update counts it down (0x46D17F..0x46D19A) and 0x476CE0 puts
// the body back at 0 (`weapons/fire/blast-third-pass-phantom-sphere.md`). Read in the
// arms of the mortar (0x47ADB9), the bazooka (0x47AE75), the two airbursts (0x47AF31)
// and the grenade family (0x47B1CD, 0x47B1DB). So the first ten steps of a shot's
// flight pass its thrower and the eleventh meets it like any pig
// (`weapons/missiles.md`, 0x47AFED; `weapons/fire/lob-pig-touch.md`).
//
// The shot's own first touch of anything puts the body back early, from its next step
// on: an object (0x43828C..0x4382A0), the ground or water (0x437869..0x43787D).
//
// What a burst lets go, what an airship drops and what a pig lays hold nobody: their
// makers write no count, and the parent's own is over by its burst.
//
// `[gap]` In the exe the body is out for every other round and blast too, not only
// for the pig's own shot: senyaak/pigs-of-worldwar#739.

import type { Lobbed } from './grenade'

/** The count a fire arm writes: 0x0A. */
export const LAUNCH_HOLD = 10

/** Whether the thrower's body is out of the world for `shot` this step. */
export const throwerHeld = (shot: Pick<Lobbed, 'launchHold'>): boolean => shot.launchHold > 0

/** `shot` has touched something: this step is the hold's last. */
export function endHold(shot: Pick<Lobbed, 'launchHold'>): void {
  shot.launchHold = Math.min(shot.launchHold, 1)
}

/** One frame of the count: the thrower's update, after the frame's step. */
export function countHoldFrame(shot: Pick<Lobbed, 'launchHold'>): void {
  shot.launchHold = Math.max(0, shot.launchHold - 1)
}
