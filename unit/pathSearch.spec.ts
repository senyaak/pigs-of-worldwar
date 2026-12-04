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
import { Refused, exeBounds, findPath, searchFrom } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { millisecondClock, stillClock } from '../src/lib/game/searchClock'
import type { SearchClock } from '../src/lib/game/searchClock'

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
  const found = searchFrom(grid, start, goal, 4, stillClock)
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
  const found = searchFrom(grid, start, goal, 4, stillClock)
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
  const found = searchFrom(grid, start, goal, 4, stillClock)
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
  const found = searchFrom(grid, start, goal, 3, stillClock)
  // exe: ai/path-search.md § Measured, self-test — "a goal walled in: found 0,
  // cost -1, legs 0, none; words outside the grid ANDed with 0xE00: none"
  expect(found.found).toBe(false)
  expect(found.cost).toBe(-1)
  expect(found.waypoints).toEqual([])
  expect(strays(grid)).toEqual([])
})

test('nothing in the way: the straight line, from the pig itself', { tag: '@nodata' }, () => {
  const grid = caseGrid([], [], [])
  const found = searchFrom(grid, start, goal, 4, stillClock)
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

/** The exe's test spelled out from its bytes: searched only when the masked
 * x is <= 0xC00 or >= 0x7000, or the masked z is <= 0xE00 or >= 0x7000 (the
 * jle/jge pairs 0x461AE5..0x461B01). */
const exeSearches = (x: number, z: number): boolean => {
  const tx = x & ~0x1ff
  const tz = z & ~0x1ff
  return tx <= 0xc00 || tx >= 0x7000 || tz <= 0xe00 || tz >= 0x7000
}

test('R1: the core’s bounds test is the exe’s, and refuses every goal the clamp lets through', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the bytes
  // `3D 00 0C 00 00 7E 26`, `3D 00 70 00 00 7D 1F`, `3D 00 0E 00 00 7E 11`,
  // `3D 00 70 00 00 7D 0A`: every other goal is answered "no path".
  for (let x = 0; x <= 0x8000; x += 0x40) {
    for (let z = 0; z <= 0x8000; z += 0x40) {
      if (exeBounds(x, z) !== exeSearches(x, z)) throw new Error(`${x},${z}`)
    }
  }
  // exe: ai/walk.md § The refusal — 0x44A170 clamps to ±0x2DFF, which is
  // 0x1200..0x6C00 after the offset and the mask, inside the box on both
  // axes; ai/walk-goals.py: "0 of 65536" coordinates escape the refusal.
  const grid = caseGrid([], [], [])
  for (let v = -0x4000; v <= 0x4000; v += 0x80) {
    for (const world of [
      { x: v, z: 0 },
      { x: 0, z: v },
      { x: v, z: v }
    ]) {
      expect(findPath(grid, start, world, 4, false, [], stillClock, exeBounds)).toBe(Refused.Bounds)
    }
  }
})

test('R2 exe-fix: the walk’s patch passes exactly the goals the exe refuses', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the fix is the
  // exe's test the right way round and nothing else.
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

test('R2: with the patch, every goal the clamp lets through is searched', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk.md § The refusal — the clamp keeps every goal inside
  // the box, which the patch's test passes.
  const grid = caseGrid([], [], [])
  for (const world of [
    { x: -20000, z: -20000 },
    { x: 20000, z: 20000 },
    { x: 0, z: 0 }
  ]) {
    const found = findPath(grid, start, world, 4, false, [], stillClock, passesBounds)
    expect(found).not.toBe(Refused.Bounds)
  }
})

test('with reach set, a goal the fill never reached is answered at once', { tag: '@nodata' }, () => {
  const grid = caseGrid([], [], [])
  grid.words[wordOf(26, 21)] &= ~REACHED
  // exe: ai/walk.md § The path search — with the fifth argument set, a goal
  // cell without bit 0x800 answers −1 at once (0x461AB3..0x461AD5).
  expect(findPath(grid, start, { x: goal.x - 0x4000, z: goal.z - 0x4000 }, 4, true, [], stillClock, passesBounds)).toBe(
    Refused.Unreached
  )
})

// THE BUDGET (`ai/path-search.md` § The budget): 8 hundredths of the battle
// clock, the clock moved by the real time each cell takes. The clocks below
// are driven by hand; the search is the self-test's first, the wall across
// the straight line. Every depth runs and the cheapest wins (0x463710..
// 0x463738), so the depths up to three waypoints enter the cells the search
// held to three enters, in the same order, and the next cell is the first at
// four.

/** A millisecond reader the spec moves, and the exe's clock over it, the
 * total standing 9 ms into its hundredth when the search begins: the budget
 * is then 71 ms away (0x461B1E..0x461B27, 0x48116F..0x48118E). `cell` is how
 * long the n-th cell entered takes. */
const timed = (cell: (n: number) => number): SearchClock => {
  let ms = 1000
  const clock = millisecondClock(() => ms)
  ms += 9
  clock.tick()
  let n = 0
  return {
    begin: () => clock.begin(),
    tick: () => {
      ms += cell(++n)
      return clock.tick()
    }
  }
}

/** A clock that reaches the budget as the `at`-th cell is entered. */
const runsOutAt = (at: number): SearchClock => {
  let n = 0
  return { begin: () => 100, tick: () => (++n >= at ? 108 : 100) }
}

test('R1: cells that take under 71 ms between them: the whole search', { tag: '@nodata' }, () => {
  // One cell taking 70 ms, the rest none: the total stands at 79, the clock
  // at 7, short of the budget 8 (0x4638C6..0x4638D3).
  const four = searchFrom(caseGrid(wall, [], []), start, goal, 3, stillClock).nodes + 1
  const grid = caseGrid(wall, [], [])
  const found = searchFrom(grid, start, goal, 4, timed((n) => (n === four ? 70 : 0)))
  // exe: ai/path-search.md § Measured, self-test — the first case's answer,
  // unchanged: "found 1, cost 28, legs 3, tile (20, 20) -> tile (22, 20) ->
  // tile (22, 30) -> tile (26, 21); 0x51d536, 0x51d54e"
  expect(found.cost).toBe(28)
  expect(found.legs).toBe(3)
  expect(tiles(found.waypoints)).toBe('(20, 20) -> (22, 20) -> (22, 30) -> (26, 21)')
  expect(strays(grid)).toEqual(['0x51d536', '0x51d54e'])
  // …and many short cells add up the same way: a millisecond each, fewer
  // than 71 of them.
  const whole = searchFrom(caseGrid(wall, [], []), start, goal, 4, stillClock)
  expect(whole.nodes).toBeLessThan(71)
  expect(searchFrom(caseGrid(wall, [], []), start, goal, 4, timed(() => 1)).cost).toBe(28)
})

test('R1: the clock at the budget refuses the next cell; the cheapest path so far is the answer', { tag: '@nodata' }, () => {
  // The first cell at four waypoints takes 71 ms: the clock reaches 8 and
  // that cell is refused (0x46389F, 0x4638C6..0x4638D3).
  const three = searchFrom(caseGrid(wall, [], []), start, goal, 3, stillClock)
  const cut = searchFrom(caseGrid(wall, [], []), start, goal, 4, timed((n) => (n === three.nodes + 1 ? 71 : 0)))
  // exe: 0x463640 answers the cheapest path a depth found before the time
  // ran out (0x463710..0x463738): the one three waypoints find, which is
  // what the search held to three finds — dearer than the whole search's 28.
  expect(three.found).toBe(true)
  expect(three.cost).toBeGreaterThan(28)
  expect(cut.found).toBe(true)
  expect(cut.cost).toBe(three.cost)
  expect(cut.waypoints).toEqual(three.waypoints)
  // Refused at its first cell, the depth of four enters that one and no
  // other (0x4638C6..0x4638D3 → 0x463A7D, the stack emptied at 0x463B0C).
  expect(cut.nodes).toBe(three.nodes + 1)
})

test('R1: run out before any path: none, and the nearest point', { tag: '@nodata' }, () => {
  // At the first cell: every depth answers 0 at its first cell
  // (0x4638C6..0x4638D3), one cell each, and with none the answer is
  // [path+0xC] −1, the found byte 0 (0x463749..0x463752) and the nearest
  // point as it stood: the start, never moved (0x463660..0x46366B).
  const first = searchFrom(caseGrid(wall, [], []), start, goal, 4, runsOutAt(1))
  expect(first.found).toBe(false)
  expect(first.cost).toBe(-1)
  expect(first.waypoints).toEqual([])
  expect(first.nodes).toBe(3)
  expect(first.near).toEqual(start)
  // Run out at three waypoints, before that depth's path: two waypoints
  // found none, so none (0x463749..0x463752).
  const two = searchFrom(caseGrid(wall, [], []), start, goal, 2, stillClock)
  expect(two.found).toBe(false)
  const atThree = searchFrom(caseGrid(wall, [], []), start, goal, 4, runsOutAt(two.nodes + 2))
  expect(atThree.found).toBe(false)
  expect(atThree.cost).toBe(-1)
})

test('R1: the first cell counts the decision’s work before the search', { tag: '@nodata' }, () => {
  // exe: the budget is set without a stamp (0x461B1E..0x461B27), so the
  // first cell's 0x481140 (0x46389F) counts all the time since the stamp the
  // decision began with (0x47FC66, src/brain/), the think and the plan before
  // the search included (`ai/path-search.md` § The budget). The cells take
  // no time of their own here.
  const after = (ms: number): ReturnType<typeof searchFrom> => {
    let now = 1000
    const clock = millisecondClock(() => now)
    clock.stamp()
    now += ms
    return searchFrom(caseGrid(wall, [], []), start, goal, 4, clock)
  }
  // 70 ms before it: the clock at 7, short of 8, and the whole search's
  // answer (ai/path-search.md § Measured, self-test — "found 1, cost 28").
  expect(after(70).cost).toBe(28)
  // 80 ms before it: the first cell puts the clock at 8 and is refused, every
  // depth answers 0 at its first cell, and there is no path
  // (0x4638C6..0x4638D3, 0x463749..0x463752).
  const late = after(80)
  expect(late.found).toBe(false)
  expect(late.cost).toBe(-1)
  expect(late.nodes).toBe(3)
  expect(late.near).toEqual(start)
})

test('R1: a search answered by the straight line never reads the clock', { tag: '@nodata' }, () => {
  // exe: 0x463681 — a clear straight line is the answer before any depth,
  // so no cell is entered and 0x481140 is never called (its one caller is
  // 0x46389F).
  const found = searchFrom(caseGrid([], [], []), start, goal, 4, runsOutAt(1))
  expect(found.found).toBe(true)
  expect(found.waypoints).toEqual([start, goal])
})
