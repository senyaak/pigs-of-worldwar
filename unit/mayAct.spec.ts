// PHASE 002 (domain) — `Pig::MayAct` 0x467A10, the gate of every press, the
// player's and the computer's (lib/game/mayAct.ts; read whole in
// `weapons/fire/may-act.md`): one scenario per test. Pure, no Electron. What
// the battle hands it and what a refusal does is `pressGate.spec.ts`.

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
  wedged: false,
  soaked: false,
  attacking: false
}

test('a pig on its feet with its weapon drawn may act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467AB4 — 1 only when every test passes.
  expect(mayAct(ready)).toBe(true)
})

test('R1 WHEN the pig is in the air THEN it may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A28 — state 5.
  expect(mayAct({ ...ready, airborne: true })).toBe(false)
})

test('R1 WHEN the pig stands in water THEN it may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A88 — `[pig+0x384]` above 0.
  expect(mayAct({ ...ready, soaked: true })).toBe(false)
})

test('R1 WHEN the pig is wedged in a wall THEN it may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A7E — `[pig+0x388]` above 0.
  expect(mayAct({ ...ready, wedged: true })).toBe(false)
})

test('R2 WHEN a landing or a get-up is playing THEN the pig may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A35 `[pig+0x1FE]`, 0x467A41 `[pig+0x21D]`.
  expect(mayAct({ ...ready, gettingUp: true })).toBe(false)
})

test('R3 WHEN nothing is in hand, or 64 THEN the pig may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A49..0x467A56.
  expect(mayAct({ ...ready, holding: null })).toBe(false)
  expect(BINOCULARS).toBe(0x40)
  expect(mayAct({ ...ready, holding: BINOCULARS })).toBe(false)
})

test('R3 WHEN 50 JETPACK is in hand THEN the pig may act only with the pack on', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A58..0x467A65 — `[pig+0x5C]` = 0x19.
  expect(mayAct({ ...ready, holding: SKILL.JETPACK })).toBe(false)
  expect(mayAct({ ...ready, holding: SKILL.JETPACK, packOn: true })).toBe(true)
})

test('R3 WHEN the weapon is still being drawn THEN the pig may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467A67..0x467A7C (no model in the hand)
  // and 0x467A92..0x467AA2 (the channel on a clip 12..18).
  expect(mayAct({ ...ready, drawing: true })).toBe(false)
})

test('R4 WHEN a shot is pending or its attack clip plays THEN the pig may not act', { tag: '@nodata' }, () => {
  // exe: weapons/fire/may-act.md, 0x467AA4 `[pig+0x230]`, 0x467AAC `[pig+0x2FC]`.
  expect(mayAct({ ...ready, attacking: true })).toBe(false)
})
