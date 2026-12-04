// A HULL LEANS WITH THE GROUND — a pitch and a roll out of four corner probes.
//
// `[exe]` objects/vehicle-collision.md § Setting the hull down and § Where it
// runs: 0x49E610 differences four corner clearances into a slope along the
// hull and one across it, turns each by 64 4096ths per unit of slope, at most
// 120 a frame, cut toward zero; it runs four times when the hull is built, on
// every frame it is driven, and after it stops until `a² + b²` is under 1000.
//
// Every slope here is BUILT: a whole map whose ground is a plane
// (unit/fixture.ts), so the clearances the probes read are exact.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { leanBasis } from '../src/lib/game/hullFrame'
import {
  LEAN_AT_BUILD,
  LEAN_GAIN,
  LEAN_SETTLED,
  LEAN_STEP,
  leanAtBuild,
  leanDriven,
  leanDrivenTo,
  leanSettle,
  leanStep,
  levelLean,
  leansWithGround
} from '../src/lib/game/hullLean'
import type { Ground, HullLean } from '../src/lib/game/hullLean'
import { VEHICLE_NAMES } from '../src/lib/game/vehicles'
import { terrain } from './fixture'

const TANK = HULL_SHAPES[VEHICLE_NAMES.indexOf('TANK')]
const CARRY = HULL_SHAPES[VEHICLE_NAMES.indexOf('CARRY')]

/** A plane rising `east` per unit toward +x and `north` toward +z: the
 * fixture's elevation is up-positive, `height` is game Y-down. */
const slope = (east: number, north: number): Ground => {
  const query = terrain((x, z) => x * east + z * north)
  return (x, z) => query.height(x, z)
}

/** The 4096ths of a circle whose tangent is `rise` — a hull lying along it. */
const along = (rise: number): number => (Math.atan(rise) / (2 * Math.PI)) * 4096

/** A hull standing at the map's middle with its box turned `turn`. */
const at = (turn = 0): { x: number; z: number; turn: number } => ({ x: 0, z: 0, turn })

/** Which way the hull's nose (its +x) points, game Y-down: negative y is up. */
const nose = (turn: number, lean: HullLean): { x: number; y: number; z: number } =>
  leanBasis(turn, lean)({ x: 1, y: 0, z: 0 })

