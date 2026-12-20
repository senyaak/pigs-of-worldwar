// The computer's path grid on a bridge, built on a synthetic map. Pure, no
// Electron.
//
// No shipped map with a bridge is in a spec yet, and none is needed: the grid
// a bridge piece leaves is decided by the piece's name, its height against the
// pig's, and its corner radius (`ai/path-search.md` § What marks a cell: the
// object switch 0x461CF9, "How tall is tall enough"). The map below is a river
// across the whole grid at row 30, a pig on the near bank at tile (30, 25), and
// one piece at a time at tile (30, 30), mid-river.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { DECK, GRID_FIRST, GRID_LAST, GRID_OFFSET, MARKS, TILE, blocked, buildGrid, wordOf } from '../src/lib/game/searchGrid'
import type { GridActor, SearchGrid } from '../src/lib/game/searchGrid'
import { PIG_CORNER, gridMarks } from '../src/lib/game/searchMarks'
import { searchFrom } from '../src/lib/game/pathSearch'
import { stillClock } from '../src/lib/game/searchClock'

/** A tile's middle, in the exe's coordinates (world + 0x4000). */
const centre = (tile: number): number => tile * TILE + TILE / 2

/** The piece's record: half-extents 128, 32, 128 (fields 8..10 × 32), so its
 * corner radius `[shape+0xC]` is ⌊√(128² + 32² + 128²)⌋ = 183. */
const CORNER = 183
const piece = (name: string, y: number, dx = 0): MapObject => {
  const fields = new Array<number>(32).fill(0)
  fields[8] = 4
  fields[9] = 1
  fields[10] = 4
  return {
    name,
    id: 1,
    type: 0,
    x: centre(30) + dx - GRID_OFFSET,
    y,
    z: centre(30) - GRID_OFFSET,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 1,
    box: { x: 0, y: 0, z: 0 },
    flags: 0,
    fields
  } as unknown as MapObject
}

/** The river: tile flag bit 5, the water bit, on every tile of row 30. */
const river = (_tx: number, tz: number): number => (tz === 30 ? 0x20 : 0)

/** A grunt (rank 0, so the water is a wall to it) on the near bank. */
const pigAt = (y: number): GridActor => ({
  x: centre(30),
  z: centre(25),
  y,
  size: PIG_CORNER,
  rank: 0,
  inVehicle: false
})

const gridWith = (name: string, pieceY: number, pigY: number, dx = 0): SearchGrid =>
  buildGrid(river, gridMarks([piece(name, pieceY, dx)], new Set()), pigAt(pigY), 1)

/** Every grid cell an object marked, as "tx,tz". */
const marked = (grid: SearchGrid): string[] => {
  const out: string[] = []
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      if (grid.words[wordOf(tx, tz)] & MARKS) out.push(`${tx},${tz}`)
    }
  }
  return out.sort()
}

const decks = (grid: SearchGrid): string[] => {
  const out: string[] = []
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      if (grid.words[wordOf(tx, tz)] & DECK) out.push(`${tx},${tz}`)
    }
  }
  return out
}

/** Across the river, straight over the piece. */
const across = (grid: SearchGrid): ReturnType<typeof searchFrom> =>
  searchFrom(grid, { x: centre(30), z: centre(25) }, { x: centre(30), z: centre(35) }, 4, stillClock)

test('the pig is the size the bridge test compares with', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § Building it: 0x461B80, 0x461C1D..0x461C33 — the
  // pig's size is its `[shape+0xC]`, 195: its box of
  // 160 × 320 × 160 has a corner radius of 195.96 (movement/collision-box.md,
  // 0x4056E2), made whole.
  expect(PIG_CORNER).toBe(195)
})

