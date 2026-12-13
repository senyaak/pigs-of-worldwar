// A HULL IS SET DOWN on the highest ground under its five probes
// (lib/game/hullSetDown.ts). Pure: the ground is a function.
//
// Every number is `objects/vehicle-collision.md` § Setting the hull down: the
// probe loop (0x49E378..0x49E4D4) and its table (0x4D94F8), the set-down
// 0x49E720, and § Does a hull fall? for the move that nothing limits.

import { test, expect } from '@playwright/test'

import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { levelLean } from '../src/lib/game/hullLean'
import type { Ground } from '../src/lib/game/hullLean'
import { hullProbes } from '../src/lib/game/hullProbes'
import { probesBody, setDownBody, setDownBox, setDownGround, setDownInPlace, wholeSetDown } from '../src/lib/game/hullSetDown'
import type { Building } from '../src/lib/game/indoors'
import { cellsOf } from '../src/lib/game/mapCells'
import { fromExeY, toExeY } from '../src/lib/game/terrain'
import { terrain } from './fixture'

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
    expect(probesBody(here, level, tank, () => -500)).toBe(-500 - 96)
    expect(setDownBody(here, level, tank, () => -500, 0)).toBe(-500 - 96)
  })

  test('…and the box stands with its BOTTOM on that ground', { tag: '@nodata' }, () => {
    // The remake's stand, measured: every shipped flat placement has its
    // record's box bottom on the ground (docs/facts/vehicles/set-down-and-lean.md).
    expect(setDownBox(here, level, tank, 384, () => -500, 0)).toEqual({ top: -500 - 384, bottom: -500 })
  })

  test('the HIGHEST ground under any of the five wins', { tag: '@nodata' }, () => {
    // exe: 0x49E734 — m is the least of the five clearances: the probe over
    // the highest ground. One corner over a rise lifts the whole hull.
    const ground = bumps(0, -50, [[96, 176]])
    expect(probesBody(here, level, tank, ground)).toBe(-50 - 96)
    // …and the centre probe counts too.
    expect(probesBody(here, level, tank, bumps(0, -70, [[0, 0]]))).toBe(-70 - 96)
  })

  test('the patch is turned a quarter round from the hull: 176 across, not along', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § The body and its box — the
    // probes use [+0x190] for x and [+0x198] for z, the other way round from
    // the collider. A rise 176 along the hull's x is under no probe.
    expect(probesBody(here, level, tank, bumps(0, -50, [[176, 96]]))).toBe(-96)
    // Turned a quarter, the same rise is under one.
    expect(probesBody({ ...here, turn: Math.PI / 2 }, level, tank, bumps(0, -50, [[176, -96]]))).toBe(-50 - 96)
  })

  test('nothing limits the move: a hull over a pit 5000 deep is at its floor', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Does a hull fall? — "however far
    // below or above"; no velocity is involved.
    expect(probesBody(here, level, tank, () => 5000)).toBe(5000 - 96)
    expect(probesBody(here, level, tank, () => -5000)).toBe(-5000 - 96)
  })

  test('a leaning hull sets down on its turned probes', { tag: '@nodata' }, () => {
    // exe: 0x49E4D4 — each probe goes through the body's rotation. Nose up a
    // quarter of 4096ths' worth turns the probes, so flat ground meets them
    // higher than the level hull's 96: a lean only ever lifts it.
    const leaning = { pitch: -100, roll: 0 }
    expect(probesBody(here, leaning, tank, () => 0)).toBeLessThan(-96)
  })

  test('in place: a hull keeps its x, z and turn and only its height changes', { tag: '@nodata' }, () => {
    const one = {
      kind: TANK,
      lean: levelLean(),
      box: { id: 1, x: 300, z: -200, turn: 0.4, top: -1000, bottom: -616, halfX: 320, halfZ: 192, sloped: false }
    } as Pick<Building, 'box' | 'kind' | 'lean'>
    expect(setDownInPlace(one, () => -100)).toEqual({ x: 300, z: -200, turn: 0.4, top: -484, bottom: -100 })
  })
})

