// The computer's path grid when its pig stands on the grid's outermost row or
// column, or past it (#1335). Pure, no Electron.
//
// The numbers are the exe's own: 0x462330 and 0x462750 run under xemu on the
// same grids by `ai/path-rim.py --selftest` (`ai/path-rim.md` § Measured).

import { runInNewContext } from 'node:vm'
import { test, expect } from '@playwright/test'

import {
  GRID_FIRST,
  GRID_LAST,
  MARKS,
  MINE,
  REACHED,
  TILE,
  WALL,
  blocked,
  buildGrid,
  ring,
  wordOf
} from '../src/lib/game/searchGrid'
import type { GridMark, SearchGrid } from '../src/lib/game/searchGrid'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import { Refused, clampToGrid, findPath, searchFrom } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'

/** Runs `work` and stops it when it does not end: a fill that runs for ever
 * fails its test and hangs nothing. A grid takes about a millisecond, a search
 * under one second. */
const ends = <T>(work: () => T): T => runInNewContext('work()', { work }, { timeout: 5000 }) as T

/** A tile's middle, in the exe's coordinates (world + 0x4000). */
const centre = (tile: number): number => tile * TILE + TILE / 2

const open = (): number => 0

const gridFrom = (
  tx: number,
  tz: number,
  flags: (tx: number, tz: number) => number = open,
  marks: readonly GridMark[] = []
): SearchGrid =>
  ends(() =>
    buildGrid(flags, marks, { x: centre(tx), z: centre(tz), y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
  )

const FIRST_WORD = wordOf(GRID_FIRST, GRID_FIRST)
const LAST_WORD = wordOf(GRID_LAST, GRID_LAST)

/** The grid's own words the fill reached. */
const reached = (grid: SearchGrid): number[] =>
  Array.from(grid.words.keys()).filter((at) => at >= FIRST_WORD && at <= LAST_WORD && (grid.words[at] & REACHED) !== 0)

/** Everything inside the rim: 48 × 48. */
const INSIDE = 2304

test('R1 #1335: a pig on each side of the rim gets its grid, and the ground inside is reached', { tag: '@nodata' }, () => {
  // exe: ai/path-rim.md § Measured, 0x462330, 0x462750 — "open, start tile
  // (30, 7): 2305 grid words reached", and the same from the other three
  // sides: the ground inside and the start's own cell.
  for (const [tx, tz] of [[30, GRID_FIRST], [30, GRID_LAST], [GRID_FIRST, 30], [GRID_LAST, 30]]) {
    const grid = gridFrom(tx, tz)
    expect(reached(grid).length, `${tx},${tz}`).toBe(INSIDE + 1)
    expect(grid.words[wordOf(tx, tz)], `${tx},${tz}: its own cell is opened`).toBe(REACHED)
  }
})

test('R1 #1335: a pig on a corner reaches its own cell and nothing else', { tag: '@nodata' }, () => {
  // exe: ai/path-rim.md § Measured — "open, start tile (7, 7): 1 grid words
  // reached", and the same from the other three corners.
  for (const tx of [GRID_FIRST, GRID_LAST]) {
    for (const tz of [GRID_FIRST, GRID_LAST]) {
      expect(reached(gridFrom(tx, tz)), `${tx},${tz}`).toEqual([wordOf(tx, tz)])
    }
  }
})

test('R1, R2 #1335: past the first or the last row nothing of the grid is reached', { tag: '@nodata' }, () => {
  // exe: ai/path-rim.md § Measured — "open, start tile (30, 6): 0 grid words
  // reached", (30, 3), (30, 57) and (30, 60) the same: the fill runs beside
  // the grid, and every word of the rim stops it (0x4627B7..0x4627C7).
  for (const tz of [0, 3, 6, 57, 60, 63]) {
    const grid = gridFrom(30, tz)
    expect(reached(grid), `30,${tz}`).toEqual([])
    expect(grid.words[wordOf(30, GRID_FIRST)]).toBe(MINE)
    expect(grid.words[wordOf(30, GRID_LAST)]).toBe(MINE)
  }
})

test('R2 #1335: a pig past the first or the last column opens the cell its word is', { tag: '@nodata' }, () => {
  // exe: 0x462341..0x46235D, 0x4627A5..0x4627B5 — the words lie one row after
  // the other, 50 to a row, so tile (57, 30) is the word of tile (7, 31), and
  // the fill goes into the grid from there. ai/path-rim.md § Measured — "open,
  // start tile (57, 30): 2305 grid words reached", (6, 30) the same, (61, 30)
  // and (2, 30) 2304: their word is a cell inside.
  expect(wordOf(57, 30)).toBe(wordOf(GRID_FIRST, 31))
  expect(reached(gridFrom(57, 30)).length).toBe(INSIDE + 1)
  expect(gridFrom(57, 30).words[wordOf(GRID_FIRST, 31)]).toBe(REACHED)
  expect(reached(gridFrom(6, 30)).length).toBe(INSIDE + 1)
  expect(reached(gridFrom(61, 30)).length).toBe(INSIDE)
  expect(reached(gridFrom(2, 30)).length).toBe(INSIDE)
})

test('R1 #1335: from every tile of the map the grid is built', { tag: '@nodata' }, () => {
  ends(() => {
    for (let tz = 0; tz < 64; tz++) {
      for (let tx = 0; tx < 64; tx++) {
        buildGrid(open, [], { x: centre(tx), z: centre(tz), y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
      }
    }
  })
})

test('R1 #1335: a deck on the rim lets the fill out, and it ends too', { tag: '@nodata' }, () => {
  // exe: 0x461FF0 — a deck's cell gets no tile bits, the rim's included, so
  // the fill passes it from a pig inside. ai/path-rim.md § A deck on the rim —
  // MASHED's drawbridge stands on tile (41, 56); § Measured — "a deck on the
  // rim at tile (41, 56), start tile (30, 30): 2305 grid words reached".
  const grid = gridFrom(30, 30, open, [{ kind: 'deckOrRing', x: centre(41), y: -PIG_CORNER, z: centre(GRID_LAST), radius: 0 }])
  expect(reached(grid).length).toBe(INSIDE + 1)
})

test('R2 #1335: on the last row the word past the rim takes one of the fill’s 128 seeds', { tag: '@nodata' }, () => {
  // A comb the stack runs out on: every fourth row a wall, open where the
  // column times the row divides by 3. With room for every seed the fill would
  // reach 2049 words.
  const comb = (tx: number, tz: number): number => (tz % 4 === 0 && (tx * tz) % 3 !== 0 ? 0x80 : 0)
  // exe: the seed above the start (0x4627F5..0x46282C) goes on the stack
  // before the one below it, the word past the rim being passable, and stays
  // there while the ground inside is filled. ai/path-rim.md § Measured —
  // "comb, start tile (30, 56): 1121 grid words reached"; a word past the rim
  // that took no seed would leave 1169.
  expect(reached(gridFrom(30, GRID_LAST, comb)).length).toBe(1121)
  // The first row's seed past the rim is taken off again before the ground
  // inside is filled: "comb, start tile (30, 7): 1999 grid words
  // reached" (0x462839..0x46287E).
  expect(reached(gridFrom(30, GRID_FIRST, comb)).length).toBe(1999)
})

test('R2 #1335: past the rim the mark comes off the nearest cell of the rim, not the one the word is', { tag: '@nodata' }, () => {
  // A thing at the map's west side, its ring reaching tile (7, 31): the same
  // word as (57, 30), where the pig stands past the east side.
  const x = centre(8) - 100
  const z = centre(31)
  const marks: GridMark[] = [{ kind: 'ring', x, z, radius: PIG_CORNER }]
  const before = { words: new Uint16Array(1 << 14), deckRows: new Uint8Array(64), deckCols: new Uint8Array(64) }
  ring(before, x, z, PIG_CORNER, true)
  expect(before.words[wordOf(GRID_FIRST, 31)] & MARKS).toBe(1)
  // exe: 0x462365..0x4623C0 — the start's word is asked for a mark, and the
  // mark taken off the cell clamped into the grid, (56, 30). So the word
  // keeps its one, stays blocked, and the fill reaches nothing
  // (ai/path-rim.md § The start's cell).
  const grid = gridFrom(57, 30, open, marks)
  expect(grid.words[wordOf(GRID_FIRST, 31)]).toBe(1)
  expect(blocked(grid.words[wordOf(GRID_FIRST, 31)])).toBe(true)
  expect(reached(grid)).toEqual([])
})

test('a goal is never past the rim: the clamp keeps it on tiles 9..54', { tag: '@nodata' }, () => {
  // exe: ai/path-rim.md § The goal's test — 0x44A170 clamps the goal to
  // ±0x2DFF before 0x461AC6 reads its cell, so a goal past the rim is asked
  // of the clamped tile's cell: 0x1201 >> 9 = 9, 0x6DFF >> 9 = 54.
  expect(clampToGrid(-0x4000) >> 9).toBe(9)
  expect(clampToGrid(0x4000) >> 9).toBe(54)
  const past = { x: 0x4000, z: 0 }
  const from = (tx: number, tz: number): ReturnType<typeof findPath> =>
    findPath(gridFrom(tx, tz), { x: centre(tx), z: centre(tz) }, past, 4, true, [], stillClock, passesBounds)
  // Reached from a start on the rim's side; not from past the last row, where
  // the fill reaches nothing (0x461AB3..0x461AD5).
  expect(from(30, GRID_LAST)).not.toBe(Refused.Unreached)
  expect(from(30, 57)).toBe(Refused.Unreached)
})

test('the search ends from the rim and from past it', { tag: '@nodata' }, () => {
  // exe: 0x4638A4, 0x4638B2..0x4638C0 — the 32nd frame and the legs past the
  // limit are refused whatever lies beside the grid, so a search ends from
  // any start (ai/path-rim.md § The search). The goal is walled in, so every
  // depth runs to its end.
  const box = (tx: number, tz: number): number =>
    Math.max(Math.abs(tx - 30), Math.abs(tz - 30)) === 2 ? WALL : 0
  const starts = [[30, 7], [30, 56], [7, 30], [56, 30], [56, 56], [30, 3], [30, 60], [3, 30], [60, 30], [0, 0], [63, 63]]
  for (const [tx, tz] of starts) {
    const grid = gridFrom(tx, tz, box)
    const found = ends(() =>
      searchFrom(grid, { x: centre(tx), z: centre(tz) }, { x: centre(30), z: centre(30) }, 4, stillClock)
    )
    expect(found.found, `${tx},${tz}`).toBe(false)
  }
})
