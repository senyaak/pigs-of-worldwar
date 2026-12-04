// Where a lobbed shot at close range is thrown from: the lob's spot 0x447FD0
// and its direction 0x449BE0 (issue #419, R1). Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk-choice.md` § The
// lobbed shot's spot, and cited beside it.

import { test, expect } from '@playwright/test'

import { BEYOND, DIRECTIONS, isLobbed, lobDirection, lobSpot, lookOut } from '../src/lib/game/lobSpot'
import type { MapCells } from '../src/lib/game/mapCells'
import { tileOf } from '../src/lib/game/mapCells'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { Refused, createPathObject } from '../src/lib/game/pathSearch'
import type { PathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import { SKILL } from '../src/lib/game/skills'

/** 31 AIRBURST, which SKILL does not name. */
const AIRBURST = 31

/** An open field round a pig at the world's origin. */
const openField = (): PathObject => {
  const start = { x: GRID_OFFSET, z: GRID_OFFSET }
  const grid = buildGrid(() => 0, [], { ...start, y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  return createPathObject(grid, start, () => [], stillClock, passesBounds)
}

const OPEN: MapCells = { flags: () => 0, height: () => 0 }

/** Every tile a wall but those named, `tx,tz`. */
const openOnly = (...tiles: string[]): MapCells => ({
  flags: (tx, tz) => (tiles.includes(`${tx},${tz}`) ? 0 : 0x80),
  height: () => 0
})

test('the lobbed skills are 19..34, 39..44 and 47..49', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk, the flag 0x447B88..0x447BAB.
  const lobbed = Array.from({ length: 60 }, (_, skill) => skill).filter(isLobbed)
  expect(lobbed).toEqual([19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 39, 40, 41, 42, 43, 44, 47, 48, 49])
})

test('the tile looked at is 3584 out, 5120 for AIRBURST or from a vehicle', { tag: '@nodata' }, () => {
  // exe: 0x447FE4..0x447FFD — 0xE00, or 0x1400 for skill 31 or a pig in
  // state 3.
  expect(lookOut(SKILL.GRENADE, false)).toBe(0xe00)
  expect(lookOut(AIRBURST, false)).toBe(0x1400)
  expect(lookOut(SKILL.GRENADE, true)).toBe(0x1400)
})

test('the direction is one of the open ones, at random', { tag: '@nodata' }, () => {
  // exe: 0x4C2F00, the eight pairs (0,1), (1,1), (1,0), (1,−1), (0,−1),
  // (−1,−1), (−1,0), (−1,1).
  expect(DIRECTIONS.map(({ dx, dz }) => [dx, dz])).toEqual([
    [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]
  ])
  const target = { x: 0, z: 0 }
  // exe: 0x449D6C..0x449D78 — `rand` modulo the count of those kept, the
  // list in table order: on open ground the first and the last.
  expect(lobDirection(OPEN, target, 0xe00, () => 0)).toBe(0)
  expect(lobDirection(OPEN, target, 0xe00, () => 0.999)).toBe(7)
  // Only the tile 3584 east is open (tile 39, 32): it is the one kept.
  const east = `${tileOf(0xe00)},${tileOf(0)}`
  expect(lobDirection(openOnly(east), target, 0xe00, () => 0.999)).toBe(2)
  // exe: 0x449D5F — none kept answers −1.
  expect(lobDirection(openOnly(), target, 0xe00, () => 0)).toBe(-1)
})

test('a tile outside 9..55 is never kept', { tag: '@nodata' }, () => {
  // A target 3584 short of tile 56's edge on the east: its east tile is 56.
  // exe: 0x449CA9 — `cmp ecx, 0x38; jge` drops it.
  const target = { x: 56 * 512 - 0x4000 - 0xe00, z: 0 }
  const east = `${tileOf(target.x + 0xe00)},${tileOf(0)}`
  expect(tileOf(target.x + 0xe00)).toBe(56)
  expect(lobDirection(openOnly(east), target, 0xe00, () => 0)).toBe(-1)
})

test('AIRBURST looks farther out than a GRENADE', { tag: '@nodata' }, () => {
  // Only the tile 5120 east of the target is open.
  const far = `${tileOf(0x1400)},${tileOf(0)}`
  const cells = openOnly(far)
  const target = { x: 0, z: 0 }
  expect(lobSpot(openField(), cells, { x: 0, z: 0 }, target, AIRBURST, false, () => 0)).not.toBeNull()
  // exe: 0x448056 — a GRENADE looks 3584 out, finds nothing open, and the
  // chooser answers false.
  expect(lobSpot(openField(), cells, { x: 0, z: 0 }, target, SKILL.GRENADE, false, () => 0)).toBeNull()
})

test('the pig walks a third of the way to the spot 4096 beyond the target', { tag: '@nodata' }, () => {
  const target = { x: 0, z: 2000 }
  // Open only east of the target: the spot is (0 + 4096, 2000).
  const cells = openOnly(`${tileOf(0xe00)},${tileOf(2000)}`)
  const point = lobSpot(openField(), cells, { x: 0, z: 0 }, target, SKILL.GRENADE, false, () => 0)
  // exe: 0x448064..0x4480CB — the direction × 4096 (`shl 0xC`); then a path of
  // one leg, spot − trunc((spot − pig) × 2 × 0.33333334), 0x448159..0x4481A6:
  // 4096 − trunc(8192 × ⅓) = 4096 − 2730, 2000 − trunc(4000 × ⅓) = 2000 − 1333.
  expect(BEYOND).toBe(4096)
  expect(point).toEqual({ x: 1366, z: 667 })
})

test('the spot is clamped to ±0x2DFF', { tag: '@nodata' }, () => {
  const target = { x: 0x2000, z: 0 }
  const cells = openOnly(`${tileOf(0x2000 + 0xe00)},${tileOf(0)}`)
  const point = lobSpot(openField(), cells, { x: 0, z: 0 }, target, SKILL.GRENADE, false, () => 0)
  // exe: 0x4480CD..0x448107 — 0x3000 becomes 0x2DFF, and the third is of
  // that: 11775 − trunc(23550 × ⅓) = 11775 − 7850.
  expect(point).toEqual({ x: 3925, z: 0 })
})

test('no path to the spot: still a point, where the search left off', { tag: '@nodata' }, () => {
  // A path object whose every search is refused at once, before it moves off
  // the pig's own cell.
  const start = { x: GRID_OFFSET + 300, z: GRID_OFFSET - 200 }
  const refused: PathObject = { start, find: () => Refused.Unreached }
  const point = lobSpot(refused, OPEN, { x: 300, z: -200 }, { x: 0, z: 2000 }, SKILL.GRENADE, false, () => 0)
  // exe: 0x448209..0x448224 — the search's nearest point, `[path+0x18]`,
  // and still an answer of true; a search refused at once got no nearer than
  // the start.
  expect(point).toEqual({ x: 300, z: -200 })
})
