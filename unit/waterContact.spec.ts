// PHASE 002 (domain) — which projectiles water puts out WHATEVER their speed.
// Pure, no Electron.
//
// `Projectile::OnHitLandscape`'s water arm douses a slow or plunging contact
// and lets a fast, grazing one skim — and then, before the skim, it asks the
// KIND (0x437C9D..0x437CC8): kinds 0x0C..0x17, kinds 0x2C..0x2E, and a
// projectile whose `[proj+0xA2]` is 3 or 4 all douse however fast and flat.
// `weapons/fire/water-skip.md` § Which rows skip, in the disasm repo.

import { test, expect } from '@playwright/test'

import { fromExeSpeed } from '../src/lib/game/ballistics'
import { lobOf } from '../src/lib/game/grenade'
import { projectileOf } from '../src/lib/game/projectile'
import {
  WaterArm,
  dousedByWater,
  dousedWhateverTheSpeed,
  skipsOnWater,
  waterArm
} from '../src/lib/game/waterContact'
import type { ProjectileKind } from '../src/lib/game/waterContact'

/** 300 a frame, 20° below the level: fast in all and GRAZING, the contact
 * that skims when the kind lets it (Y-down, so falling is +y). */
const SKIM = {
  vx: fromExeSpeed(300) * Math.cos((20 * Math.PI) / 180),
  vy: fromExeSpeed(300) * Math.sin((20 * Math.PI) / 180),
  vz: 0
}

const gunKind = (skill: number): ProjectileKind => {
  const row = projectileOf(skill)
  if (!row) throw new Error(`skill ${skill} is not a gun`)
  return row.kind
}

const lobKind = (skill: number): ProjectileKind => {
  const row = lobOf(skill)
  if (!row) throw new Error(`skill ${skill} is not lobbed`)
  return row.kind
}

test('the contact itself would skim: fast in all and flatter than 45°', { tag: '@nodata' }, () => {
  // exe: 0x437c8c (150 on the total speed) and 0x437c92 (the class) — the two
  // gates every kind below has already passed.
  expect(Math.hypot(SKIM.vx, SKIM.vy, SKIM.vz)).toBeGreaterThanOrEqual(fromExeSpeed(0x96))
  expect(Math.abs(SKIM.vy)).toBeLessThan(Math.hypot(SKIM.vx, SKIM.vz))
})

test('kinds 0x0C..0x17 douse however fast and flat — the bullets', { tag: '@nodata' }, () => {
  // exe: 0x437ca3..0x437cab — `cmp eax,0xc ; jl` then `cmp eax,0x17 ; jle` to
  // the douse at 0x437cce, on `[proj+0x88]`, the kind.
  for (const kind of [0x0c, 0x12, 0x17]) {
    expect(skipsOnWater(kind, SKIM)).toBe(false)
    expect(dousedByWater(kind, SKIM)).toBe(true)
  }
  // …and the range is closed at both ends: 0x0B and 0x18 are outside it.
  expect(dousedWhateverTheSpeed(0x0b)).toBe(false)
  expect(dousedWhateverTheSpeed(0x18)).toBe(false)
})

test('kinds 0x2C, 0x2D and 0x2E douse however fast and flat', { tag: '@nodata' }, () => {
  // exe: 0x437cad..0x437cba — three `cmp eax, imm ; je 0x437cce`.
  for (const kind of [0x2c, 0x2d, 0x2e]) {
    expect(skipsOnWater(kind, SKIM)).toBe(false)
  }
  expect(dousedWhateverTheSpeed(0x2b)).toBe(false)
  expect(dousedWhateverTheSpeed(0x2f)).toBe(false)
})

