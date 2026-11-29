// PHASE 002 (domain) — what a gun throws. Pure, no Electron.
//
// A projectile is a speed and a lifetime in frames, out of the 40-byte row per
// kind at 0x4c2030 and the switch at 0x4320d5. Nothing stores a RANGE — it is
// those two multiplied. `weapons/fire.md`.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { AIM_UNITS } from '../src/lib/game/aim'
import {
  advanceShot,
  fireShot,
  isGun,
  projectileOf,
  rangeOf,
  roundsOf,
  spentShot,
  volleyDamageOf
} from '../src/lib/game/projectile'

test('a gun is a gun and a grenade is not', { tag: '@nodata' }, () => {
  expect(isGun(7)).toBe(true)
  expect(isGun(11)).toBe(true)
  // 3 BAYONET swings, 19 GRENADE has a power gauge — neither belongs here.
  expect(isGun(3)).toBe(false)
  expect(isGun(19)).toBe(false)
  expect(isGun(null)).toBe(false)
})

test('the sniper rifle reaches three times as far, on the same speed', { tag: '@nodata' }, () => {
  const rifle = projectileOf(7)!
  const sniper = projectileOf(11)!
  expect(rifle.speed).toBe(sniper.speed)
  expect(sniper.life).toBe(rifle.life * 3)
  expect(rangeOf(sniper)).toBeCloseTo(rangeOf(rifle) * 3)
  // 300 a frame for thirty frames is 9000 units, some seventeen tiles.
  expect(rangeOf(rifle)).toBeCloseTo(9000)
})

test('a level shot goes straight out along the pig facing', { tag: '@nodata' }, () => {
  // Heading 0 is +z, the same forward every step a pig takes uses.
  const shot = fireShot(7, { x: 100, y: -50, z: 200 }, 0, 0)!
  expect(shot.vx).toBeCloseTo(0)
  expect(shot.vy).toBeCloseTo(0)
  expect(shot.vz).toBeGreaterThan(0)
  advanceShot(shot, FRAME_SECONDS)
  expect(shot.z).toBeCloseTo(500) // 300 exe units in one frame
  expect(shot.y).toBeCloseTo(-50)
})

test('aiming UP sends it up — y counts DOWN in this space', { tag: '@nodata' }, () => {
  const up = fireShot(7, { x: 0, y: 0, z: 0 }, 0, AIM_UNITS / 8)! // 45 degrees
  expect(up.vy).toBeLessThan(0)
  expect(Math.abs(up.vy)).toBeCloseTo(up.vz)
  const down = fireShot(7, { x: 0, y: 0, z: 0 }, 0, -AIM_UNITS / 8)!
  expect(down.vy).toBeGreaterThan(0)
})

test('it expires by FRAMES, which is the only range there is', { tag: '@nodata' }, () => {
  const shot = fireShot(7, { x: 0, y: 0, z: 0 }, 0, 0)!
  for (let frame = 0; frame < 29; frame++) advanceShot(shot, FRAME_SECONDS)
  expect(spentShot(shot)).toBe(false)
  advanceShot(shot, FRAME_SECONDS)
  expect(spentShot(shot)).toBe(true)
  expect(shot.z).toBeCloseTo(rangeOf(projectileOf(7)!))
})

test('a long frame does not let a bullet outlive its range', { tag: '@nodata' }, () => {
  const shot = fireShot(12, { x: 0, y: 0, z: 0 }, 0, 0)! // fifteen frames
  advanceShot(shot, FRAME_SECONDS * 20)
  expect(spentShot(shot)).toBe(true)
})

test('nothing that is not a gun fires', { tag: '@nodata' }, () => {
  expect(fireShot(3, { x: 0, y: 0, z: 0 }, 0, 0)).toBeNull()
})

test('8 RIFLE BURST looses three rounds a press, worth 45 to one body', { tag: '@nodata' }, () => {
  const row = projectileOf(8)
  if (!row) throw new Error('8 is a gun')
  // exe: weapons/fire/burst.md, 0x479BF6 / 0x479C97 — interval 10, last frame
  // 20, firing from frame 0: frames 0, 10 and 20.
  expect(roundsOf(row)).toBe(3)
  // exe: weapons/fire/burst.md — kind 0x0E has `edi` 1 (below the byte map at
  // 0x47875F), so each of the three pays the row's 15 (+0x0C 1920).
  expect(volleyDamageOf(8)).toBe(45)
})

test('9 MACHINE GUN looses eleven rounds a press, worth 44 to one body', { tag: '@nodata' }, () => {
  const row = projectileOf(9)
  if (!row) throw new Error('9 is a gun')
  // exe: weapons/fire/burst.md, 0x479C09 / 0x479CC7 — interval 4, last frame
  // 60, and nothing under frame 20: frames 20, 24 .. 60.
  expect(roundsOf(row)).toBe(11)
  // exe: weapons/fire/burst.md — kind 0x10 has `edi` 5 (byte map 0x478B18): the
  // first round 4 × 5 = 20, four absorbed, six at the row's 4 (+0x0C 512).
  expect(volleyDamageOf(9)).toBe(44)
})

test('10 HEAVY M-GUN looses eleven rounds a press, worth 88 to one body', { tag: '@nodata' }, () => {
  const row = projectileOf(10)
  if (!row) throw new Error('10 is a gun')
  // exe: weapons/fire/burst.md, 0x479C09 / 0x479CC7 — 9's set-up arm (byte map
  // 0x479EF8), interval 4, last frame 60, nothing under frame 20: 20, 24 .. 60.
  expect(roundsOf(row)).toBe(11)
  // exe: weapons/fire/burst.md — kind 0x11 has `edi` 5 (byte map 0x478B18): the
  // first round 8 × 5 = 40, four absorbed, six at the row's 8 (+0x0C 1024).
  expect(volleyDamageOf(10)).toBe(88)
})

test('14 FLAME THROWER looses seventeen rounds a press, worth 102 to one body', { tag: '@nodata' }, () => {
  const row = projectileOf(14)
  if (!row) throw new Error('14 is a gun')
  // exe: weapons/fire/burst.md, 0x479C26 / 0x479CC7 — interval 5, last frame
  // 100, nothing under frame 20: frames 20, 25 .. 100.
  expect(roundsOf(row)).toBe(17)
  // exe: weapons/fire/burst.md — kind 0x17 has `edi` 5 (byte map 0x478B18): the
  // first round 6 × 5 = 30, four absorbed, twelve at the row's 6 (+0x0C 768).
  expect(volleyDamageOf(14)).toBe(102)
})

test('UNCHANGED: a single round and the shotgun price as before', { tag: '@nodata' }, () => {
  // exe: weapons/fire/damage.md — the rifle's row is 20, one round a press.
  expect(volleyDamageOf(7)).toBe(20)
  // exe: weapons/fire/shotgun.md, 0x47A7B0 — ten pellets, `edi` 5: 3 × max(5, 10).
  expect(volleyDamageOf(12)).toBe(30)
})
