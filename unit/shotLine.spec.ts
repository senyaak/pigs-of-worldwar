// The line of the last shot, 0x448570: the shot's walk's first chooser
// (issue #437, R1). Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk.md` § The choosers
// (0x448570, read whole 0x448570..0x448855) and `ai/walk-state.md`, and cited
// beside it.

import { test, expect } from '@playwright/test'

import { shotLine, solverBearing } from '../src/lib/game/shotLine'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { createPathObject, exeBounds, toWorld } from '../src/lib/game/pathSearch'
import type { BoundsTest, PathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import type { MapCells } from '../src/lib/game/mapCells'

/** The search grid round a pig at the origin, its tiles open unless walled. */
const field = (tiles: (tx: number, tz: number) => number = () => 0, bounds: BoundsTest = passesBounds): PathObject => {
  const start = { x: GRID_OFFSET, z: GRID_OFFSET }
  const grid = buildGrid(tiles, [], { ...start, y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
  // The walk's patch on (lib/game/walkPatch.ts) unless a test says otherwise:
  // the search runs.
  return createPathObject(grid, start, () => [], stillClock, bounds)
}

const OPEN: MapCells = { flags: () => 0, height: () => 0 }
const ORIGIN = { x: 0, z: 0 }
/** The bearing up +z in the solver's measure (below). */
const NORTH = 1024

test('the solver’s bearing: a quarter turn less atan2(dx, dz), in 4096ths', { tag: '@nodata' }, () => {
  // exe: 0x41571D..0x415767 — `fpatan` on dx, dz, × 4096/2π (0x4BC2F0),
  // `fsubr` 1024 (0x4BC2F8), truncated: +z is 1024, +x is 0, −x 2047 (the
  // double's 2π a hair short of the true one), −z −1023.
  expect(solverBearing(ORIGIN, { x: 0, z: 4000 })).toBe(1024)
  expect(solverBearing(ORIGIN, { x: 4000, z: 0 })).toBe(0)
  expect(solverBearing(ORIGIN, { x: -4000, z: 0 })).toBe(2047)
  expect(solverBearing(ORIGIN, { x: 0, z: -4000 })).toBe(-1023)
})

test('at a turn’s first think: 8192 out, turned 256 to the side the roll says', { tag: '@nodata' }, () => {
  // exe: 0x44859F..0x4485DB — the count 0 turns by (0 + 2) × 128 = 256,
  // added on an odd `rand`, taken away on an even one; 0x4485DB..0x448614 —
  // the length (8 − 0) × 3 = 24 tiles, 12288, along the bearing by 0x44E620
  // (cos 1280 · 12288 = −4702, sin · 12288 = 11352), and two thirds of each
  // axis, −0.6667 (0x4BC6F8) taken away from the pig's place (0x448621..
  // 0x4486D8): (−3134, 7568), 8191 out, 22.5° off +z.
  expect(shotLine(field(), OPEN, ORIGIN, NORTH, 0, null, () => 0.5)).toEqual({
    found: true,
    point: { x: -3134, z: 7568 }
  })
  expect(shotLine(field(), OPEN, ORIGIN, NORTH, 0, null, () => 0)).toEqual({
    found: true,
    point: { x: 3134, z: 7568 }
  })
})

test('each re-think turns it further and brings it nearer, in a cycle of seven', { tag: '@nodata' }, () => {
  // exe: 0x44859F..0x448614 — the count 1: 384 off, 21 tiles × ⅔ = 7168 out.
  expect(shotLine(field(), OPEN, ORIGIN, NORTH, 1, null, () => 0.5).point).toEqual({ x: -3982, z: 5959 })
  // The count 6: (6 + 2) × 128 = 1024, the cap 0x400 (0x4485B5); max(5,
  // (8 − 6) × 3) = 6 tiles × ⅔ = 2048 out, square to the bearing.
  expect(shotLine(field(), OPEN, ORIGIN, NORTH, 6, null, () => 0).point).toEqual({ x: 2048, z: 0 })
  // The count 7 is the count 0 again (`idiv 7`, 0x4485A5, 0x4485E1).
  expect(shotLine(field(), OPEN, ORIGIN, NORTH, 7, null, () => 0.5).point).toEqual({ x: -3134, z: 7568 })
})

test('it steps on past water, walls and mines, and stops at the clamp', { tag: '@nodata' }, () => {
  // exe: 0x4486A3..0x4487B6 — while the tile is water (type 4 or 0xB), a
  // wall (bit 7) or a mine (bit 6) the same step is taken again; a step past
  // ±0x2DFF is clamped and ends it. Water on row 46 (the first point's tile):
  // (−6268, 15136), z clamped to 11775.
  for (const flags of [4, 0xb, 0x80, 0x40]) {
    const cells: MapCells = { flags: (_tx, tz) => (tz === 46 ? flags : 0), height: () => 0 }
    expect(shotLine(field(), cells, ORIGIN, NORTH, 0, null, () => 0.5).point).toEqual({ x: -6268, z: 11775 })
  }
})

test('no path: the nearest point the search came, and false', { tag: '@nodata' }, () => {
  // exe: 0x4487D9, 0x448806 — (4, 1), then (3, 0); neither finds a path, so
  // the point is the search's nearest (`[path+0x18]`, `[path+0x1C]`,
  // 0x448816..0x44882F) and the answer false (0x448836..0x44884F).
  const walls = (tx: number, tz: number): number => (tx >= 24 && tx <= 26 && tz >= 45 && tz <= 47 ? 0x80 : 0)
  const answer = shotLine(field(walls), OPEN, ORIGIN, NORTH, 0, null, () => 0.5)
  expect(answer.found).toBe(false)
  // The same two searches on a grid of their own, to the line's goal.
  const again = field(walls)
  again.find({ x: -3134, z: 7568 }, 4, true, null)
  const second = again.find({ x: -3134, z: 7568 }, 3, false, null)
  if (typeof second === 'string') throw new Error(`the search answered ${second}`)
  expect(answer.point).toEqual(toWorld(second.near))
  expect(answer.point).not.toEqual({ x: -3134, z: 7568 })
})

test('R2: the shipped core answers the same for every word, an unwritten one included', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — with the core's
  // bounds test both searches are refused whatever the goal, so the point is
  // the pig's own place and the answer false; the roll `rand % 2` is drawn
  // first all the same (0x44859F..0x4485DB). exe: ai/walk-state.md
  // § `[ai+0x116]` before the side's first aim — unaimed, the word is
  // whatever the heap held, which the core passes as null: the same answer.
  const pig = { x: 1000, z: -2000 }
  const at = { x: GRID_OFFSET + pig.x, z: GRID_OFFSET + pig.z }
  const grid = buildGrid(() => 0, [], { ...at, y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
  const core = createPathObject(grid, at, () => [], stillClock, exeBounds)
  const refused = { found: false, point: pig }
  for (const bearing of [null, ...Array.from({ length: 4096 }, (_, word) => word)]) {
    for (const count of [0, 3]) {
      let rolls = 0
      const roll = (): number => {
        rolls++
        return 0.5
      }
      expect(shotLine(core, OPEN, pig, bearing, count, null, roll)).toEqual(refused)
      expect(rolls).toBe(1)
    }
  }
})
