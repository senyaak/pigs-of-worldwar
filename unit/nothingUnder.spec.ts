// PHASE 002 (domain) — whether a pig's box, put 32 lower, meets the GROUND
// (lib/game/nothingUnder.ts). Pure.
//
// `[exe]` movement/walk-off.md: `TryMove`'s step down sweeps the moved box 32
// lower (0x47956F, 32.0 at 0x4BD340); the box is 80, 160, 80 about the body, never turned
// (movement/pig-ground-step.md, 0x4BC070), and the landscape is met when a
// corner has the ground under it at or above it, both whole (0x40E80C).

import { test, expect } from '@playwright/test'

import { groundWithin } from '../src/lib/game/nothingUnder'
import { PIG_HALF } from '../src/lib/game/pigBox'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

const groundOf = (query: TerrainQuery) => (x: number, z: number): number => query.height(x, z)

/** A plane rising `degrees` along +z through the origin, held inside what a
 * vertex's 16 bits can carry. */
const plane = (degrees: number): TerrainQuery => {
  const grade = Math.tan((degrees * Math.PI) / 180)
  return terrain((_x, z) => Math.max(-8000, Math.min(8000, z * grade)))
}

/** A peak 1000 high on the vertex at the origin, flat ground everywhere else:
 * the ground falls away under every side of a pig standing on its top. */
const PEAK = terrain((x, z) => (x === 0 && z === 0 ? 1000 : 0))

test('the box is the exe’s pig box', { tag: '@nodata' }, () => {
  // exe: movement/pig-ground-step.md, 0x4BC070 — half-extents 80, 160, 80;
  // turns/drop-and-shove.md, 0x47D8A1 — the same box 0x47D800 sweeps.
  expect(PIG_HALF).toEqual([80, 160, 80])
})

test('on a plane at any grade the box meets the ground: its uphill corners touch', { tag: '@nodata' }, () => {
  // exe: movement/walk-off.md § The walk's one fall — on a plane the trailing
  // corners stand over ground at least as high; it takes a crest.
  for (const degrees of [0, 10, 20, 45, 60, 80]) {
    const query = plane(degrees)
    expect(groundWithin(groundOf(query), 0, 0, query.height(0, 0)), `${degrees}°`).toBe(true)
  }
})

test('on the lip of a cliff the box meets the high ground behind it', { tag: '@nodata' }, () => {
  // High ground up to z = 0, then 1000 down over the next tile: the centre at the
  // lip, the two front corners over the face, the two back ones on the top.
  const cliff = terrain((_x, z) => (z <= 0 ? 1000 : 0))
  expect(groundWithin(groundOf(cliff), 0, 0, cliff.height(0, 0))).toBe(true)
})

test('on a peak the box meets nothing: all four bottom corners over ground more than 32 down', { tag: '@nodata' }, () => {
  // exe: movement/walk-off.md § The walk's one fall — "nothing" twice is every
  // bottom corner over ground more than 32 lower: it takes a crest or a peak.
  expect(groundWithin(groundOf(PEAK), 0, 0, PEAK.height(0, 0))).toBe(false)
})

test('32 is the line: ground 32 under the corners holds, 34 does not', { tag: '@nodata' }, () => {
  const flat = terrain(() => 0)
  // The fixture's heights are the PMG's, halved from the exe's (lib/game/terrain.ts,
  // `fromExeY`): feet 16 over the ground are 32 in the exe's units, 17 are 34.
  // exe: 0x47956F, 0x4BD340 — the box 32 lower; 0x40E80C — a corner counts with
  // the ground AT it, so exactly 32 down still meets the ground.
  expect(groundWithin(groundOf(flat), 0, 0, -16), '32 down').toBe(true)
  expect(groundWithin(groundOf(flat), 0, 0, -17), '34 down').toBe(false)
})