test.describe('one lean, 0x49E610', () => {
  test('on level ground a hull does not lean', { tag: '@nodata' }, () => {
    const lean = levelLean()
    expect(leanStep(lean, at(), TANK, slope(0, 0), 1)).toBe(0)
    expect(lean.pitch).toBe(0)
    expect(lean.roll).toBe(0)
  })

  test('a slope along the hull pitches it by 64 per unit of slope', { tag: '@nodata' }, () => {
    const lean = levelLean()
    // A quarter rise toward the nose: the two nose probes stand 192 ahead of
    // the two tail ones and see 48 less clearance each, so the slope is −1/4.
    // exe: objects/vehicle-collision.md, 0x49E668 — times 64.0 (0x4BD588).
    expect(LEAN_GAIN).toBe(64)
    const answer = leanStep(lean, at(), TANK, slope(1 / 4, 0), 1)
    expect(lean.pitch).toBeCloseTo(-16, 9)
    expect(lean.roll).toBeCloseTo(0, 9)
    // …and the return is `a² + b²` (0x49E6FE..0x49E70E).
    expect(answer).toBeCloseTo(16 * 16, 6)
    // The nose went UP, toward the ground that rises ahead of it.
    expect(nose(0, lean).y).toBeLessThan(0)
  })

  test('a slope across the hull rolls it, measured over its length', { tag: '@nodata' }, () => {
    const lean = levelLean()
    // The corner probes stand ±176 across a TANK (its `[+0x198]` halved, the
    // patch turned a quarter round): a quarter rise toward +z is 88 less
    // clearance on that side, over a spacing of 352.
    // exe: objects/vehicle-collision.md, 0x49E650..0x49E664 and 0x49E6B7.
    leanStep(lean, at(), TANK, slope(0, 1 / 4), 1)
    expect(lean.pitch).toBeCloseTo(0, 9)
    expect(lean.roll).toBeCloseTo(16, 9)
    // The +z side came up.
    expect(leanBasis(0, lean)({ x: 0, y: 0, z: 1 }).y).toBeLessThan(0)
  })

  test('each turn is clamped to 120 a frame', { tag: '@nodata' }, () => {
    // Three in one is 192 before the clamp, on both axes at once.
    // exe: objects/vehicle-collision.md, 0x4BD58C / 0x4BD590 — ±120.0.
    expect(LEAN_STEP).toBe(120)
    const lean = levelLean()
    const answer = leanStep(lean, at(), TANK, slope(3, 3), 1)
    expect(lean.pitch).toBeCloseTo(-120, 9)
    expect(lean.roll).toBeCloseTo(120, 9)
    // The return is of the CLAMPED turns (0x49E6FE reads them back).
    expect(answer).toBeCloseTo(2 * 120 * 120, 6)
  })

  test('…and cut toward zero, so a slope under 1/64 never leans a hull', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, 0x49E6A8 / 0x49E6F3 — the turn goes
    // through 0x4AE390, which stores an integer with the rounding set to chop.
    const lean = levelLean()
    for (let i = 0; i < 20; i++) leanStep(lean, at(), TANK, slope(1 / 100, 0), 1)
    expect(lean.pitch).toBe(0)
    // 1.5 of a turn is one.
    const once = levelLean()
    leanStep(once, at(), TANK, slope(1.5 / 64, 0), 1)
    expect(once.pitch).toBeCloseTo(-1, 9)
  })

  test("the probes ride the hull's yaw: turned a quarter, the same slope is a roll", { tag: '@nodata' }, () => {
    // Box turn π/2 sends the model's +z to world +x (lib/game/obstacles.ts), so
    // ground rising toward +x is rising to the hull's +z side.
    const lean = levelLean()
    leanStep(lean, at(Math.PI / 2), TANK, slope(1 / 4, 0), 1)
    expect(lean.pitch).toBeCloseTo(0, 9)
    expect(lean.roll).toBeCloseTo(16, 9)
  })

  test("each kind's probes are its own: a CARRY's slope across is over 384", { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, the table — a CARRY's `[+0x198]` is 384.
    const lean = levelLean()
    leanStep(lean, at(), CARRY, slope(0, 1), 1)
    expect(lean.roll).toBeCloseTo(64, 9)
  })

  test('it SETTLES: lean after lean, the hull comes to lie along the ground', { tag: '@nodata' }, () => {
    // Because the probes ride with the hull, each call measures only what is
    // left (§ Setting the hull down). Half a rise ahead and a quarter to the
    // side; the turns get smaller until the chop stops them.
    const lean = levelLean()
    const ground = slope(1 / 2, 1 / 4)
    const first = leanStep(lean, at(), TANK, ground, 1)
    let last = first
    for (let i = 0; i < 200; i++) last = leanStep(lean, at(), TANK, ground, 1)
    expect(last).toBeLessThan(first)
    // Lying along the plane: the hull's own length and width both run IN it,
    // to within the chop's dead band — what is left is a slope under 1/64 on
    // each, give or take the probes' spacing. The plane's y (Y-down) at d is
    // −(d.x·east + d.z·north).
    const basis = leanBasis(0, lean)
    for (const d of [basis({ x: 1, y: 0, z: 0 }), basis({ x: 0, y: 0, z: 1 })]) {
      expect(Math.abs(d.y + (d.x / 2 + d.z / 4))).toBeLessThan(2 / 64)
    }
    // Neither turn reaches the full slope from above: it closes in, it does
    // not overshoot.
    expect(-lean.pitch).toBeLessThan(along(1 / 2))
    expect(lean.roll).toBeGreaterThan(0)
  })
})

