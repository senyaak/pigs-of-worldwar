// A HULL IS SET DOWN on the highest ground under its five probes
// (lib/game/hullSetDown.ts). Pure: the ground is a function.
//
// Every number is `objects/vehicle-collision.md` § Setting the hull down: the
// probe loop (0x49E378..0x49E4D4) and its table (0x4D94F8), the set-down
// 0x49E720, and § Does a hull fall? for the move that nothing limits.

import { test, expect } from '@playwright/test'

import { HULL_SHAPES } from '../src/lib/game/hullBody'
import { levelLean } from '../src/lib/game/hullLean'
import type { Ground } from '../src/lib/game/hullLean'
import { hullProbes } from '../src/lib/game/hullProbes'
import { setDownBody, setDownBox, setDownInPlace } from '../src/lib/game/hullSetDown'
import type { Building } from '../src/lib/game/indoors'

const TANK = 3
const tank = HULL_SHAPES[TANK]
const level = levelLean()
/** Model +x along world +x (lib/game/obstacles.ts: `(cos turn, −sin turn)`). */
const here = { x: 0, z: 0, turn: 0 }

/** Flat ground at `height` (Y-down), raised to `bump` within 8 of each spot. */
const bumps =
  (height: number, bump: number, spots: readonly (readonly [number, number])[]): Ground =>
  (x, z) =>
    spots.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < 8) ? bump : height

test.describe('the five probes', () => {
  test("a TANK's: its centre, and corners 96 along it and 176 across it, 96 down", { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, the probe loop — half of [+0x190]
    // (192, the extent ACROSS the hull) on x, half of [+0x198] (352, along)
    // on z, half of [+0x194] (192) down; the table at 0x4D94F8 in its order.
    expect(hullProbes(tank)).toEqual([
      { x: 0, y: 96, z: 0 },
      { x: -96, y: 96, z: -176 },
      { x: -96, y: 96, z: 176 },
      { x: 96, y: 96, z: -176 },
      { x: 96, y: 96, z: 176 }
    ])
  })
})

test.describe('set down', () => {
  test('on flat ground the body stands half its depth, 96, above it', { tag: '@nodata' }, () => {
    // exe: 0x49E720 — the least clearance is taken off, so the probes, 96
    // under the body (0x499D1F: [+0x194] = 192), touch the ground.
    expect(setDownBody(here, level, tank, () => -500)).toBe(-500 - 96)
  })

  test('…and the box stands with its BOTTOM on that ground', { tag: '@nodata' }, () => {
    // The remake's stand, measured: every shipped flat placement has its
    // record's box bottom on the ground (docs/facts/vehicles.md).
    expect(setDownBox(here, level, tank, 384, () => -500)).toEqual({ top: -500 - 384, bottom: -500 })
  })

  test('the HIGHEST ground under any of the five wins', { tag: '@nodata' }, () => {
    // exe: 0x49E734 — m is the least of the five clearances: the probe over
    // the highest ground. One corner over a rise lifts the whole hull.
    const ground = bumps(0, -50, [[96, 176]])
    expect(setDownBody(here, level, tank, ground)).toBe(-50 - 96)
    // …and the centre probe counts too.
    expect(setDownBody(here, level, tank, bumps(0, -70, [[0, 0]]))).toBe(-70 - 96)
  })

  test('the patch is turned a quarter round from the hull: 176 across, not along', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § The body and its ellipsoid — the
    // probes use [+0x190] for x and [+0x198] for z, the other way round from
    // the collider. A rise 176 along the hull's x is under no probe.
    expect(setDownBody(here, level, tank, bumps(0, -50, [[176, 96]]))).toBe(-96)
    // Turned a quarter, the same rise is under one.
    expect(setDownBody({ ...here, turn: Math.PI / 2 }, level, tank, bumps(0, -50, [[176, -96]]))).toBe(-50 - 96)
  })

  test('nothing limits the move: a hull over a pit 5000 deep is at its floor', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Does a hull fall? — "however far
    // below or above"; no velocity is involved.
    expect(setDownBody(here, level, tank, () => 5000)).toBe(5000 - 96)
    expect(setDownBody(here, level, tank, () => -5000)).toBe(-5000 - 96)
  })

  test('a leaning hull sets down on its turned probes', { tag: '@nodata' }, () => {
    // exe: 0x49E4D4 — each probe goes through the body's rotation. Nose up a
    // quarter of 4096ths' worth turns the probes, so flat ground meets them
    // higher than the level hull's 96: a lean only ever lifts it.
    const leaning = { pitch: -100, roll: 0 }
    expect(setDownBody(here, leaning, tank, () => 0)).toBeLessThan(-96)
  })

  test('in place: a hull keeps its x, z and turn and only its height changes', { tag: '@nodata' }, () => {
    const one = {
      kind: TANK,
      lean: levelLean(),
      box: { id: 1, x: 300, z: -200, turn: 0.4, top: -1000, bottom: -616, halfX: 320, halfZ: 192, sloped: false, surface: null }
    } as Pick<Building, 'box' | 'kind' | 'lean'>
    expect(setDownInPlace(one, () => -100)).toEqual({ x: 300, z: -200, turn: 0.4, top: -484, bottom: -100 })
  })
})
