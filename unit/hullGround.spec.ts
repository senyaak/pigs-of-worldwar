// WHETHER A HULL'S BOX MEETS THE GROUND — the ground half of `[veh+0x105]`
// (lib/game/hullGround.ts). Pure: the ground is a function.
//
// `[exe]` objects/vehicle-collision.md § The contact gather: the flag is 1 only
// on the landscape's record, which the heightfield's box test 0x40E6D0 makes
// when it counts a corner — one of the eight `M·(±a, ±b, ±c)` about the body
// (0x405810) whose whole height is at or under `Map::SampleHeight` there
// (0x40E7FD, 0x40E80C; movement/pig-ground-step.md § 0x40E6D0, whole). The box
// is the collider: a TANK's half-extents 352 / 192 / 192 against its probes'
// 96 down (§ The body and its box, 0x499D17..0x499D33).

import { test, expect } from '@playwright/test'

import { boxOnGround } from '../src/lib/game/hullGround'
import { leanBasis } from '../src/lib/game/hullFrame'
import type { HullTilt } from '../src/lib/game/hullFrame'
import { leanStep, levelLean } from '../src/lib/game/hullLean'
import type { Ground } from '../src/lib/game/hullLean'
import { setDownBody, setDownGround } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { fromExeY, toExeY } from '../src/lib/game/terrain'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { terrain } from './fixture'

const TANK = 3
const tank = HULL_SHAPES[TANK]
/** Model +x along world +x (lib/game/obstacles.ts: `(cos turn, −sin turn)`). */
const here = { x: 0, z: 0, turn: 0 }

/** A plane rising `slope` exe units a unit along x, whole in the exe's units
 * as `Map::SampleHeight` answers, in game units Y-down. */
const plane =
  (slope: number): Ground =>
  (x) =>
    fromExeY(0 - Math.trunc(slope * x))

/** How deep the deepest of the four bottom corners stands under the ground,
 * in the exe's whole units: positive under, negative when all four are over. */
function deepestUnder(y: number, tilt: HullTilt, ground: Ground): number {
  const rotate = leanBasis(here.turn, tilt)
  const depths: number[] = []
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = rotate({ x: sx * tank.along, y: tank.up, z: sz * tank.across })
      const corner = Math.trunc(-toExeY(y + p.y))
      depths.push(-toExeY(ground(Math.trunc(here.x + p.x), Math.trunc(here.z + p.z))) - corner)
    }
  }
  return Math.max(...depths)
}

/** A TANK set down once and leaned once from `tilt`, at `here`: the pose a
 * settle frame's gather 0x49D679 meets (set down 0x49D649, leaned 0x49D655). */
function settledOnce(tilt: HullTilt, ground: Ground): { y: number; tilt: HullTilt } {
  const lean = { ...levelLean(), ...tilt }
  const y = setDownBody(here, lean, tank, ground, 0)
  leanStep(lean, here, tank, ground, 1)
  return { y, tilt: { pitch: lean.pitch, roll: lean.roll } }
}

test.describe('the ground half: a corner of the collider at or under the ground', () => {
  test('on a plane slope along it, set down and leaned, a TANK has a corner in the ground', { tag: '@nodata' }, () => {
    for (const slope of [0.05, 0.1, 0.2]) {
      const ground = plane(slope)
      const { y, tilt } = settledOnce({ pitch: 0, roll: 0 }, ground)
      // exe: 0x40E80C counts it — the box reaches 192 under the body and the
      // probes 96 (objects/vehicle-collision.md, the table), so the bottom face
      // lies under the probes' ground and the uphill corners deeper still.
      expect(boxOnGround({ ...here, y, ...tilt }, tank, ground)).toBe(true)
      expect(deepestUnder(y, tilt, ground)).toBeGreaterThan(96)
    }
  })

  test('on the flat, whatever lean it brings, a TANK has a corner in the ground', { tag: '@nodata' }, () => {
    const flat = plane(0)
    for (const pitch of [-3, -6, -11, -23, -120]) {
      for (const roll of [0, 40]) {
        const { y, tilt } = settledOnce({ pitch, roll }, flat)
        // exe: 0x40E80C — the bottom face holds a point 96 (hull frame) under
        // each probe, so its lowest corner is under the lowest probe, which
        // the set-down put on the ground (0x49E720).
        expect(boxOnGround({ ...here, y, ...tilt }, tank, flat)).toBe(true)
      }
    }
  })

  test('on a peak that falls away under all four bottom corners, no corner counts', { tag: '@nodata' }, () => {
    // One vertex 2000 up at the TANK's centre, flat 0 a tile (512) round it:
    // the probes stand near the top, the corners 352 along and 192 across out.
    const query = terrain((x, z) => (x === 0 && z === 0 ? 2000 : 0))
    const ground = setDownGround(cellsOf(query))
    const y = setDownBody(here, levelLean(), tank, ground, 0)
    // exe: 0x40E86C — none counted, no landscape record, the flag left 0.
    expect(boxOnGround({ ...here, y, pitch: 0, roll: 0 }, tank, ground)).toBe(false)
    expect(deepestUnder(y, { pitch: 0, roll: 0 }, ground)).toBeLessThan(0)
  })

  test('a corner exactly on the ground counts; one a whole unit over it does not', { tag: '@nodata' }, () => {
    const flat = plane(0)
    // A level TANK whose bottom face is at the exe's height 0, then 1 over it.
    const bottomAt = (exe: number): number => fromExeY(-exe) - tank.up
    // exe: 0x40E80C — a corner whose ground is at or above it counts.
    expect(boxOnGround({ ...here, y: bottomAt(0), pitch: 0, roll: 0 }, tank, flat)).toBe(true)
    expect(boxOnGround({ ...here, y: bottomAt(1), pitch: 0, roll: 0 }, tank, flat)).toBe(false)
    // …and the corner's height is cut toward zero first (0x4AE390): 0.5 over
    // is the whole 0, counted.
    expect(boxOnGround({ ...here, y: bottomAt(0.5), pitch: 0, roll: 0 }, tank, flat)).toBe(true)
  })
})
