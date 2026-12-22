// The map's cells as the computer's choosers read them, and the exe's ground
// sampler over them. Pure, no Electron.
//
// The numbers asserted are the exe's: `terrain/height.md` (the cell holds the
// file's height halved toward zero, 0x4A568B..0x4A5698, and world y is twice
// that, 0x4A5140) and `terrain/notes.md` (the flag byte).

import { test, expect } from '@playwright/test'

import { cellsOf, cornerOf, inLookRange, isOpen, sampleHeight, tileOf } from '../src/lib/game/mapCells'
import type { MapCells } from '../src/lib/game/mapCells'
import { terrain } from './fixture'

/** Elevation that differs at every vertex, so a cell read off by one tile or
 * one row reads another number. */
const ridged = (x: number, z: number): number => 2 * (((x / 512 + 40) * 7 + (z / 512 + 40) * 3) % 97)

test('a vertex of the ground is as high as the file says', { tag: '@nodata' }, () => {
  const cells = cellsOf(terrain(ridged))
  // exe: terrain/height.md § Two triangles, 0x4A5140 — at a vertex fx and fz
  // are 0 and the sample is h00 · 2, h00 the file's halved; the row counts down
  // z, so a cell read from the wrong corner of its tile shows here.
  for (const [x, z] of [
    [0, 0],
    [512, -1024],
    [-3072, 2560],
    [6144, 4608]
  ]) {
    expect(sampleHeight(cells, x, z)).toBe(ridged(x, z))
  }
})

test('inside a tile the two triangles split along the exe’s diagonal', { tag: '@nodata' }, () => {
  // One raised vertex, (4608, 0): the high-x, low-z corner of the tile
  // (4096..4608, 0..512) — for the exe's (col 40, row 31) its h11, the cell
  // (col 41, row 32).
  const raised = (x: number, z: number): number => (x === 4608 && z === 0 ? 512 : 0)
  const cells = cellsOf(terrain(raised))
  // exe: 0x4A51B1 — fz < 512 − fx is the near triangle (h00, h01, h10),
  // which does not hold the raised corner: fx = 100, fz = 512 − 400 = 112.
  expect(sampleHeight(cells, 4096 + 100, 400)).toBe(0)
  // exe: 0x4A51FC..0x4A5246 — the far triangle, off the cell's 256: 256 +
  // (0 − 256)·(512 − 412) >> 9 + (0 − 256)·(512 − 400) >> 9 = 256 − 50 − 56 =
  // 150, doubled.
  expect(sampleHeight(cells, 4096 + 400, 100)).toBe(300)
})

test('a tile is open unless water, a wall or a mine', { tag: '@nodata' }, () => {
  // exe: ai/walk-choice.md, 0x449CE4..0x449D16 — the type (and 0x1F) 4 or
  // 0xB, bit 7, bit 6; the water flag, bit 5, is not asked.
  expect(isOpen(0)).toBe(true)
  expect(isOpen(0x20)).toBe(true)
  expect(isOpen(0x24)).toBe(false)
  expect(isOpen(0x2b)).toBe(false)
  expect(isOpen(0x80)).toBe(false)
  expect(isOpen(0x40)).toBe(false)
})

test('the choosers look only inside tiles 9..55', { tag: '@nodata' }, () => {
  // exe: 0x449CA0..0x449CBE — `cmp 8; jle` and `cmp 0x38; jge`, both ways.
  expect(inLookRange(9, 55)).toBe(true)
  expect(inLookRange(8, 30)).toBe(false)
  expect(inLookRange(30, 56)).toBe(false)
})

test('a coordinate’s tile rounds towards zero, a tile’s corner is (t − 32) × 512', { tag: '@nodata' }, () => {
  // exe: 0x449C6C..0x449C8A — (v + 0x4000), cdq, and 0x1FF, add, sar 9.
  expect(tileOf(0)).toBe(32)
  expect(tileOf(-1)).toBe(31)
  expect(tileOf(511)).toBe(32)
  // exe: 0x447603..0x44760C.
  expect(cornerOf(40)).toBe(4096)
})

test('the cells hand the flag byte of the tile', { tag: '@nodata' }, () => {
  const walled = (x: number, z: number): { type: number } => ({ type: x === 4096 && z === -512 ? 0x80 : 0 })
  const cells: MapCells = cellsOf(terrain(() => 0, walled))
  // The tile whose low corner is (4096, −512) is tile (40, 31), the grid's
  // own numbering (lib/game/aiGround.ts, the path grid's flags).
  expect(cells.flags(40, 31)).toBe(0x80)
  expect(cells.flags(40, 32)).toBe(0)
})
