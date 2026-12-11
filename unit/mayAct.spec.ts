// PHASE 002 (domain) — `Pig::MayAct` 0x467A10 as the computer's fire asks it
// (lib/game/mayAct.ts; `weapons/fire/may-act.md`). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { BINOCULARS, mayAct } from '../src/lib/game/mayAct'
import type { MayActReadings } from '../src/lib/game/mayAct'
import { SKILL } from '../src/lib/game/skills'

/** A pig on its feet with a grenade drawn: every test passes. */
const ready: MayActReadings = {
  holding: SKILL.GRENADE,
  airborne: false,
  gettingUp: false,
  packOn: false,
  drawing: false,
  soaked: false,
  committed: false,
  charging: false
}

test('#574: Pig::MayAct is true only when every test passes', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md — `al` is 1 only if every test passes
  // (0x467AB4), 0 at the first that fails (0x467AB9).
  expect(mayAct(ready)).toBe(true)
  // 0x467A49..0x467A56: nothing in hand, or 64.
  expect(mayAct({ ...ready, holding: null })).toBe(false)
  expect(BINOCULARS).toBe(0x40)
  expect(mayAct({ ...ready, holding: BINOCULARS })).toBe(false)
  // 0x467A28: in the air; 0x467A35, 0x467A41: landing, getting up.
  expect(mayAct({ ...ready, airborne: true })).toBe(false)
  expect(mayAct({ ...ready, gettingUp: true })).toBe(false)
  // 0x467A67..0x467A7C, 0x467A92..0x467AA2: the draw.
  expect(mayAct({ ...ready, drawing: true })).toBe(false)
  // 0x467A88: frames in water above 0.
  expect(mayAct({ ...ready, soaked: true })).toBe(false)
  // 0x467AA4, 0x467AAC: a shot pending, an attack clip running.
  expect(mayAct({ ...ready, committed: true })).toBe(false)
})

test('#574: 50 needs its pack; a filling gauge does not hold the pig', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A58..0x467A65 — 50 JETPACK asks for
  // its pack, `[pig+0x5C]` = 0x19, and skips the hand-model test.
  expect(mayAct({ ...ready, holding: SKILL.JETPACK })).toBe(false)
  expect(mayAct({ ...ready, holding: SKILL.JETPACK, packOn: true })).toBe(true)
  // No test reads the gauge, and the shot pending `[pig+0x230]` rises at
  // Pig::Fire (0x469374), after the release: the computer's FIRE is asked
  // again on every held frame and keeps the hold (ai/fire.md § 6, 0x448E97).
  expect(mayAct({ ...ready, committed: true, charging: true })).toBe(true)
  expect(mayAct({ ...ready, charging: true, drawing: true })).toBe(false)
})