test.describe('R2 the height is written back as a WHOLE number', () => {
  // exe: objects/vehicle-collision.md § The contact gather and § Setting the
  // hull down — the gather cuts the body's height toward zero (0x49E3EB, by
  // 0x4AE390, which truncates) and each clearance again (0x49E53D); 0x49E720
  // takes the least off the height cut toward zero (0x49E762, 0x49E767) and
  // writes that whole number back (0x49E769..0x49E783). So the stored height
  // is `w − trunc(w − asked)`, `w` the old height's whole part — all in the
  // exe's heights, which are twice ours (lib/game/terrain.ts, `HEIGHT_SCALE`
  // 1, `fromExeY` halves): whole in the exe is a multiple of 0.5 here.

  test('WHEN the probes ask for a height with a fraction THEN it is stored whole in the exe’s units', { tag: '@nodata' }, () => {
    // Ground at −500.6 (Y-down) asks for the body at −596.6: the exe's −1193.2.
    const ground = (): number => -500.6
    expect(probesBody(here, level, tank, ground)).toBeCloseTo(-596.6, 9)
    expect(toExeY(-596.6)).toBeCloseTo(-1193.2, 9)
    // From 0, below it: w − asked = 1193.2 of the exe's, cut to 1193, so
    // −1193, which is −596.5 of ours — 0.1 short of where it was asked, on
    // the side it came from (not −596, a cut in our own units).
    expect(setDownBody(here, level, tank, ground, 0)).toBe(-596.5)
    expect(setDownBody(here, level, tank, ground, 0)).toBe(fromExeY(-1193))
    // From −1000 (the exe's −2000), above it: w − asked = −806.8, cut toward
    // zero to −806, so −1194, which is −597 — 0.4 short, again on the side it
    // came from (not floor, not round).
    expect(setDownBody(here, level, tank, ground, -1000)).toBe(-597)
    // Already standing where it is asked: its own whole part, −1193 of the
    // exe's, −596.5.
    expect(setDownBody(here, level, tank, ground, -596.6)).toBe(-596.5)
  })

  test('…the cut, alone', { tag: '@nodata' }, () => {
    // exe: 0x4AE390 — the FPU's rounding set to truncate (control word | 0xC00).
    expect(wholeSetDown(0, -596.6)).toBe(-596.5)
    expect(wholeSetDown(-1000, -596.6)).toBe(-597)
    expect(wholeSetDown(0, 596.6)).toBe(596.5)
    expect(wholeSetDown(1000, 596.6)).toBe(597)
    // The old height's fraction is cut first (0x49E762): from 10.9, the exe's
    // 21.8, it is 21, 10.5 of ours, even asked to stay at 10.9.
    expect(wholeSetDown(10.9, 10.9)).toBe(10.5)
    // The least step is one of the exe's units, half of ours: asked 0.75 (the
    // exe's 1.5) from 0, it goes to 0.5.
    expect(wholeSetDown(0, 0.75)).toBe(0.5)
    // A height whole in the exe's units is stored as it is.
    expect(wholeSetDown(-37.25, -596)).toBe(-596)
    expect(wholeSetDown(-37.25, -596.5)).toBe(-596.5)
  })

  test('…in place, and the box follows the whole body', { tag: '@nodata' }, () => {
    // The body before is the probes' depth, 96, over the box's bottom; it is
    // set down from there (0x49E241, 0x49D649).
    const one = {
      kind: TANK,
      lean: levelLean(),
      box: { id: 1, x: 300, z: -200, turn: 0.4, top: -1000, bottom: -616, halfX: 320, halfZ: 192, sloped: false }
    } as Pick<Building, 'box' | 'kind' | 'lean'>
    // From −712 (the exe's −1424), above it (Y-down): asked −196.25 (−392.5),
    // w − asked = −1031.5, cut toward zero to −1031, so the body is −393 of
    // the exe's, −196.5, and the bottom −100.5.
    expect(setDownInPlace(one, () => -100.25)).toEqual({ x: 300, z: -200, turn: 0.4, top: -484.5, bottom: -100.5 })
  })
})

test.describe('R1 (#518) a probe asks the ground at a whole x and z', () => {
  // exe: objects/vehicle-collision.md § The contact gather — the body's x and
  // z cut toward zero (0x49E3C5, 0x49E410), the probe's x and z on them cut
  // again (0x49E50F, 0x49E51D), all by 0x4AE390, which truncates.

  /** Every point a set-down asks the ground at. */
  const asking = (): { ground: Ground; asked: [number, number][] } => {
    const asked: [number, number][] = []
    const ground: Ground = (x, z) => {
      asked.push([x, z])
      return -500
    }
    return { ground, asked }
  }

  test('WHEN the hull stands at a fraction THEN each probe asks at whole x and z, cut toward zero', { tag: '@nodata' }, () => {
    const { ground, asked } = asking()
    probesBody({ x: 10.75, z: -20.5, turn: 0 }, level, tank, ground)
    // Five probes, the centre first (the table at 0x4D94F8): at the body's
    // x and z cut toward zero, 10 and −20 — not −21, a floor.
    // The corners 96 along x and 176 along z from there (the probe loop,
    // 0x49E378..0x49E4D4): whole too.
    expect(asked).toEqual([
      [10, -20],
      [-86, -196],
      [-86, 156],
      [106, -196],
      [106, 156]
    ])
  })

  test('WHEN a rise begins inside the fraction THEN the probe does not stand on it', { tag: '@nodata' }, () => {
    // Ground 100 up from x = 106.5 on (Y-down −100), 0 before it. The hull at
    // x = 10.75: its +x corners stand at 106.75, on the rise, but ask at 106,
    // before it — so the body is set 96 over the low ground, not the rise.
    const rise: Ground = (x) => (x >= 106.5 ? -100 : 0)
    expect(probesBody({ x: 10.75, z: 0, turn: 0 }, level, tank, rise)).toBe(-96)
    // …and on the negative side the cut is toward zero too: at x = −10.75
    // the −x corners ask at −10 − 96 = −106, short of a rise from −106.5.
    const fall: Ground = (x) => (x <= -106.5 ? -100 : 0)
    expect(probesBody({ x: -10.75, z: 0, turn: 0 }, level, tank, fall)).toBe(-96)
  })

  test('WHEN its probes turn to a fraction THEN each is cut toward zero again', { tag: '@nodata' }, () => {
    const { ground, asked } = asking()
    // Turned 0.5 and leaned: no probe's offset is whole.
    probesBody({ x: 10.75, z: -20.5, turn: 0.5 }, { pitch: 40, roll: -30 }, tank, ground)
    expect(asked).toHaveLength(5)
    for (const [x, z] of asked) {
      expect(Number.isInteger(x), `x ${x}`).toBe(true)
      expect(Number.isInteger(z), `z ${z}`).toBe(true)
    }
  })
})

