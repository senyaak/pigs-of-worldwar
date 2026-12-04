// THE HIGH GROUND — where a SCOUT, SNIPER or SPY far from its target walks to
// shoot on the class table's turn: 0x448250, with the look round 0x447280 and
// the climb 0x447460 (`ai/walk-choice.md` § The high ground).
//
// It takes the highest open tile two to six tiles out from the pig, steps to
// just past it, and climbs from there a tile at a time onto the highest of the
// four neighbours that is higher than every tile taken so far, for at most
// eight steps. Where no neighbour qualifies is the top. A top within 1536 of
// where the climb started gives that start instead; a climb that never tops
// out gives the pig's own place.
//
// When in a turn the shot's walk takes this chooser is the order of the
// choosers, senyaak/pigs-of-worldwar#437.
//
// Pure: the path object and the map's cells in, a point out. Coordinates are
// the exe's own: whole world units, y up and doubled
// (`terrain/height.md`).

import type { PathObject } from './pathSearch'
import { Refused, toWorld } from './pathSearch'
import type { MapCells } from './mapCells'
import { cornerOf, inLookRange, isOpen, sampleHeight, tileOf } from './mapCells'
import { DIRECTIONS } from './lobSpot'
import { found } from './thirdOfTheWay'

/** How far out the look round goes: tiles 2 to `n` + 1, `n` = 5 (0x448306). */
export const LOOK_OUT = 5
/** The climb's most steps (0x44836D). */
export const CLIMB_STEPS = 8
/** A top this near where the climb started gives the start (0x448389). */
export const TOP_NEAR = 0x600

/** A place in the exe's units. */
export interface ExePoint {
  x: number
  y: number
  z: number
}

/**
 * **0x447280**: along each of the eight directions, the tiles 2 to `n` + 1 out
 * from the tile of (x, z), each inside tiles 9..55 and open; the one whose
 * stored height is the highest, the first met winning a tie, and only above 0
 * (the best starts at 0 and is shared by every direction). Its direction and
 * step, or null.
 */
export function highestNear(
  cells: MapCells,
  x: number,
  z: number,
  n: number
): { direction: number; step: number } | null {
  const tx = tileOf(x)
  const tz = tileOf(z)
  let best = 0
  let answer: { direction: number; step: number } | null = null
  DIRECTIONS.forEach(({ dx, dz }, direction) => {
    for (let step = 2; step < n + 2; step++) {
      const cx = tx + dx * step
      const cz = tz + dz * step
      if (!inLookRange(cx, cz) || !isOpen(cells.flags(cx, cz))) continue
      const height = cells.height(cx, cz)
      if (height > best) {
        best = height
        answer = { direction, step }
      }
    }
  })
  return answer
}

/**
 * **0x447460**: from the tile of (x, z), at most `n` steps, each onto the
 * highest of the four axis neighbours (directions 0, 2, 4, 6: the table
 * pointer moves two entries a time, 0x447592) that is inside tiles 9..55,
 * open and higher than every tile taken so far, the best starting at 0 once
 * and never reset (0x4474AA, 0x447576). The tile where no neighbour qualifies
 * — its corner is the point (0x4475F7..0x44762A); null when all `n` steps
 * were climbed, and the exe writes nothing (0x4475ED).
 */
export function climb(cells: MapCells, x: number, z: number, n: number): { tx: number; tz: number } | null {
  let tx = tileOf(x)
  let tz = tileOf(z)
  let best = 0
  for (let steps = 0; steps < n; steps++) {
    let choice = -1
    for (let direction = 0; direction < DIRECTIONS.length; direction += 2) {
      const cx = tx + DIRECTIONS[direction].dx
      const cz = tz + DIRECTIONS[direction].dz
      if (!inLookRange(cx, cz) || !isOpen(cells.flags(cx, cz))) continue
      const height = cells.height(cx, cz)
      if (height > best) {
        best = height
        choice = direction
      }
    }
    if (choice < 0) return { tx, tz }
    tx += DIRECTIONS[choice].dx
    tz += DIRECTIONS[choice].dz
  }
  return null
}

/** 0x44E850: the straight distance between two places, height included,
 * truncated. */
const between = (a: ExePoint, b: ExePoint): number =>
  Math.trunc(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2))

/**
 * **0x448250, the high ground.** `pig` is where the pig stands. The start `P`
 * is that place moved (step + 1) tiles along the highest tile's direction, at
 * the ground's height there (0x448311..0x448360), or the pig's own place with
 * none. The climb from `P` gives the top, at the ground's height at its
 * corner, or the pig's own place. A top within 1536 of `P` answers `P`
 * (0x448378..0x4483B8); otherwise the top, when a path search to it, (4, 1)
 * then (3, 0), finds a path, or the nearest point the second came
 * (0x4483BB..0x448422). `keep` is the pig walked to, `[ai+0x108]`. It always
 * answers a point (0x44842E).
 */
export function highGround(
  paths: PathObject,
  cells: MapCells,
  pig: ExePoint,
  keep: number | null
): { x: number; z: number } {
  let start: ExePoint = pig
  const highest = highestNear(cells, pig.x, pig.z, LOOK_OUT)
  if (highest !== null) {
    const { dx, dz } = DIRECTIONS[highest.direction]
    const x = pig.x + dx * (highest.step + 1) * 512
    const z = pig.z + dz * (highest.step + 1) * 512
    start = { x, y: sampleHeight(cells, x, z), z }
  }
  const top = climb(cells, start.x, start.z, CLIMB_STEPS)
  let point: ExePoint = pig
  if (top !== null) {
    const x = cornerOf(top.tx)
    const z = cornerOf(top.tz)
    point = { x, y: sampleHeight(cells, x, z), z }
  }
  if (between(start, point) < TOP_NEAR) return { x: start.x, z: start.z }
  const goal = { x: point.x, z: point.z }
  if (found(paths.find(goal, 4, true, keep)) !== null) return goal
  const second = paths.find(goal, 3, false, keep)
  if (found(second) !== null) return goal
  if (second === Refused.Unreached || second === Refused.Bounds) return toWorld(paths.start)
  return toWorld(second.near)
}