test('the two steered missiles douse however fast and flat — rows 34 and 35', { tag: '@nodata' }, () => {
  // exe: 0x437cbc..0x437cc8 — `[proj+0xA2]` of 4 or 3 to the douse. That byte is
  // the row's +0x1C low byte (copied at 0x431FEE..0x431FF4), and over all 55
  // rows only row 34 (3, 16 GUIDED MISSILE) and row 35 (4, 34 HOMING MISSILE)
  // carry either: weapons/fire/a2-rows.py, water-skip.md's table.
  expect(skipsOnWater(34, SKIM)).toBe(false)
  expect(skipsOnWater(35, SKIM)).toBe(false)
  // Row 33 (the bomblet) and row 36 (the medic dart) carry 2 and 0: they skim.
  expect(skipsOnWater(33, SKIM)).toBe(true)
  expect(skipsOnWater(36, SKIM)).toBe(true)
})

test('in skills: what 6..14, 45 and 46 fire, and the 15 ROCKET', { tag: '@nodata' }, () => {
  // water-skip.md § What the player sees: "What skills 6..14, 45 and 46 fire,
  // the rocket (skill 15) and the two steered missiles … always sink". The two
  // missiles have no row in the remake yet; their rows are asserted above.
  for (const skill of [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 45, 46]) {
    expect(dousedWhateverTheSpeed(gunKind(skill)), `skill ${skill}`).toBe(true)
  }
  // exe: water-skip.md — "The rocket, skill 15, is kind 0x2E, so it always
  // douses (0x437CB0) although its a2 is 0."
  expect(gunKind(15)).toBe(0x2e)
})

test('UNCHANGED: a grenade and a bazooka rocket still skim fast and flat', { tag: '@nodata' }, () => {
  // 19 GRENADE is kind 24 and 29 BAZOOKA kind 10, both outside the two kind
  // lists with a `+0x1C` of 2 and 0 (water-skip.md: "kind 10 is outside both
  // kind lists, so it reaches the skip arm").
  expect(skipsOnWater(lobKind(19), SKIM)).toBe(true)
  expect(skipsOnWater(lobKind(29), SKIM)).toBe(true)
  // …and slow or steep they still go in (exe: 0x437c8c, 0x437c92).
  expect(skipsOnWater(lobKind(19), { vx: fromExeSpeed(100), vy: 0, vz: 0 })).toBe(false)
  expect(skipsOnWater(lobKind(19), { vx: SKIM.vy, vy: SKIM.vx, vz: 0 })).toBe(false)
})

test('R3: the arm in the exe order — a fast RISING contact neither skims nor douses', { tag: '@nodata' }, () => {
  // exe: weapons/fire/contact-speed-and-class.md § And the water arm reads both —
  // under 150 douses (0x437c8c), a PLUNGING class douses (0x437c92), the kind
  // lists douse (0x437C9D..0x437CC8), and a RISING class (vy up, 0x407772)
  // jumps straight to 0x437F10 at 0x437e68: no sound, no spray, no kick.
  const grenade = lobKind(19)
  expect(waterArm(grenade, SKIM)).toBe(WaterArm.Skim)
  // Rising and flat: past the gates, and then no skim.
  const risingFlat = { vx: SKIM.vx, vy: -SKIM.vy, vz: 0 }
  expect(waterArm(grenade, risingFlat)).toBe(WaterArm.Rise)
  // Rising and steep: the class is RISING however steep (0x407772 tests vy
  // against 0.0 first), so the plunge's douse does not take it.
  const risingSteep = { vx: SKIM.vy, vy: -SKIM.vx, vz: 0 }
  expect(waterArm(grenade, risingSteep)).toBe(WaterArm.Rise)
  // UNCHANGED: slow douses whatever the class — the speed is tested first.
  expect(waterArm(grenade, { vx: fromExeSpeed(100), vy: -fromExeSpeed(10), vz: 0 })).toBe(WaterArm.Douse)
  // UNCHANGED: plunging douses however fast.
  expect(waterArm(grenade, { vx: SKIM.vy, vy: SKIM.vx, vz: 0 })).toBe(WaterArm.Douse)
  // UNCHANGED: a kind the arm douses whatever the speed is doused rising too —
  // the kind lists come before the rising test (0x437C9D..0x437CC8, 0x437e68).
  expect(waterArm(gunKind(15), risingFlat)).toBe(WaterArm.Douse)
})
