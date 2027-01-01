// THE WALK KEYS DOWN THE SIGHTS: what the rifle cam and the barrel cam make of a
// pair of held keys, FORWARD and BACK or LEFT and RIGHT
// (`weapons/fire/aim-view-input.md` § The rifle and barrel cams' arm,
// 0x495B29..0x495E58).
//
// Both pairs go by one rule, each on a ramp of its own:
//
// - a key that was up on the last pass sets the ramp to 1, whatever its opposite
//   did before it (0x495B49..0x495B58);
// - one held raises it by 1 a pass to 16 (0x495B5A..0x495B6D);
// - both together move nothing and leave the ramp as it was, whatever it was left
//   at: the last hold's, too. The key left goes on from it, for its own bit was
//   down the pass before (0x495B30..0x495B3B, 0x495CC0..0x495CC8).
//
// The ramp counts in exe passes, and the battle steps finer than a pass: a pass's
// request is laid evenly over the steps it lasts, so a hold of whole passes comes
// to exactly the exe's sum. A key's passes begin where it goes down.
//
// Pure: numbers in, numbers out.

import { SIGHT_RAMP, SIGHT_TOP } from './aim'
import type { ScopeRamps } from './scopeStick'

/** A pass nearer its end than this has ended: a sum of the battle's steps may land
 * a hair short of it. */
export const HAIR = 1e-9

/** One pair of keys between two steps. */
export interface KeyHold {
  /** What is left of the pass the ramp last moved on, 0..1. */
  left: number
  /** Whether each key was down on the last step: the one that lowers its axis and
   * the one that raises it. */
  minus: boolean
  plus: boolean
}

export const freeKeys = (): KeyHold => ({ left: 0, minus: false, plus: false })

/** A stretch of time with one request standing: what the keys or the stick ask for
 * a whole pass, signed, 4096ths of a turn, and how many passes it stands for. */
export interface Request {
  units: number
  passes: number
}

/**
 * One step of a pair, `passes` long. `direction` is the axis, −1, 0 or +1, and
 * `both` whether both keys are down, which the axis cannot say. Moves the axis's
 * ramp; answers the requests that stood, in order.
 */
export function scopeKeys(
  ramps: ScopeRamps,
  axis: keyof ScopeRamps,
  hold: KeyHold,
  direction: number,
  both: boolean,
  passes: number
): Request[] {
  const fresh = direction < 0 ? !hold.minus : !hold.plus
  hold.minus = both || direction < 0
  hold.plus = both || direction > 0
  if (both || direction === 0) {
    hold.left = 0
    return []
  }
  if (fresh) {
    ramps[axis] = 0
    hold.left = 0
  }
  const asked: Request[] = []
  for (let rest = passes; rest > HAIR; ) {
    if (hold.left <= HAIR) {
      ramps[axis] = Math.min(SIGHT_TOP, ramps[axis] + SIGHT_RAMP)
      hold.left = 1
    }
    const taken = Math.min(rest, hold.left)
    asked.push({ units: direction * ramps[axis], passes: taken })
    hold.left -= taken
    rest -= taken
  }
  return asked
}

/** What a run of requests comes to, 4096ths of a turn. */
export const total = (asked: readonly Request[]): number =>
  asked.reduce((sum, { units, passes }) => sum + units * passes, 0)
