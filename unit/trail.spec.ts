// PHASE 002 (domain) — the trail effects a projectile lays: 0x15, the
// grenade's six type-0x16 puffs a frame; 0x16, the shotguns' three type-0x19;
// 0x17, two type-0x15; and each one's Init particle. Pure, no Electron.
// 0x14, the rocket's, is pinned in unit/jetpackDoused.spec.ts; 0x1B, the flame
// throwers', in unit/flameTrail.spec.ts.
//
// Read in the disasm repo: `weapons/fire/grenade-trail-and-friction.md`,
// `weapons/fire/rocket-trail.md` (the update's arm map indexed from id 2,
// 0x48A9BD), `weapons/fire/round-trails.md` (0x16, 0x17 and the particle
// types 0x15, 0x16 and 0x19), `effects/flag-d1.md` (the Init arms).

import { test, expect } from '@playwright/test'

import {
  Lay,
  PUFF_14,
  PUFF_15,
  PUFF_16,
  PUFF_19,
  TRAIL_14,
  TRAIL_15,
  TRAIL_16,
  TRAIL_17,
  TrailId,
  advanceTrail,
  hangTrail,
  trailEffect
} from '../src/lib/game/trail'
import type { Trail } from '../src/lib/game/trail'
import { liveCount } from '../src/lib/game/particleSlots'

/** A draw that shakes nothing: `1024·0.5·j >> 9 − j` is 0 (0x48A6D6). */
const STILL = (): number => 0.5

const trailSpent = (trail: Trail): boolean => liveCount(trail.slots) === 0

const where = (trail: Trail): number[][] => trail.slots.map((one) => [one.x, one.y, one.z])

test('R1 the grenade trail, effect 0x15, lays six type-0x16 puffs a frame', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — `[0x48BF90 + 0x15 − 2]` = 0x0A →
  // 0x48B024, the six-a-frame arm (0x48A9BD indexes from id 2).
  expect(TRAIL_15.id).toBe(TrailId.Grenade)
  expect(TrailId.Grenade).toBe(0x15)
  expect([TRAIL_15.lay, TRAIL_15.count]).toEqual([Lay.Along, 6])
  expect(TRAIL_15.puff).toBe(PUFF_16)
  // exe: weapons/fire/grenade-trail-and-friction.md — type 0x16 is 0x486F8D:
  // 0x486B30(1, 1, −1, 0x14, 0, 0, 0, 0, 0, 0x4210, 8): size 1, growth −1,
  // age step 0x14 (five frames), no jitter, no gravity, grey, brightness 8.
  expect(PUFF_16).toEqual({ type: 0x16, size: 1, growth: -1, ageStep: 0x14, jitter: 0, gravity: 0, colour: [16, 16, 16], brightness: 8 })
})

test('R1 the six go down evenly along the way the grenade came, and stand still', { tag: '@nodata' }, () => {
  const trail = hangTrail(TRAIL_15, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 600, y: -300, z: 60 }, STILL)
  // exe: 0x48B03D — the step is (now − last) / 6, laid six times from last
  // (0x48B038..0x48B0C4), the last at now.
  expect(where(trail).slice(1)).toEqual([
    [100, -50, 10],
    [200, -100, 20],
    [300, -150, 30],
    [400, -200, 40],
    [500, -250, 50],
    [600, -300, 60]
  ])
  // exe: 0x48A68F before 0x48A6AB — laid, then aged the same frame; type 0x16
  // has no velocity.
  expect(trail.slots.every((one) => one.dx === 0 && one.dy === 0 && one.dz === 0 && one.age === 0x14)).toBe(true)
})

test('R1 a grenade puff lives five frames, so thirty are up at a time', { tag: '@nodata' }, () => {
  const trail = hangTrail(TRAIL_15, { x: 0, y: 0, z: 0 })
  for (let frame = 1; frame <= 20; frame++) advanceTrail(trail, { x: frame * 600, y: 0, z: 0 }, STILL)
  // exe: age step 0x14 against the 100 a particle dies at (0x48A783): drawn
  // at 20, 40, 60, 80 — the last frame's six and three frames before them
  // after this frame's step; thirty is the count the table gives id 0x15
  // (weapons/fire/grenade-trail-and-friction.md).
  expect(liveCount(trail.slots)).toBe(24)
  for (let frame = 0; frame < 3; frame++) advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(false)
  advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(true)
})

test('R3 every trail effect lays one particle of its own type where it is made', { tag: '@nodata' }, () => {
  const at = { x: 10, y: -20, z: 30 }
  // exe: effects/flag-d1.md, weapons/fire/round-trails.md — Init 0x488CCC lays
  // one type 0x14 (0x488CDC), 0x488D87 one type 0x16 (0x488D97), 0x488DB2 one
  // type 0x19 (0x488DC2), 0x488D6D one type 0x15 (0x488D7D).
  const born = [TRAIL_14, TRAIL_15, TRAIL_16, TRAIL_17].map((effect) => hangTrail(effect, at))
  expect(born.map((trail) => trail.slots.map((one) => [one.x, one.y, one.z, one.age, one.kind.type]))).toEqual([
    [[10, -20, 30, 0, 0x14]],
    [[10, -20, 30, 0, 0x16]],
    [[10, -20, 30, 0, 0x19]],
    [[10, -20, 30, 0, 0x15]]
  ])
  // …and the first update measures the way it came from there.
  expect(born.every((trail) => trail.last.x === 10 && trail.last.y === -20 && trail.last.z === 30)).toBe(true)
  expect(TRAIL_14.puff).toBe(PUFF_14)
})

