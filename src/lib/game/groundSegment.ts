// A SEGMENT AGAINST THE GROUND: the heightfield's point slot 0x40C010 and the
// walk it calls, 0x40B980 (`movement/heightfield-segment.md`, the disasm repo).
//
// Two things ask it: a dart's frame, from where the step found it to where it
// moved it (lib/game/dart.ts), and a blast's sight line, from the burst to
// what it reaches (lib/game/blastSight.ts). The walk is the same for both.
//
// Pure, game space (Y-down). A crossing is the same in the exe's space, where
// heights are doubled: scaling every height alike moves no crossing off a
// segment.

import { TILE_STEP } from '../formats/pmg'
import type { Point } from './pose'
import type { TerrainQuery } from './terrain'

/** How finely a segment is searched for the surface, in world units: the exe
 * walks every cell's two triangles; this samples the segment and then closes
 * on the crossing. */
const PROBE = 64
/** How many halvings close on the crossing: far under a unit for any frame. */
const NARROWING = 30

/** The ground the walk reads: its height under a point. */
export type Ground = Pick<TerrainQuery, 'height'>

/** The tile a point is over: the cells the exe's walk steps through are the
 * map's 512 tiles, edged on multiples of 512 (`movement/heightfield-segment.md`). */
const tileOf = (p: Point): string => `${Math.floor(p.x / TILE_STEP)},${Math.floor(p.z / TILE_STEP)}`

/** Whether a point is at or under the ground (Y-down). */
const under = (query: Ground, p: Point): boolean => p.y >= query.height(p.x, p.z)

const along = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t
})

/** The crossing between `t = clear` (one side) and `t = beyond` (the other). */
const narrow = (query: Ground, a: Point, b: Point, clear: number, beyond: number): Point => {
  const side = under(query, along(a, b, clear))
  for (let i = 0; i < NARROWING; i++) {
    const mid = (clear + beyond) / 2
    if (under(query, along(a, b, mid)) === side) clear = mid
    else beyond = mid
  }
  return along(a, b, beyond)
}

/**
 * The ground test on a segment from `a` to `b`, the null point's 0x40B980:
 * where it crosses the surface, or null for nothing reported.
 *
 * From above, the first crossing (0x40AEF0, the earlier of the two kept,
 * 0x40B88D..0x40B91B). From at or under the surface the walk reports nothing
 * unless the segment comes up through it inside one tile: under water there is
 * no floor (`movement/heightfield-segment.md`, `weapons/fire/water-skip.md`
 * § Under the surface; `dart-after-skim.py` part 2).
 */
export function surfaceCrossing(query: Ground, a: Point, b: Point): Point | null {
  if (under(query, a)) {
    if (under(query, b) || tileOf(a) !== tileOf(b)) return null
    return narrow(query, a, b, 0, 1)
  }
  const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / PROBE))
  for (let i = 1; i <= samples; i++) {
    const t = i / samples
    if (under(query, along(a, b, t))) return narrow(query, a, b, (i - 1) / samples, t)
  }
  return null
}
