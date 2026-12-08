// PHASE 002 (domain) — the speed a projectile is born with. Pure.
//
// Read out of the exe (weapons/fire/gauge.md in the disasm repo, § 3): the
// projectile constructor makes its flight speed `row.speed * charge >> 12`,
// rounded toward zero (0x432159..0x432173) — a SHIFT by 12, a divide by 4096,
// not by the gauge's full 0xFFF. So a full charge leaves one short of the
// row: a grenade's 300 at 0xFFF is 299 a frame. A gun is handed 0xFFF by the
// fire routine's arm for every gun (0x493eec, § 2), so its round is one short
// of its row too.
//
// The lob is `lob` (lib/game/grenade.ts) and the round `fireShot`
// (lib/game/projectile.ts), the two lines every thrown and fired thing is
// built by.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_FULL, launchSpeed } from '../src/lib/game/gauge'
import { lob } from '../src/lib/game/grenade'
import { fireShot, projectileOf, rangeOf } from '../src/lib/game/projectile'

const GRENADE = 19
const PISTOL = 6
const RIFLE = 7
const FLAME_THROWER = 14
const HAND = { x: 0, y: -300, z: 0 }

/** A thing's speed, in exe units a FRAME. */
const perFrame = (one: { vx: number; vy: number; vz: number }): number =>
  Math.hypot(one.vx, one.vy, one.vz) * FRAME_SECONDS

const thrown = (charge: number): number => {
  const one = lob(GRENADE, HAND, 0, 0x200, charge, () => 0)
  if (!one) throw new Error('19 is a lob')
  return perFrame(one)
}

const fired = (skill: number): number => {
  const one = fireShot(skill, HAND, 0, 0x100)
  if (!one) throw new Error(`${skill} is a gun`)
  return perFrame(one)
}

test('R1: a grenade thrown at full charge leaves at 299 a frame, not its row’s 300', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md § 3, 0x432159 — `300 * 0xFFF >> 12` = 299
  expect(thrown(GAUGE_FULL)).toBeCloseTo(299, 9)
})

test('R1: a grenade thrown at the floor, 0x400, leaves at 75 a frame', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md § 3, 0x432159 — `300 * 0x400 >> 12` = 75
  expect(thrown(0x400)).toBeCloseTo(75, 9)
})

test('R1: the speed is rounded toward zero, to a whole number of exe units', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md § 3, 0x432164..0x43216D — the `cdq; and edx,
  // 0xfff; add` before the `sar` rounds toward zero: 300 * 0x800 >> 12 = 150,
  // 300 * 0x801 >> 12 = 150 (150.07 truncated), 500 * 0x9C4 >> 12 = 305 (305.18).
  expect(launchSpeed(300, 0x800)).toBe(150)
  expect(launchSpeed(300, 0x801)).toBe(150)
  expect(launchSpeed(500, 0x9c4)).toBe(305)
  expect(thrown(0x801)).toBeCloseTo(150, 9)
})

test('guns (#359 widened): a gun’s round leaves one short of its row: 299 for a 300 row, 149 for a 150', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md, 0x493eec (§ 2, every gun is handed 0xFFF)
  // and 0x432159 (§ 3, `300 * 0xFFF >> 12` = 299, `150 * 0xFFF >> 12` = 149)
  expect(projectileOf(PISTOL)?.speed).toBe(300)
  expect(fired(PISTOL)).toBeCloseTo(299, 9)
  expect(fired(RIFLE)).toBeCloseTo(299, 9)
  expect(projectileOf(FLAME_THROWER)?.speed).toBe(150)
  expect(fired(FLAME_THROWER)).toBeCloseTo(149, 9)
})

test('guns (#359 widened): a gun’s range is the speed it leaves at times its life', { tag: '@nodata' }, () => {
  const rifle = projectileOf(RIFLE)
  if (!rifle) throw new Error('7 is a gun')
  // exe: weapons/fire/gauge.md § 3, 0x432159 — 299 a frame, for the rifle
  // row's thirty frames (weapons/fire.md): 8970 units.
  expect(rangeOf(rifle)).toBeCloseTo(299 * 30, 6)
})
