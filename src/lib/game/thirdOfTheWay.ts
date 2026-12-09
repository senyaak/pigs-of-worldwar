// A THIRD OF THE WAY ALONG A PATH — where two of the computer's walks to
// shoot end: the advance 0x447DC0, whose goal is the target itself, and the
// lob's spot 0x447FD0, whose goal is four tiles beyond it (`ai/walk.md`
// § The choosers, `ai/walk-choice.md` § The lobbed shot's spot).
//
// Both search to their goal with (4, 1) and again with (3, 0), and answer a
// point in all three outcomes: a path of one leg, the point a third of the way
// from the pig on the straight line; a longer one, the waypoint ⌊2n/3⌋
// counted from the goal; none, the nearest point the search came.
//
// Pure: the path object and two points in, a point out.

import type { GridPoint, PathFound, PathObject, SearchKeep } from './pathSearch'
import { Refused, toWorld } from './pathSearch'

/** The third: the float at 0x4BC6EC, 0x3EAAAAAB (the advance's 0x447EF9, the
 * lob's 0x44816A). */
const THIRD = 0.3333333432674408

/** A search's answer when it found a path, else null. */
export const found = (answer: PathFound | Refused): PathFound | null =>
  answer === Refused.Unreached || answer === Refused.Bounds || !answer.found ? null : answer

/**
 * The point a third of the way from `from` to `goal` along the path search's
 * answer: (4, 1) then (3, 0), `keep` what the search leaves unringed.
 * `goal` and `from` are whole world units, as the exe holds them in words.
 */
export function thirdOfTheWay(
  paths: PathObject,
  from: { x: number; z: number },
  goal: { x: number; z: number },
  keep: SearchKeep
): { x: number; z: number } {
  const first = paths.find(goal, 4, true, keep)
  const answer = found(first) !== null ? first : paths.find(goal, 3, false, keep)
  const path = found(answer)
  if (path === null) {
    const near: GridPoint =
      answer === Refused.Unreached || answer === Refused.Bounds ? paths.start : answer.near
    return toWorld(near)
  }
  if (path.legs === 1) {
    return {
      x: goal.x - Math.trunc(2 * (goal.x - from.x) * THIRD),
      z: goal.z - Math.trunc(2 * (goal.z - from.z) * THIRD)
    }
  }
  // The exe's list runs goal first; this one runs start first.
  const fromGoal = Math.trunc((2 * path.legs) / 3)
  return toWorld(path.waypoints[path.legs - fromGoal])
}