test('a span the pig stands above is ground under its middle, even over water', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § What marks a cell, 0x461D43..0x461D68 — BRIDGE_S
  // and BRID2_S: a deck under the piece's origin when `pig y − 195 ≥ piece y`
  // (0x461D4B..0x461D57), and no ring.
  for (const name of ['BRIDGE_S', 'BRID2_S']) {
    const grid = gridWith(name, 100, 295)
    expect(decks(grid)).toEqual(['30,30'])
    expect(marked(grid)).toEqual([])
    // exe: ai/path-search.md, the bit table — a deck passes whatever its low
    // byte says; the tile bits are not set on it (0x461EAF..0x461EB6). So the
    // line across the river is clear, one leg.
    expect(blocked(grid.words[wordOf(30, 30)])).toBe(false)
    const path = across(grid)
    expect(path.found).toBe(true)
    expect(path.legs).toBe(1)
  }
})

test('a span the pig is under rings the grid, and the river stays water', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § What marks a cell, 0x461D75 — one unit too low
  // (`294 − 195 < 100`): a ring of `[shape+0xC]`, R = 183 + 0x80 = 311, which
  // under 512 marks only the four points on its axes (§ One object's mark).
  for (const name of ['BRIDGE_S', 'BRID2_S']) {
    const grid = gridWith(name, 100, 294)
    expect(decks(grid)).toEqual([])
    expect(marked(grid)).toEqual(['29,30', '30,29', '30,31', '31,30'])
    // The river is whole: no way across it in two legs and a line.
    expect(blocked(grid.words[wordOf(30, 30)])).toBe(true)
    expect(across(grid).found).toBe(false)
  }
})

test('an end or middle piece (_C, D_BRID) is ground under it and still fences a ring', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § What marks a cell, 0x461D82 — BRIDG_C2, BRID2_C1,
  // BRID2_C2 and D_BRID: a deck under the origin when the pig stands above it
  // (0x461D86..0x461DAB), then a ring of `[shape+0xC]` + 0x100
  // (0x461DC5..0x461DDF): R = 183 + 0x100 + 0x80 = 567.
  for (const name of ['BRIDG_C2', 'BRID2_C1', 'BRID2_C2', 'D_BRID']) {
    const grid = gridWith(name, 100, 295)
    expect(decks(grid)).toEqual(['30,30'])
    const ringed = marked(grid)
    // Its four axis points, 567 out: the tiles either side along x and z.
    for (const cell of ['29,30', '30,29', '30,31', '31,30']) expect(ringed).toContain(cell)
    // The + 0x100 is what reaches the tile beyond: 200 east of the middle, a
    // ring of 567 reaches tile 29 to the west (15816 − 567 = 15249), where a
    // ring of the bare corner, 311, would end in the piece's own tile.
    expect(marked(gridWith(name, 100, 295, 200))).toContain('29,30')
    // The piece's own tile is the deck, never marked: the line over it runs
    // into the ring on both banks.
    expect(ringed).not.toContain('30,30')
    expect(blocked(grid.words[wordOf(30, 29)])).toBe(true)
    expect(across(grid).found).toBe(false)
  }
})

test('an end piece more than 195 over the pig is no obstacle; every other bridge piece is', { tag: '@nodata' }, () => {
  // exe: ai/path-search.md § What marks a cell, 0x461DB3..0x461DBF — the ring
  // only "unless the piece is higher than the pig's y + size": 400 against
  // 205 + 195 rings, against 204 + 195 marks nothing at all.
  expect(marked(gridWith('D_BRID', 400, 205)).length).toBeGreaterThan(0)
  const under = gridWith('D_BRID', 400, 204)
  expect(marked(under)).toEqual([])
  expect(decks(under)).toEqual([])
  // exe: the same note, "Every other object marks whatever its height": a
  // span far over the pig rings (0x461D75), and BRIDGE_C, an "any other"
  // piece, rings at 1.4 × its larger half-extent (0x461DE4..0x461E38),
  // R = ⌊1.4 × 128⌋ + 0x80 = 307 — the four axis points.
  expect(marked(gridWith('BRIDGE_S', 2000, 204))).toEqual(['29,30', '30,29', '30,31', '31,30'])
  expect(marked(gridWith('BRIDGE_C', 2000, 204))).toEqual(['29,30', '30,29', '30,31', '31,30'])
  expect(CORNER + 0x100 + 0x80).toBe(567)
})
