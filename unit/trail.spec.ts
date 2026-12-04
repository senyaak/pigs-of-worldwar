// PHASE 002 (domain) — the smoke a grenade leaves. Pure, no Electron.
//
// Play: "там нет шлейфа от гранаты." There is one, and it is in the projectile's
// CONSTRUCTOR rather than its update — both of the update's per-kind dispatches
// send a plain grenade straight to the exit, which is why looking there found
// nothing. `weapons/fire.md`.

import { test, expect } from '@playwright/test'

import {
  LOB_TRAIL,
  TRAIL_DEAD,
  advanceTrail,
  beginTrail,
  trailRoom,
  trailSpent
} from '../src/lib/game/trail'

const TRAIL_AGE_STEP = LOB_TRAIL.ageStep
const TRAIL_STEPS = LOB_TRAIL.steps
const TRAIL_ROOM = trailRoom(LOB_TRAIL)

test('the numbers are the engine own', { tag: '@nodata' }, () => {
  // THREE a frame, and that is a correction: `0x48B024`, the ÷6 arm this repo
  // used to quote, belongs to effect id **0x14** — the map is
  // `[0x48BF90 + id − 1]` into `[0x48BF24 + slot*4]`, and 0x15 lands on 0x48B0F5
  // instead, whose magic is the ÷3 one and whose particle is 0x19.
  expect(LOB_TRAIL.id).toBe(0x15)
  expect(LOB_TRAIL.steps).toBe(3)
  expect(LOB_TRAIL.particle).toBe(0x19)
  // …and both particle types share one setter (0x486F8D, the table at 0x4871D0):
  // an age step of 0x14 so five frames of life, 0x4210 — the setter's own default
  // grey — and size 8.
  expect(LOB_TRAIL.ageStep).toBe(0x14)
  expect(LOB_TRAIL.colour).toEqual([16, 16, 16])
  expect(LOB_TRAIL.size).toBe(8)
  expect(TRAIL_ROOM).toBe(15)
})

test('the first frame lays nothing — there is no segment yet', { tag: '@nodata' }, () => {
  const trail = beginTrail()
  advanceTrail(trail, { x: 0, y: 0, z: 0 })
  expect(trail.puffs).toHaveLength(0)
})

test('then a frame’s worth, spread ALONG the step and not heaped at the end', { tag: '@nodata' }, () => {
  const trail = beginTrail()
  advanceTrail(trail, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 600, y: 0, z: 0 })
  // A grenade's three, evenly — this is what keeps the trail whole at throwing
  // speed instead of leaving a bead a frame.
  expect(trail.puffs).toHaveLength(3)
  expect(trail.puffs.map((p) => p.x)).toEqual([200, 400, 600])
})

test('a puff is STILL — type 0x16 carries no velocity and no gravity', { tag: '@nodata' }, () => {
  const trail = beginTrail()
  advanceTrail(trail, { x: 0, y: 0, z: 0 })
  advanceTrail(trail, { x: 600, y: -300, z: 0 })
  const first = { ...trail.puffs[0] }
  advanceTrail(trail, { x: 1200, y: -600, z: 0 })
  const same = trail.puffs.find((p) => p.x === first.x && p.y === first.y)
  expect(same).toBeDefined()
  expect(same!.age).toBe(TRAIL_AGE_STEP * 2)
})

test('it holds thirty at a time and no more', { tag: '@nodata' }, () => {
  const trail = beginTrail()
  for (let frame = 0; frame <= 20; frame++) advanceTrail(trail, { x: frame * 600, y: 0, z: 0 })
  expect(trail.puffs).toHaveLength(TRAIL_ROOM - TRAIL_STEPS)
  expect(trail.puffs.every((p) => p.age < TRAIL_DEAD)).toBe(true)
})

test('once the grenade is gone the last of it fades and then it is done', { tag: '@nodata' }, () => {
  const trail = beginTrail()
  for (let frame = 0; frame <= 10; frame++) advanceTrail(trail, { x: frame * 600, y: 0, z: 0 })
  expect(trailSpent(trail)).toBe(false)
  for (let frame = 0; frame < 5; frame++) advanceTrail(trail, null)
  expect(trailSpent(trail)).toBe(true)
})
