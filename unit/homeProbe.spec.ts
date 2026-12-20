// PHASE 002 (domain) — #646: THE WAY HOME'S PROBE, the box `Pig::MakeForShore`
// sweeps on each tile a ray offers it.
//
// The read is `terrain/boundary.md` § Where it goes, `water/notes.md` § Out of the
// water and § Where no ray finds a shore, `movement/walk-off.md` (the probe 0x478B80)
// and `movement/sweep.md` § The candidates, in the disasm repo. The build is
// lib/game/homeProbe.ts; the walk home's use of it is unit/walkHome.spec.ts.

import { expect, test } from '@playwright/test'

import { FILING_CELL } from '../src/lib/game/filingGrid'
import { PROBE_ACROSS, probeAccepts } from '../src/lib/game/homeProbe'
import { PIG_HEIGHT } from '../src/lib/game/obstacles'
import type { Obstacle, PigBody } from '../src/lib/game/obstacles'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** A spot in the middle of a grid cell, and the pig searching from the same cell. */
const SPOT = { x: -11000, z: 1000 }
const HERE = { x: -11500, z: 1000 }

/** A box standing on ground at `ground` (game Y-down), `half` each side of (x, z) on
 * the flat and `tall` high, never turned. */
const box = (x: number, z: number, half: number, ground = 0, tall = 200, lift = 0): Obstacle => ({
  id: 1,
  x,
  z,
  top: ground - lift - tall,
  bottom: ground - lift,
  halfX: half,
  halfZ: half,
  turn: 0,
  sloped: false
})

const accepts = (boxes: Obstacle[], pigs: PigBody[] = [], ground = 0, filed = HERE): boolean =>
  probeAccepts(SPOT, ground, filed, boxes, pigs)

test('R2 the landscape alone never refuses', { tag: '@nodata' }, () => {
  // exe: movement/walk-off.md, 0x478C4C..0x478C61 — nothing hit, or the one hit the
  // landscape's body, is an answer of 1.
  expect(accepts([])).toBe(true)
  expect(accepts([], [], -900)).toBe(true)
})

test('R1 the probe is 256 across, not the pig', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x472FA6 and 0x472FDB — 256.0 on x and z, halved by
  // 0x405650 (0x4BC08C): 128 each side of the tile's centre.
  expect(PROBE_ACROSS / 2).toBe(128)
  // A rock whose face is 120 from the centre: inside the probe's 128, outside the
  // walking pig's own side (80, 0x466F19), which the search used to ask.
  expect(PIG_SIDE).toBeLessThan(120)
  expect(accepts([box(SPOT.x + 170, SPOT.z, 50)])).toBe(false)
  expect(accepts([box(SPOT.x, SPOT.z - 170, 50)])).toBe(false)
  // R2: 140 off, past the probe's face, the tile is taken.
  expect(accepts([box(SPOT.x + 190, SPOT.z, 50)])).toBe(true)
})

test('R1 the probe is a box: its corner reaches as far as its sides', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md § A pig's box is not turned — the probe's box lies
  // along the world's axes, and a box meets a box by faces, edges and corners.
  // 120 off on both axes is 170 off on the diagonal, past any round body of 128.
  expect(accepts([box(SPOT.x + 170, SPOT.z + 170, 50)])).toBe(false)
  expect(accepts([box(SPOT.x + 190, SPOT.z + 170, 50)])).toBe(true)
})

test('R1 the probe stands on the tile’s ground, the pig’s height tall', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x472FBB..0x472FE3 — the half-height added to itself, so
  // the pig's own height; movement/collision-box.md, 0x479860 — `GetGroundY` puts the
  // centre that half-height over the landscape under it, the bottom face on it.
  const ground = -900
  // A deck whose underside is higher than the pig is tall: the probe passes under it.
  expect(accepts([box(SPOT.x, SPOT.z, 300, ground, 100, PIG_HEIGHT + 10)], [], ground)).toBe(true)
  // …and one lower than that is in the box.
  expect(accepts([box(SPOT.x, SPOT.z, 300, ground, 100, PIG_HEIGHT - 10)], [], ground)).toBe(false)
  // A rock on that ground is met; the same rock sunk under it is not.
  expect(accepts([box(SPOT.x, SPOT.z, 50, ground)], [], ground)).toBe(false)
  expect(accepts([box(SPOT.x, SPOT.z, 50, ground + 300)], [], ground)).toBe(true)
})

test('R1 another pig in the probe’s box refuses the tile', { tag: '@nodata' }, () => {
  // exe: movement/walk-off.md, 0x478B80 — it answers 0 for an object in the box,
  // another pig among them. 200 off, the pig's side (80) is 120 from the centre.
  expect(accepts([], [{ x: SPOT.x + 200, z: SPOT.z, y: 0 }])).toBe(false)
  // R2: 220 off it is 140, past the probe's 128.
  expect(accepts([], [{ x: SPOT.x + 220, z: SPOT.z, y: 0 }])).toBe(true)
  // A pig standing on a roof far over the tile is not in it either.
  expect(accepts([], [{ x: SPOT.x, z: SPOT.z, y: -PIG_HEIGHT - 10 }])).toBe(true)
})

test('R1 the sweep meets only what is filed around the pig, not around the tile', { tag: '@nodata' }, () => {
  // exe: movement/sweep.md § The candidates, 0x406830 and 0x40686D — the objects filed in
  // the searching pig's own cell of 2048 and the eight around it; water/notes.md § Where
  // no ray finds a shore — a prop filed farther off is never a candidate.
  expect(FILING_CELL).toBe(2048)
  const rock = [box(SPOT.x, SPOT.z, 50)]
  // SPOT is in column 2 of the grid ((x + 0x4000) >> 11, 0x4A75B0).
  expect(accepts(rock, [], 0, { x: SPOT.x - FILING_CELL, z: SPOT.z })).toBe(false)
  // Filed two cells off, the rock on the tile is never met, and the tile is taken.
  expect(accepts(rock, [], 0, { x: SPOT.x + 2 * FILING_CELL, z: SPOT.z })).toBe(true)
  expect(accepts(rock, [], 0, { x: SPOT.x, z: SPOT.z - 2 * FILING_CELL })).toBe(true)
  // The same for a pig.
  const standing = [{ x: SPOT.x, z: SPOT.z, y: 0 }]
  expect(accepts([], standing, 0, { x: SPOT.x - FILING_CELL, z: SPOT.z })).toBe(false)
  expect(accepts([], standing, 0, { x: SPOT.x + 2 * FILING_CELL, z: SPOT.z })).toBe(true)
})
