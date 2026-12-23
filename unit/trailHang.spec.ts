// PHASE 002 (domain) — where a trail stands on its carrier: at the projectile, or 200
// behind a missile along its flight. Pure, no Electron. When one is made and how it
// follows is unit/projectileEffects.spec.ts.
//
// Read in `weapons/fire/rocket-trail.md` § Where 0x4367AD hangs its 0x14 and
// `weapons/fire/constructor-other-switch.md` (the disasm repo).

import { test, expect } from '@playwright/test'

import { TRAIL_BIRTH_AGE, exeDirection, hangPoint } from '../src/lib/game/trailHang'

test('R2 a trail of the update map is made at the age of two', { tag: '@nodata' }, () => {
  // exe: constructor-other-switch.md — the dispatch taken the update the age
  // `[proj+0xA4]` reaches 2 (0x43674D).
  expect(TRAIL_BIRTH_AGE).toBe(2)
})

test('R2 behind is as far up as it is across', { tag: '@nodata' }, () => {
  // Flying straight down, 200 behind is 200 up.
  const up = hangPoint({ x: 0, y: 0, z: 0 }, 200, { x: 0, y: -1, z: 0 })
  expect(up.y).toBeCloseTo(-200, 9)
  expect([up.x, up.z]).toEqual([0, 0])
})

test('R2 with no direction the offset is taken as it is, straight below', { tag: '@nodata' }, () => {
  // exe: weapons/fire/rocket-trail.md — (0, −200, 0), up-positive, unturned.
  expect(hangPoint({ x: 5, y: -1000, z: 7 }, 200, null)).toEqual({ x: 5, y: -800, z: 7 })
})

test('R2 the direction is the move over its length, up-positive, and none for no move', { tag: '@nodata' }, () => {
  // exe: 0x436163..0x436297.
  expect(exeDirection({ x: 0, y: 0, z: 0 }, { x: 300, y: -400, z: 0 })).toEqual({ x: 0.6, y: 0.8, z: 0 })
  expect(exeDirection({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })).toBeNull()
})
