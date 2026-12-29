// What a body in the AIR runs into on its way: the map's objects, and the face
// of each it is met on. The answer to the meeting is the flight's
// (lib/game/locomotion.ts, `fly`).
//
// `[exe]` A flying pig is a body of the world step, swept against every object
// near it where the integration left it (0x416896, `movement/sweep.md`); each
// object its box is in gives one contact, whose normal is a face of that object
// (0x402610, `movement/box-box.md`; lib/game/boxContact.ts). Nothing is
// answered unless the two are closing (0x41211D..0x41212C,
// `movement/pig-contact.md`), so a body that is in an object and on its way out
// goes on: a pig is never held by one.
//
// A contact writes the velocity and nothing else in the exe (0x4122E0), so there
// the body stays in the object by whatever the step carried it, at most its
// least half-extent (the set-back 0x407083..0x4072B1), and is out again in the
// next steps. Here it is put back on the face, so that the meeting is one
// contact; counting it on every step as the exe does is #1337.
//
// Pure, game space, Y-down.

import { LANDS_ON } from './canopyContact'
import type { Obstruction, Roof } from './obstacles'
import type { Vec } from './orientedBox'
import { PIG_HALF } from './pigBox'

/** How fast a flight is going (lib/game/locomotion.ts, `Airborne`). */
interface Motion {
  vx: number
  vy: number
  vz: number
}

/** What a stretch of a flight came to. */
export interface Swept {
  /** Where the feet are after it. */
  at: Vec
  /** The faces that stopped it, each one contact; none when it went clear. */
  sides: readonly Roof[]
  /** The face looking UP it came onto from under its edge, or null: a landing on
   * the object's top, and answered as one. */
  top: Roof | null
}

/** The longest stretch looked at in one go: the box's extent, its least half
 * (slot +0x14, 0x402210), past which the exe's sweep follows the way there
 * instead of only its end (0x406D31..0x406D41). */
const EXTENT = Math.min(...PIG_HALF)

/** Halvings to find the face in one stretch: 80 over 2^7 is under a unit. */
const HALVINGS = 7

const between = (from: Vec, to: Vec, t: number): Vec => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
  z: from.z + (to.z - from.z) * t
})

/** Whether a face looks up enough to be landed on: the gate 0x479AD0's 0.65
 * (0x479B04..0x479B1A). Up is −y. */
export const looksUp = ({ normal }: Roof): boolean => -normal.y >= LANDS_ON

/** Whether a body at `motion` closes on a face (0x41211D..0x41212C). */
const closes = ({ vx, vy, vz }: Motion, { normal }: Roof): boolean => vx * normal.x + vy * normal.y + vz * normal.z < 0

/**
 * The way of a pig's feet from `from` to `to`, in the air at `motion`, up to the
 * first objects it closes on.
 *
 * `along` is the part of the motion this way is made with, where a step is made in two: a
 * face that part does not close on by itself is left to the other.
 */
export function sweepFlight(from: Vec, to: Vec, motion: Motion, obstruction: Obstruction, along: Motion = motion): Swept {
  const closingAt = (feet: Vec): Roof[] =>
    obstruction.touches(feet).filter((face) => closes(motion, face) && closes(along, face))
  const legs = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / EXTENT))
  let clear = from
  for (let leg = 1; leg <= legs; leg++) {
    const at = between(from, to, leg / legs)
    const met = closingAt(at)
    if (met.length === 0) {
      clear = at
      continue
    }
    const sides = met.filter((face) => !looksUp(face))
    const top = met.find(looksUp) ?? null
    if (top !== null) return { at, sides, top }
    let reached = at
    for (let halving = 0; halving < HALVINGS; halving++) {
      const middle = between(clear, reached, 0.5)
      if (closingAt(middle).length === 0) clear = middle
      else reached = middle
    }
    return { at: clear, sides, top: null }
  }
  return { at: to, sides: [], top: null }
}
