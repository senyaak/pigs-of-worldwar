// The computer's path search, pinned against the exe. Pure, no Electron.
//
// The four searches below are the self-test of `ai/path-search.py`: the same
// grids run through the exe's own 0x463640 under tools/xemu.py and through
// the port, the two agreeing word for word (`ai/path-search.md` § Measured:
// the campaign's first map, the self-test block). The answers asserted here
// are the exe's, as that block prints them. The same search on the
// campaign's first map itself is e2e/002/computer-walk.spec.ts, which needs
// the installed game.

import { test, expect } from '@playwright/test'

import {
  DECK,
  GRID_FIRST,
  GRID_LAST,
  MINE,
  REACHED,
  WALL,
  WADE,
  emptyGrid,
  ring,
  wordOf
} from '../src/lib/game/searchGrid'
import type { SearchGrid } from '../src/lib/game/searchGrid'
import { Refused, findPath, passesBounds, searchFrom } from '../src/lib/game/pathSearch'

/** The self-test's grid (`ai/path-search.py`, `search_case`): every cell
 * reached by the fill, the rim a mine, then its walls, its wading cells and
 * its decks; the words outside the grid filled with 0xFFFF so a stray AND
 * shows. */
const caseGrid = (
  walls: [number, number][],
  slow: [number, number][],
  decks: [number, number][]
): SearchGrid => {
  const grid = emptyGrid()
  grid.words.fill(0xffff)
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      const rim = tx === GRID_FIRST || tx === GRID_LAST || tz === GRID_FIRST || tz === GRID_LAST
      grid.words[wordOf(tx, tz)] = rim ? MINE : REACHED
    }
  }
  for (const [x, z] of walls) grid.words[wordOf(x, z)] = WALL
  for (const [x, z] of slow) grid.words[wordOf(x, z)] |= WADE
  for (const [x, z] of decks) grid.words[wordOf(x, z)] = DECK | 0x40
  for (const [x, z] of decks) {
    grid.deckRows[z] = 1
    grid.deckCols[x] = 1
  }
  return grid
}

/** The words outside tiles 7..56 a search changed, as the exe's addresses. */
const strays = (grid: SearchGrid): string[] => {
  const out: string[] = []
  grid.words.forEach((word, at) => {
    if (at >= wordOf(GRID_FIRST, GRID_FIRST) && at <= wordOf(GRID_LAST, GRID_LAST)) return
    if (word !== 0xffff) out.push(`0x${(0x51d4fe + 2 * at).toString(16)}`)
  })
  return out
}

const tiles = (points: { x: number; z: number }[]): string =>
  points.map((one) => `(${one.x >> 9}, ${one.z >> 9})`).join(' -> ')

const wall: [number, number][] = Array.from({ length: 13 }, (_, i) => [23, 14 + i])
const start = { x: 20 * 512 + 100, z: 20 * 512 + 300 }
const goal = { x: 26 * 512 + 256, z: 21 * 512 + 256 }

test('a wall across the straight line: two axis legs and the line', { tag: '@nodata' }, () => {
  const grid = caseGrid(wall, [], [])
  const found = searchFrom(grid, start, goal, 4)
  // exe: ai/path-search.md § Measured, self-test — "a wall across the straight
  // line: found 1, cost 28, legs 3, tile (20, 20) -> tile (22, 20) -> tile
  // (22, 30) -> tile (26, 21); words outside the grid ANDed: 0x51d536, 0x51d54e"
  expect(found.found).toBe(true)
  expect(found.cost).toBe(28)
  expect(found.legs).toBe(3)
  expect(tiles(found.waypoints)).toBe('(20, 20) -> (22, 20) -> (22, 30) -> (26, 21)')
  expect(strays(grid)).toEqual(['0x51d536', '0x51d54e'])
  // The pig first steps to the middle of its own tile, and turns at tile
  // middles (0x463BA5..0x463C12).
  expect(found.waypoints[0]).toEqual({ x: 20 * 512 + 256, z: 20 * 512 + 256 })
  expect(found.waypoints[1]).toEqual({ x: 22 * 512 + 256, z: 20 * 512 + 256 })
})

test('wading cells on the way round cost four and no turn starts on one', { tag: '@nodata' }, () => {
  const slow: [number, number][] = Array.from({ length: 12 }, (_, i) => [18 + i, 27])
  const grid = caseGrid(wall, slow, [])
  const found = searchFrom(grid, start, goal, 4)
  // exe: ai/path-search.md § Measured, self-test — "the same, 0x4000 cells on
  // the way round: found 1, cost 34, legs 3, the same tiles; 0x51d542, 0x51d55a"
  expect(found.cost).toBe(34)
  expect(found.legs).toBe(3)
  expect(tiles(found.waypoints)).toBe('(20, 20) -> (22, 20) -> (22, 30) -> (26, 21)')
  expect(strays(grid)).toEqual(['0x51d542', '0x51d55a'])
})