test.describe('R1 (#518) the height under a probe is the exe’s whole number', () => {
  // exe: objects/vehicle-collision.md § The contact gather — the probe loop
  // calls `Map::SampleHeight` (0x49E529) at the cut x and z and sign-extends
  // its 16-bit answer (`movsx`, 0x49E52E); terrain/height.md § Two
  // triangles, 0x4A5140, the sampler. Its heights are the exe's, twice ours
  // (`fromExeY` halves them back).

  test('WHEN a probe asks the ground THEN it is the sampler’s whole number, brought back through fromExeY', { tag: '@nodata' }, () => {
    // Ground 100 up at x = 0 and 101 from the next vertex on (x = 512).
    const query = terrain((x) => (x >= 512 ? 101 : 100))
    const probed = setDownGround(cellsOf(query))
    // The remake's plane under x = 352 is 100.6875 up…
    expect(query.height(352, 0)).toBeCloseTo(-100.6875, 9)
    // exe: 0x4A51EC — …and the sampler there is 2·(100 + (1·352 >> 9)) = 200
    // of its units: the product shifted down, then doubled. 100 of ours.
    expect(probed(352, 0)).toBe(fromExeY(-200))
    expect(probed(352, 0)).toBe(-100)
    // The level TANK at x = 256 has probes at x = 160, 256 and 352: all ask
    // for 100 up, so the body stands at −196, not the plane's −196.6875.
    expect(probesBody({ x: 256, z: 0, turn: 0 }, level, tank, probed)).toBe(-196)
    expect(probesBody({ x: 256, z: 0, turn: 0 }, level, tank, (x, z) => query.height(x, z))).toBeCloseTo(-196.6875, 9)
  })

  test('WHEN the ground has a fraction in the exe’s units THEN the set-down stands on the sampler, up to 4 of its units under the plane', { tag: '@nodata' }, () => {
    // One raised vertex, (512, −512), 100 up; every other one 0. The probe
    // at (511, −511) is in the far triangle (fz = 511 ≥ 512 − fx = 1), one
    // unit in from that vertex on both axes.
    const query = terrain((x, z) => (x === 512 && z === -512 ? 100 : 0))
    const probed = setDownGround(cellsOf(query))
    // exe: 0x4A5227, 0x4A523E — its two products, (0 − 100)·1 each, are each
    // shifted down 9: −100/512 floors to −1, twice. So 2·(100 − 1 − 1) = 196
    // of the exe's units, 98 of ours…
    expect(probed(511, -511)).toBe(-98)
    // …where the plane is 100 − 2·100/512 = 99.609375 up: 199.21875 of the
    // exe's. The sampler is under it by 3.21875 — under 4, the bound of two
    // floors of under one stored unit, doubled (0x4A5246).
    expect(query.height(511, -511)).toBeCloseTo(-99.609375, 9)
    expect(toExeY(probed(511, -511) - query.height(511, -511))).toBeCloseTo(3.21875, 9)
    // A TANK centred there, level: its centre probe asks (511, −511) and is the
    // highest of the five, so the body is set down 96 over the sampler's 98,
    // at −194 — not over the plane's 99.609375 (−195.609375, −195.5 whole).
    expect(probesBody({ x: 511, z: -511, turn: 0 }, level, tank, probed)).toBe(-194)
    expect(setDownBody({ x: 511, z: -511, turn: 0 }, level, tank, probed, -194)).toBe(-194)
    expect(setDownBody({ x: 511, z: -511, turn: 0 }, level, tank, (x, z) => query.height(x, z), -194)).toBe(-195.5)
  })

  test('WHEN the sampler’s answer is past 16 bits THEN it is read as its signed low word', { tag: '@nodata' }, () => {
    // exe: 0x49E52E — a signed word read: only the low 16 bits of the sampler's
    // answer, signed. A vertex 20000 up is 40000 of the exe's units, read as
    // 40000 − 65536 = −25536: the ground 12768 of ours DOWN, Y-down positive.
    // No map that places a ground vehicle reaches it
    // (docs/facts/vehicles/set-down-and-lean.md).
    const probed = setDownGround(cellsOf(terrain(() => 20000)))
    expect(probed(0, 0)).toBe(12768)
    // Under the word, the answer is kept: 16000 up is 32000, −16000 of ours.
    expect(setDownGround(cellsOf(terrain(() => 16000)))(0, 0)).toBe(-16000)
  })
})
