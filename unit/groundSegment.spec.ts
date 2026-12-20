// PHASE 002 (domain) — a segment against the ground, the walk 0x40B980 as the
// exe walks it: the ground looked at only at the 512 cells' edges and the end,
// one "seen above" flag, the two-sided triangle test 0x40AEF0 on one cell.
// Pure.
//
// Every case is run on the exe by `movement/heightfield-segment.py` (the
// disasm repo) on the same synthetic map; its numbers are the exe's, y up and
// doubled, so here (Y-down, heights halved) a point (x, y, z) of the script is
// (x, −y/2, z).

import { test, expect } from '@playwright/test'

import { groundEdge, surfaceCrossing } from '../src/lib/game/groundSegment'
import { cellsOf } from '../src/lib/game/mapCells'
import type { Point } from '../src/lib/game/pose'
import { terrain } from './fixture'

/** A point given as the script gives it, in the exe's space. */
const exe = (x: number, y: number, z: number): Point => ({ x, y: -y / 2, z })

/** The walk on `ground` from `a` to `b` (both the script's), answered in the
 * script's space, to a tenth. */
function walk(ground: ReturnType<typeof terrain>, a: Point, b: Point): [number, number, number] | null {
  const at = surfaceCrossing(cellsOf(ground), a, b)
  if (at === null) return null
  const tenth = (v: number): number => Math.round(v * 10) / 10
  return [tenth(at.x), tenth(-2 * at.y), tenth(at.z)]
}

/** Map A: the cell x 0..512, z 0..512 with its low corner and its far one 400
 * high (word 200), every other vertex 0 — a ridge on the cell's diagonal. */
const DIAGONAL = terrain((x, z) => ((x === 0 && z === 0) || (x === 512 && z === 512) ? 200 : 0))
/** Map B: a ridge across x = 1024, 400 high, flat 0 a cell either side. */
const RIDGE_1024 = terrain((x) => (x === 1024 ? 200 : 0))
/** Map C: a ridge across x = 512, 200 high. */
const RIDGE_512 = terrain((x) => (x === 512 ? 100 : 0))

test('a line from above that dips under a crest between two edges, seen above at both, is not stopped', { tag: '@nodata' }, () => {
  // measured: heightfield-segment.py A — level at 300 from x = −400 to 900 is
  // under the diagonal ridge from x = 128 to 384, above at the edges 0 and
  // 512 and at its end: nothing (0x40BD3C, 0x40BED7..0x40BEF5).
  expect(walk(DIAGONAL, exe(-400, 300, 256), exe(900, 300, 256))).toBeNull()
})

test('a line from on or under the ground, seen above at an edge, is stopped by a ridge further along', { tag: '@nodata' }, () => {
  // measured: heightfield-segment.py B — above at x = 512 (the flag up), under
  // at x = 1024: the cell it came from is asked (0x40BCA5..0x40BD28) and stops
  // it where it went in.
  expect(walk(RIDGE_1024, exe(100, 0, 256), exe(1900, 200, 256))).toEqual([580.3, 53.4, 256])
  expect(walk(RIDGE_1024, exe(100, -50, 256), exe(1900, 200, 256))).toEqual([523.2, 8.8, 256])
  // …and the same line the other way, from above.
  expect(walk(RIDGE_1024, exe(1900, 200, 256), exe(100, 0, 256))).toEqual([1357.2, 139.7, 256])
  // measured: heightfield-segment.py C — from a burst on the flat at x = −100
  // to a pig's centre at (1000, 160) over a ridge 200 high at x = 512.
  expect(walk(RIDGE_512, exe(-100, 0, 100), exe(1000, 160, 100))).toEqual([59.3, 23.2, 100])
  expect(walk(RIDGE_512, exe(-100, 128, 100), exe(1000, 160, 100))).toEqual([362.1, 141.4, 100])
  // …but from x = 100 it is under the ground at the one edge it crosses, and
  // never seen above: nothing (0x40BED5).
  expect(walk(RIDGE_512, exe(100, 0, 100), exe(1000, 160, 100))).toBeNull()
})

test('inside one cell the triangles answer alone, the crossing nearer the end kept', { tag: '@nodata' }, () => {
  // measured: heightfield-segment.py A — no edge crossed, so 0x40AEF0 on the
  // start's cell (0x40BECD); 0x417F20 measures from the end (0x4180D6..
  // 0x4181B8), so of the two crossings the one nearer the end is kept.
  expect(walk(DIAGONAL, exe(50, 300, 256), exe(450, 300, 256))).toEqual([384, 300, 256])
  expect(walk(DIAGONAL, exe(450, 300, 256), exe(50, 300, 256))).toEqual([128, 300, 256])
  // The cell is cut on its low–far diagonal: along z = 400 the line goes in at
  // x = 272, in the z-side half.
  expect(walk(DIAGONAL, exe(50, 300, 400), exe(450, 300, 400))).toEqual([272, 300, 400])
})

test('asked with a fourth argument of 0, an edge found in the ground answers the point on the edge', { tag: '@nodata' }, () => {
  // measured: weapons/fire/scope-zoom-limit.py § 4 — a level ray 300 up over a ridge
  // 600 high along x = 3072 is found in the ground at that line, and 0x40B980 called
  // by the scope's ray test (0x408100, fourth argument 0) writes the point on the
  // edge and asks no triangle (0x40BCCB → 0x40BF96; movement/heightfield-segment.md).
  const ridge = cellsOf(terrain((x) => (x === 3072 ? 300 : 0)))
  const at = groundEdge(ridge, exe(100, 300, 100), exe(8100, 300, 100))
  expect(at).toEqual(exe(3072, 300, 100))
  // …where the triangle test, the fourth argument 1, finds the slope before it.
  const contact = surfaceCrossing(ridge, exe(100, 300, 100), exe(8100, 300, 100))
  expect(contact === null ? null : contact.x).toBeLessThan(3072)
})