test('past a deck row the search steps one tile', { tag: '@nodata' }, () => {
  const decks: [number, number][] = Array.from({ length: 5 }, (_, i) => [21 + i, 27])
  const grid = caseGrid(wall, [], decks)
  const found = searchFrom(grid, start, goal, 4)
  // exe: ai/path-search.md § Measured, self-test — "the same past a deck row:
  // found 1, cost 33, legs 3, (20, 20) -> (22, 20) -> (22, 31) -> (26, 21);
  // 0x51d540, 0x51d54c"
  expect(found.cost).toBe(33)
  expect(found.legs).toBe(3)
  expect(tiles(found.waypoints)).toBe('(20, 20) -> (22, 20) -> (22, 31) -> (26, 21)')
  expect(strays(grid)).toEqual(['0x51d540', '0x51d54c'])
})

test('a goal walled in has no path, and the nearest point is what is left', { tag: '@nodata' }, () => {
  const box: [number, number][] = [
    ...Array.from({ length: 5 }, (_, i): [number, number] => [24 + i, 18]),
    ...Array.from({ length: 5 }, (_, i): [number, number] => [24 + i, 24]),
    ...Array.from({ length: 7 }, (_, i): [number, number] => [24, 18 + i]),
    ...Array.from({ length: 7 }, (_, i): [number, number] => [28, 18 + i])
  ]
  const grid = caseGrid(box, [], [])
  const found = searchFrom(grid, start, goal, 3)
  // exe: ai/path-search.md § Measured, self-test — "a goal walled in: found 0,
  // cost -1, legs 0, none; words outside the grid ANDed with 0xE00: none"
  expect(found.found).toBe(false)
  expect(found.cost).toBe(-1)
  expect(found.waypoints).toEqual([])
  expect(strays(grid)).toEqual([])
})

test('nothing in the way: the straight line, from the pig itself', { tag: '@nodata' }, () => {
  const grid = caseGrid([], [], [])
  const found = searchFrom(grid, start, goal, 4)
  // exe: ai/path-search.md § The straight line, 0x463683..0x4636B7 — the goal
  // and the start, one leg, no search; the cost is the tiles the line crosses.
  expect(found.found).toBe(true)
  expect(found.legs).toBe(1)
  expect(found.waypoints).toEqual([start, goal])
  expect(found.nodes).toBe(0)
})

test('a ring under 512 marks only the four points on its axes', { tag: '@nodata' }, () => {
  const grid = emptyGrid()
  const x = 30 * 512 + 256
  const z = 30 * 512 + 256
  // A pig: its corner radius 147, the ring 147 + 0x80 = 275 (ai/path-search.md
  // § One object's mark, 0x4629A7..0x4629E4).
  ring(grid, x, z, 147, true)
  const marked: string[] = []
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      if (grid.words[wordOf(tx, tz)] & 0xf) marked.push(`${tx},${tz}`)
    }
  }
  // exe: ai/path-search.md § One object's mark — "a pig marks the tiles about
  // half a tile out from it along x and z, and its own tile only when one of
  // the four points falls in it".
  expect(marked.sort()).toEqual(['29,30', '30,29', '30,31', '31,30'])
  ring(grid, x, z, 147, false)
  expect(grid.words.every((word) => word === 0)).toBe(true)
})

test('exe-fix: the bounds test passes exactly the goals the exe refuses', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the exe searches
  // only when the masked x is <= 0xC00 or >= 0x7000, or the masked z is <=
  // 0xE00 or >= 0x7000 (the jle/jge pairs 0x461AE5..0x461B01), and refuses
  // the rest. The fix is that test the right way round and nothing else.
  const exeSearches = (x: number, z: number): boolean => {
    const tx = x & ~0x1ff
    const tz = z & ~0x1ff
    return tx <= 0xc00 || tx >= 0x7000 || tz <= 0xe00 || tz >= 0x7000
  }
  const wrong: string[] = []
  let inside = 0
  for (let x = 0; x <= 0x8000; x += 0x40) {
    for (let z = 0; z <= 0x8000; z += 0x40) {
      if (passesBounds(x, z) === exeSearches(x, z)) wrong.push(`${x},${z}`)
      if (passesBounds(x, z)) inside++
    }
  }
  expect(wrong).toEqual([])
  expect(inside).toBeGreaterThan(0)
})

test('every goal the clamp lets through is searched', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal — 0x44A170 clamps to ±0x2DFF, which is
  // 0x1200..0x6C00 after the offset and the mask, inside the box on both
  // axes; ai/walk-goals.py: "0 of 65536" coordinates escape the exe's refusal.
  const grid = caseGrid([], [], [])
  for (const world of [
    { x: -20000, z: -20000 },
    { x: 20000, z: 20000 },
    { x: 0, z: 0 }
  ]) {
    const found = findPath(grid, start, world, 4, false, [])
    expect(found).not.toBe(Refused.Bounds)
  }
})

test('with reach set, a goal the fill never reached is answered at once', { tag: '@nodata' }, () => {
  const grid = caseGrid([], [], [])
  grid.words[wordOf(26, 21)] &= ~REACHED
  // exe: ai/walk.md § The path search — with the fifth argument set, a goal
  // cell without bit 0x800 answers −1 at once (0x461AB3..0x461AD5).
  expect(findPath(grid, start, { x: goal.x - 0x4000, z: goal.z - 0x4000 }, 4, true, [])).toBe(
    Refused.Unreached
  )
})
