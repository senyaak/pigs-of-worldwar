// The high ground: where a SCOUT, SNIPER or SPY far from its target walks to
// shoot on the class table's turn — 0x448250 with 0x447280 and 0x447460
// (issue #419, R2). Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk-choice.md` § The high
// ground, and cited beside it.

import { test, expect } from '@playwright/test'

import { CLIMB_STEPS, LOOK_OUT, TOP_NEAR, climb, highGround, highestNear } from '../src/lib/game/highGround'
import type { MapCells } from '../src/lib/game/mapCells'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { createPathObject } from '../src/lib/game/pathSearch'
import type { PathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'

/** An open field round a pig at (256, 256), the middle of tile (32, 32). */
const openField = (): PathObject => {
  const start = { x: GRID_OFFSET + 256, z: GRID_OFFSET + 256 }
  const grid = buildGrid(() => 0, [], { ...start, y: 0, size: PIG_CORNER, rank: 8, inVehicle: false }, 1)
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  return createPathObject(grid, start, () => [], stillClock, passesBounds)
}

/** Open ground whose stored heights are `height`; `closed` tiles are walls. */
const ground = (height: (tx: number, tz: number) => number, closed: string[] = []): MapCells => ({
  flags: (tx, tz) => (closed.includes(`${tx},${tz}`) ? 0x80 : 0),
  height
})

/** The pig, in the exe's units: tile (32, 32), on flat ground at 0. */
const PIG = { x: 256, y: 0, z: 256 }

test('the look round takes tiles 2 to 6 out, eight directions, the highest above 0', { tag: '@nodata' }, () => {
  // exe: 0x448306 pushes 5; 0x447280 runs the steps 2..n + 1 (0x4472F0,
  // 0x44740B..0x44741A).
  expect(LOOK_OUT).toBe(5)
  // Flat ground at 0: the best starts at 0 (0x4472D2), nothing is above it.
  expect(highestNear(ground(() => 0), 256, 256, LOOK_OUT)).toBeNull()
  // One tile three east (direction 2, the pair (1, 0)) at 10.
  const one = ground((tx, tz) => (tx === 35 && tz === 32 ? 10 : 0))
  expect(highestNear(one, 256, 256, LOOK_OUT)).toEqual({ direction: 2, step: 3 })
  // Seven out is past the look: nothing.
  const far = ground((tx, tz) => (tx === 39 && tz === 32 ? 10 : 0))
  expect(highestNear(far, 256, 256, LOOK_OUT)).toBeNull()
})

test('a tie goes to the first met, a closed tile is passed over', { tag: '@nodata' }, () => {
  // Two north (direction 0) and two east (direction 2), both at 10.
  const tie = ground((tx, tz) => ((tx === 32 && tz === 34) || (tx === 34 && tz === 32) ? 10 : 0))
  // exe: 0x4473CF — `cmp best, height; jge`: only a higher one replaces.
  expect(highestNear(tie, 256, 256, LOOK_OUT)).toEqual({ direction: 0, step: 2 })
  // exe: 0x447380..0x4473C7 — a wall is not open, however high.
  const walled = ground((tx, tz) => (tx === 34 && tz === 32 ? 50 : tx === 32 && tz === 34 ? 10 : 0), ['34,32'])
  expect(highestNear(walled, 256, 256, LOOK_OUT)).toEqual({ direction: 0, step: 2 })
})

/** A hill whose top is tile (40, 32), ten down for every tile off it. */
const hill = (tx: number, tz: number): number => Math.max(0, 100 - 10 * (Math.abs(tx - 40) + Math.abs(tz - 32)))

test('the climb goes uphill on the four axes to a local top', { tag: '@nodata' }, () => {
  // From (36, 32), four steps east to the top: no neighbour of (40, 32) is
  // above its 100 (0x4475A8 → 0x4475F7).
  expect(climb(ground(hill), 36 * 512 - 0x4000, 0, CLIMB_STEPS)).toEqual({ tx: 40, tz: 32 })
})

test('the climb looks only along the axes', { tag: '@nodata' }, () => {
  // The tile at (40, 32) at 10; its diagonal neighbour (41, 33) at 90, every
  // other tile at 0. exe: 0x447592 — the table pointer moves 4 bytes, two
  // directions, a step: only (0, 1), (1, 0), (0, −1), (−1, 0) are looked at,
  // none is above 0, and the top is where it started.
  const diagonal = ground((tx, tz) => (tx === 41 && tz === 33 ? 90 : 0))
  expect(climb(diagonal, 40 * 512 - 0x4000, 0, CLIMB_STEPS)).toEqual({ tx: 40, tz: 32 })
})

test('a climb that never tops out writes nothing', { tag: '@nodata' }, () => {
  // exe: 0x44836D pushes 8; the eighth step taken ends the loop with no
  // write (0x4475E7..0x4475ED). From (31, 32) the top is nine steps off.
  expect(CLIMB_STEPS).toBe(8)
  expect(climb(ground(hill), 31 * 512 - 0x4000, 0, CLIMB_STEPS)).toBeNull()
})

test('the first step may go down: the best starts at 0, not at the tile', { tag: '@nodata' }, () => {
  // A tile at 50 with every neighbour at 10. exe: 0x4474AA — the best is 0
  // before the first step, so a neighbour at 10 is taken; from it the tile
  // at 50 is higher than the 10 taken, and from there nothing is: the top is
  // where it started.
  const spike = ground((tx, tz) => (tx === 40 && tz === 32 ? 50 : 10))
  expect(climb(spike, 40 * 512 - 0x4000, 0, CLIMB_STEPS)).toEqual({ tx: 40, tz: 32 })
})

test('a top within three tiles of the high tile: the high tile’s step', { tag: '@nodata' }, () => {
  // The look round from (32, 32) finds (38, 32), six east at 80; P is seven
  // tiles on, (256 + 3584, 256), on tile (39, 32); the climb tops out at
  // (40, 32), whose corner (4096, 0) is 362 from P, heights equal.
  // exe: 0x448311..0x448360, 0x448384..0x4483B8 — under 0x600: P itself.
  expect(TOP_NEAR).toBe(0x600)
  expect(highGround(openField(), ground(hill), PIG, null)).toEqual({ x: 3840, z: 256 })
})

test('a top farther off: the climb’s top', { tag: '@nodata' }, () => {
  // A ramp east to tile 44, falling off either side of row 32.
  const ramp = ground((tx, tz) => 2 * Math.min(tx, 44) - Math.abs(tz - 32))
  // exe: 0x4483BB..0x4483E2 — the path search to the top finds one, and the
  // point stays the top: the corner of (44, 32), (12 × 512, 0).
  expect(highGround(openField(), ramp, PIG, null)).toEqual({ x: 6144, z: 0 })
})

test('a climb that never tops out leaves the pig where it stands', { tag: '@nodata' }, () => {
  // A ramp east all the way: eight steps from (39, 32) and still climbing.
  const ramp = ground((tx, tz) => 2 * tx - Math.abs(tz - 32))
  // exe: 0x4475ED writes nothing, so the point is the pig's own
  // (0x44827D..0x4482F1), 3584 from P; the search to it finds a path.
  expect(highGround(openField(), ramp, PIG, null)).toEqual({ x: 256, z: 256 })
})