test('R2 effect 0x16, the shotguns\', lays three type-0x19 puffs a frame along the way', { tag: '@nodata' }, () => {
  // exe: weapons/fire/round-trails.md — `[0x48BF90 + 0x16 − 2]` = 0x0B →
  // 0x48B0F5: ebx = 3 (0x48A998), the step (now − last) / 3 (0x48B11B..),
  // one type 0x19 a turn (0x48B186), three turns (0x48B191).
  expect([TRAIL_16.id, TRAIL_16.lay, TRAIL_16.count]).toEqual([TrailId.Shotgun, Lay.Along, 3])
  expect(TrailId.Shotgun).toBe(0x16)
  // exe: the type table 0x4871D0 sends 0x16 and 0x19 to the one setter
  // 0x486F8D (entries 22 and 25).
  expect(TRAIL_16.puff).toBe(PUFF_19)
  expect(PUFF_19).toEqual({ ...PUFF_16, type: 0x19 })
  const trail = hangTrail(TRAIL_16, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 300, y: 0, z: -90 }, STILL)
  expect(where(trail).slice(1)).toEqual([
    [100, 0, -30],
    [200, 0, -60],
    [300, 0, -90]
  ])
})

test('R2 effect 0x17, the airburst children\'s, lays two type-0x15 puffs a frame, halfway and at now', { tag: '@nodata' }, () => {
  // exe: weapons/fire/round-trails.md — `[0x48BF90 + 0x17 − 2]` = 0x0C →
  // 0x48AF85: one type 0x15 at (last + now) / 2 (0x48AFF9), one at now
  // (0x48B01A).
  expect([TRAIL_17.id, TRAIL_17.lay, TRAIL_17.count]).toEqual([TrailId.Burst, Lay.Halfway, 2])
  expect(TrailId.Burst).toBe(0x17)
  expect(TRAIL_17.puff).toBe(PUFF_15)
  // exe: type 0x15 is 0x486F62: size 1, growth 2, age step 0x1E, jitter 0x14,
  // no gravity, grey, brightness 0x10.
  expect(PUFF_15).toEqual({ type: 0x15, size: 1, growth: 2, ageStep: 0x1e, jitter: 0x14, gravity: 0, colour: [16, 16, 16], brightness: 0x10 })
  const trail = hangTrail(TRAIL_17, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 400, y: -200, z: 0 }, STILL)
  expect(where(trail).slice(1)).toEqual([
    [200, -100, 0],
    [400, -200, 0]
  ])
  // Three frames drawn: 30, 60, 90, and gone at 120.
  for (let frame = 0; frame < 2; frame++) advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(false)
  advanceTrail(trail, null, STILL)
  expect(trailSpent(trail)).toBe(true)
})

test('#807: what a trail lays past its room is not laid', { tag: '@nodata' }, () => {
  // exe: effects/system.md, the count table 0x487D34..0x488088: 30, 30, 15 and 6.
  expect([TRAIL_14, TRAIL_15, TRAIL_16, TRAIL_17].map((effect) => effect.room)).toEqual([30, 30, 15, 6])
  /** How many it lays on each of its first updates: those stepped once. */
  const laid = (effect: typeof TRAIL_14, updates: number): number[] => {
    const trail = hangTrail(effect, { x: 0, y: 0, z: 0 })
    return Array.from({ length: updates }, (_, k) => {
      advanceTrail(trail, { x: (k + 1) * 600, y: 0, z: 0 }, STILL)
      return trail.slots.filter((one) => one.x > k * 600 && one.age === effect.puff.ageStep).length
    })
  }
  // exe: 0x48A91C..0x48A923 — each spawn is refused by itself once the live count is
  // the room. A particle dies in the pass, after the arm: 0x17 stands at 1 + 2 + 2 when
  // its third update lays, takes one, and is full on the fourth, Init's having died at
  // the end of it (age step 30: 120). The five frames of 0x15 and 0x16 fill theirs with
  // Init's one over: 1 + 6·4 leaves room for five, 1 + 3·4 for two.
  expect(laid(TRAIL_17, 4)).toEqual([2, 2, 1, 0])
  expect(laid(TRAIL_15, 5)).toEqual([6, 6, 6, 6, 5])
  expect(laid(TRAIL_16, 5)).toEqual([3, 3, 3, 3, 2])
  // 0x14 lives twelve frames, two a frame: never near its thirty.
  expect(laid(TRAIL_14, 14)).toEqual(Array(14).fill(2))
})

test('R2 each of the four ids gives its own effect', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — the update's arm map, indexed from id
  // 2 (0x48A9BD): 0x14 → 0x48ACFE, 0x15 → 0x48B024, 0x16 → 0x48B0F5, 0x17 →
  // 0x48AF85. The fifth, 0x1B, is unit/flameTrail.spec.ts.
  expect(([TrailId.Rocket, TrailId.Grenade, TrailId.Shotgun, TrailId.Burst] as const).map((id) => trailEffect(id))).toEqual([TRAIL_14, TRAIL_15, TRAIL_16, TRAIL_17])
})
