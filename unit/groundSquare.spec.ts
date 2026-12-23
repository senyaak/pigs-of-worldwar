// PHASE 002 (domain) — a square of art laid on the ground: where it is cut and
// how each piece sits. Pure, no Electron.
//
// Every number is the exe's: the shadow's 0x44EBA0 (`library/shadow.md`) and the
// ground marks' builders (`effects/hoof-print.md`) lay theirs the same way.

import { test, expect } from '@playwright/test'

import { SQUARE_LIFT, everyCut, laySquare, squareCuts } from '../src/lib/game/groundSquare'
import { terrain } from './fixture'

/** Flat ground at elevation 0: game y 0 everywhere. */
const FLAT = (): number => 0

test('the square is cut once per axis at the tile line it crosses', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The cut at the tile edges, 0x44EC4D..0x44ED76;
  // effects/hoof-print.md § Type 3, 0x44BD31..0x44BE04, the same cut.
  expect(squareCuts(800, 49)).toEqual([751, 849])
  expect(squareCuts(1000, 49 + 50)).toEqual([901, 1024, 1099])
  expect(squareCuts(10, 49)).toEqual([-39, 0, 59])
  expect(squareCuts(-10, 49)).toEqual([-59, 0, 39])
  expect(squareCuts(-1000, 49)).toEqual([-1049, -1024, -951])
  // An edge exactly on a line is cut there anyway, into a piece of no width.
  expect(squareCuts(463, 49)).toEqual([414, 512, 512])
  // One piece, two, or four.
  expect(laySquare(1000, 1000, 20, FLAT).pieces).toHaveLength(1)
  expect(laySquare(1020, 1000, 20, FLAT).pieces).toHaveLength(2)
  expect(laySquare(1020, 1020, 20, FLAT).pieces).toHaveLength(4)
})

test('every corner sits on the ground under it, 5 up, so a piece follows its tile', { tag: '@nodata' }, () => {
  // exe: library/shadow.md § The pieces on the ground, 0x44EE45..0x44EE97 —
  // Map::SampleHeight at that corner, plus 5; effects/hoof-print.md § Type 3, 0x44BED3..0x44BEE9.
  expect(SQUARE_LIFT).toBe(5)
  // A ridge along x = 1024: up 100 on one side of it per tile, flat on the other.
  const query = terrain((x) => (x > 1024 ? ((x - 1024) / 512) * 100 : 0))
  const ground = (x: number, z: number): number => query.height(x, z)
  const laid = laySquare(1000, 300, 49, ground)
  expect(laid.pieces).toHaveLength(2)
  for (const piece of laid.pieces) {
    for (const corner of piece) expect(corner.y).toBeCloseTo(ground(corner.x, corner.z) - SQUARE_LIFT, 6)
  }
  // The fold: the far piece's outer edge is up the slope, the near piece flat.
  const [near, far] = laid.pieces
  expect(near.every((corner) => corner.y === -SQUARE_LIFT)).toBe(true)
  expect(Math.min(...far.map((corner) => corner.y))).toBeLessThan(-SQUARE_LIFT)
  // The image runs over the whole square, each piece carrying its share.
  expect(near[0]).toMatchObject({ u: 0, v: 0 })
  expect(far[2]).toMatchObject({ u: 1, v: 1 })
  expect(near[2].u).toBeCloseTo((1024 - 951) / 98, 9)
})

test('a square of many tiles is cut at every line it crosses, eight points at most', { tag: '@nodata' }, () => {
  // exe: effects/blast-scorch.md § The builder, 0x44C0EB..0x44C1AF.
  expect(everyCut(100, 400, 8)).toEqual([100, 400])
  expect(everyCut(-700, 500, 8)).toEqual([-700, -512, 0, 500])
  // An end on a line is one point, and no piece of no width comes with it.
  expect(everyCut(0, 1024, 8)).toEqual([0, 512, 1024])
  expect(everyCut(-512, 100, 8)).toEqual([-512, 0, 100])
  // The eighth is the last (0x44C122): the far end is not reached.
  expect(everyCut(1, 3585, 8)).toEqual([1, 512, 1024, 1536, 2048, 2560, 3072, 3584])
  expect(everyCut(0, 3584, 8)).toEqual([0, 512, 1024, 1536, 2048, 2560, 3072, 3584])
})