test.describe('when it runs', () => {
  test('a hull is leaned four times as it is built', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Where it runs, 0x49E200 — a count of
    // four set at 0x49E207, gather and lean each time round.
    expect(LEAN_AT_BUILD).toBe(4)
    const ground = slope(1 / 4, 0)
    const built = levelLean()
    leanAtBuild(built, at(), TANK, ground)
    const stepped = levelLean()
    const pitches: number[] = []
    for (let i = 0; i < 5; i++) {
      leanStep(stepped, at(), TANK, ground, 1)
      pitches.push(stepped.pitch)
    }
    expect(built.pitch).toBe(pitches[3])
    // Four whole frames each turned the nose up, each by less.
    expect(pitches[3]).toBeLessThan(pitches[2])
    expect(pitches[4]).not.toBe(pitches[3])
    // Built, it neither settles nor counts as driven.
    expect(built.settling).toBe(false)
    expect(built.drove).toBe(false)
  })

  test("a driven frame leans by the drive's own clock", { tag: '@nodata' }, () => {
    // One `FRAME_SECONDS` is one whole step of 0x49E610.
    const whole = levelLean()
    leanDriven(whole, leanDrivenTo(whole, at(), TANK, slope(1 / 4, 0), FRAME_SECONDS))
    expect(whole.pitch).toBeCloseTo(-16, 9)
    // The motion register is up, and so is the settle (0x49D5EB).
    expect(whole.drove).toBe(true)
    expect(whole.settling).toBe(true)
    // Half the time, half the turn.
    const half = levelLean()
    leanDriven(half, leanDrivenTo(half, at(), TANK, slope(1 / 4, 0), FRAME_SECONDS / 2))
    expect(half.pitch).toBeCloseTo(-8, 9)
  })

  test('asking the lean does not take it', { tag: '@nodata' }, () => {
    // The drive asks before it knows whether the frame stands (0x49E808 comes
    // before the test at 0x49E82A; lib/game/drive.ts).
    const lean = levelLean()
    expect(leanDrivenTo(lean, at(), TANK, slope(1 / 4, 0), FRAME_SECONDS).pitch).toBeCloseTo(-16, 9)
    expect(lean).toEqual(levelLean())
  })

  test('a frame something solid undid keeps the lean it began with, but it still settles after', { tag: '@nodata' }, () => {
    // exe: 0x49E7CE / 0x49E82A — a solid contact puts back the rotation the
    // frame began with (0x49BE25..0x49BEAC), so the drive hands back the old
    // lean; the settle flag is set by the frame either way (0x49D5EB).
    const lean = levelLean()
    leanDriven(lean, { pitch: 0, roll: 0 })
    expect(lean.pitch).toBe(0)
    expect(lean.drove).toBe(true)
    expect(lean.settling).toBe(true)
  })

  test('after it stops it settles until a² + b² is under 1000', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, 0x49D655..0x49D661 — against 1000.
    expect(LEAN_SETTLED).toBe(1000)
    const ground = slope(3, 0)
    const lean = levelLean()
    leanDriven(lean, leanDrivenTo(lean, at(), TANK, ground, FRAME_SECONDS))
    const driven = lean.pitch
    // The frame after the drive is the drive's own: the settle stays out of it.
    leanSettle(lean, at(), TANK, ground, FRAME_SECONDS)
    expect(lean.pitch).toBe(driven)
    expect(lean.drove).toBe(false)
    // Then it leans frame after frame, while the turn it measures is big…
    let frames = 0
    while (lean.settling && frames < 500) {
      const before = { ...lean }
      leanSettle(lean, at(), TANK, ground, FRAME_SECONDS)
      frames++
      // …and on the frame it stops, what it measured was under 1000.
      if (!lean.settling) {
        const probe = { ...before }
        expect(leanStep(probe, at(), TANK, ground, 1)).toBeLessThan(LEAN_SETTLED)
      }
    }
    expect(lean.settling).toBe(false)
    expect(frames).toBeGreaterThan(1)
    // …and then it is left alone.
    const settled = lean.pitch
    leanSettle(lean, at(), TANK, ground, FRAME_SECONDS)
    expect(lean.pitch).toBe(settled)
    // Short of lying flat on so steep a slope: under 1000 is a turn of about
    // 31 still to go, which stops the settle (the exe's own threshold).
    expect(-lean.pitch).toBeLessThan(along(3))
    expect(-lean.pitch).toBeGreaterThan(along(3) - along(1000 ** 0.5 / LEAN_GAIN) * 2)
  })

  test('on a gentle slope one settle frame is the whole settle', { tag: '@nodata' }, () => {
    // A quarter rise is a turn of 16, 256 under 1000 at once.
    const lean = levelLean()
    lean.settling = true
    leanSettle(lean, at(), TANK, slope(1 / 4, 0), FRAME_SECONDS)
    expect(lean.pitch).toBeCloseTo(-16, 9)
    expect(lean.settling).toBe(false)
  })

  test('the two flyers never lean', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md § Per-frame, 0x49A82C sends kinds 5 and 6 to
    // their own arm; the build-time lean is for kinds 0..4 (0x499E3D).
    expect(leansWithGround(VEHICLE_NAMES.indexOf('AIRSHIP1'))).toBe(false)
    expect(leansWithGround(VEHICLE_NAMES.indexOf('PP1'))).toBe(false)
    for (const name of ['AMLAUNCH', 'AM_TANK', 'BOAT', 'TANK', 'CARRY'] as const) {
      expect(leansWithGround(VEHICLE_NAMES.indexOf(name))).toBe(true)
    }
  })
})
