// PHASE 002 (domain) — the battle's step: 40 ms, 25 a second, one clock.
//
// The original runs a battle in fixed steps of 40 against a millisecond clock
// and counts everything per step: the walk, gravity, the throw, every counter.
// `scale/frame-rate.md`.

import { test, expect } from '@playwright/test'

import * as ballistics from '../src/lib/game/ballistics'
import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { CRUSH_FRAMES, EJECT_FRAMES } from '../src/lib/game/wedge'
import { advanceLob, fuseSeconds, lob, lobOf } from '../src/lib/game/grenade'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { AIM_UNITS } from '../src/lib/game/aim'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import { terrain } from './fixture'

const GRENADE = 19

test('R2: a battle step is 1/25 s, and it is the only clock', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x48F02B — the game's constructor sets the step
  // to 40 ms, and Game::NextTurn sets it again every turn, 4 × 10 (0x48F5AF),
  // against a millisecond clock: 25 steps a second.
  expect(FRAME_SECONDS).toBe(1 / 25)
  // One clock: a decoded frame COUNT converts at the same step as a speed.
  expect(fromExeFrames(25)).toBeCloseTo(1, 12)
  expect(Object.keys(ballistics)).not.toContain('EXE_FRAME_SECONDS')
})

test('R1: a healthy grunt walking forward for one second covers 1300 units', { tag: '@nodata' }, () => {
  // exe: movement/walk-speed.md, 0x46ad0d — 52 units a step for a grunt's
  // grant of 13; scale/frame-rate.md, 0x48F02B — 25 steps a second.
  expect(walkSpeed(GRUNT_WALK_GRANT)).toBeCloseTo(52 * 25, 6)
  const flat = terrain(() => 0)
  const pig = createLocomotion(flat, 0, 0, 0)
  for (let step = 0; step < 25; step++) {
    updateLocomotion(pig, flat, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS)
  }
  // Heading 0 walks +z; the first step starts from standing still.
  expect(pig.z).toBeCloseTo(52 * 25, 0)
})

test('R1: a grenade flies the same arc in 15/25 of the time it took at 1/15', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x48F02B — the throw's speed is a distance a
  // step and gravity ten a step squared, so the RANGE (v²/g) does not depend
  // on the step and the FLIGHT is a fixed number of steps.
  const pitch = AIM_UNITS / 8 // 45° up
  const thrown = lob(GRENADE, { x: 0, y: 0, z: 0 }, 0, pitch, GAUGE_FULL, () => 0)
  expect(thrown).not.toBeNull()
  if (thrown === null) return
  const dt = FRAME_SECONDS / 64
  let flight = 0
  advanceLob(thrown, dt)
  flight += dt
  while (thrown.y < 0) {
    advanceLob(thrown, dt)
    flight += dt
  }
  // The row's 300 a step at 45° under 10 a step squared: 300² / 10 = 9000
  // units downrange, and 2 × 300 × sin 45° / 10 ≈ 42.4 steps aloft.
  const steps = (2 * 300 * Math.SQRT1_2) / 10
  expect(thrown.z).toBeGreaterThan(9000 * 0.99)
  expect(thrown.z).toBeLessThan(9000 * 1.01)
  expect(flight).toBeCloseTo(steps / 25, 1)
  // …which is 15/25 of the same flight at the old 1/15.
  expect(flight / (steps / 15)).toBeCloseTo(15 / 25, 1)
})

test('R1: the decoded timers last what they lasted: the fuse, the crush, the wedge', { tag: '@nodata' }, () => {
  // exe: weapons/fire/grenade-state-machine.md, 0x436967, 0x436A68, 0x43614C —
  // a grenade row's 150-frame fuse after 3 frames of arming goes off on its
  // update 156, 155 frames after the throw's; at 25 steps a second
  // (scale/frame-rate.md, 0x48F02B) 6.2 s.
  const row = lobOf(GRENADE)
  expect(row).not.toBeNull()
  if (row === null) return
  expect(fuseSeconds(row, () => 0)).toBeCloseTo(6.2, 6)
  // exe: movement/walls.md, 0x46D7A4 — the crush counter's 250, ten seconds…
  expect(fromExeFrames(CRUSH_FRAMES)).toBeCloseTo(10, 6)
  // …and 0x46D8A9 — the wedge counter's 25, one second.
  expect(fromExeFrames(EJECT_FRAMES)).toBeCloseTo(1, 6)
})
