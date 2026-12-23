// WHERE THE EXE'S SWEEP LEAVES A BODY THAT MOVED AMONG BOXES, and what it meets
// there.
//
// `[exe]` `movement/sweep.md` § The test, phases 1 to 4 (0x406BB0). The pair tests
// look at two shapes where they stand, so a body that moved farther in a step than
// its own extent (slot +0x14) is not left to its end alone: its CENTRE is followed
// first (0x406E9A..0x407077), and the last box it went into sets it back along its
// path, one extent short of where it went in, or to where it started
// (0x407083..0x4072B1). Its shape is tested there against every box, and with
// nothing met, against that box alone half way back to the way in and then at it
// (0x40752D..0x407692); failing all three it stays where the move took it and has
// met nothing (0x4076A2).
//
// A POINT never comes here: its shape skips the walk and it is handed its whole
// travel instead (`movement/sweep-point-mover.md`; lib/game/boxEntry.ts).
//
// Pure, game space, Y-down.

import { boxEntry } from './boxEntry'
import type { Oriented, Vec } from './orientedBox'

const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** `t` of the way from `a` to `b`. */
export const toward = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t
})

/** Where the sweep left the body, and what it met there. */
export interface Swept<M> {
  at: Vec
  met: M[]
}

/**
 * The sweep of a body whose centre went from `before` to `moved` among `bodies`.
 * `extent` is its shape's: a sphere's radius, a box's smallest half-side (0x402210).
 * `meet` is the pair test of its own shape, its centre at a place, with one of them.
 */
export function sweepWalk<B extends { box: Oriented }, M>(
  before: Vec,
  moved: Vec,
  extent: number,
  bodies: readonly B[],
  meet: (at: Vec, one: B) => M | null
): Swept<M> {
  const all = (at: Vec, among: readonly B[]): Swept<M> => ({
    at,
    met: among.flatMap((one) => meet(at, one) ?? [])
  })
  let entry = moved
  let entered: B | null = null
  if (apart(moved, before) > extent) {
    for (const one of bodies) {
      const met = boxEntry(one.box, before, entry)
      if (met === null) continue
      entry = met.point
      entered = one
    }
  }
  if (entered === null) return all(moved, bodies)
  const path = apart(entry, before)
  const back = extent >= path ? before : toward(entry, before, extent / path)
  for (const swept of [all(back, bodies), all(toward(back, entry, 0.5), [entered]), all(entry, [entered])]) {
    if (swept.met.length > 0) return swept
  }
  return { at: moved, met: [] }
}
