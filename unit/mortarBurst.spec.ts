// PHASE 002 (domain) — the MORTAR and the AIRBURSTS go off as parameter row 3,
// grey puffs and no fireball, and their sub-shells as row 6, the bomblet's dry
// crack. Not the grenade's row 0. Pure, no Electron.
//
// Every number is out of the original: the effect ids the rows carry
// (`weapons/cluster.md`), the slot map at 0x489680 (`effects/parameters.md`), and
// rows 3 and 6 of the table at 0x4D61E8, scaled by 0x4D6C88 (`effects/rows.md`,
// § Row 3 and § Row 6; `python effects/row4.py 3 6` prints them).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import { createEffectField } from '../src/lib/game/effectField'
import {
  AIRBURST_EFFECT,
  BOMBLET_EFFECT,
  MORTAR_EFFECT,
  SUB_SHELL_EFFECT
} from '../src/lib/game/effects'
import { SUB_SHELL, lobOf } from '../src/lib/game/grenade'
import { loneEffect } from './loneEffect'
import type { LoneEffect } from './loneEffect'

const MORTAR = 28
const AIRBURST = 31
const SUPER_AIRBURST = 32
const AT = { x: 0, y: 0, z: 0 }

const frames = (effect: LoneEffect, n: number): void => {
  for (let i = 0; i < n; i++) effect.step(() => 0)
}

test('the mortar shell bursts as 0x58, the airbursts as 0x5A, their sub-shells as 0x4A', { tag: '@nodata' }, () => {
  // exe: weapons/cluster.md — row 28's destructor draws 0x58; 31's (0x4333DC) draws
  // 0x5A while the global at 0x51BAB8 is nil; 32's (0x433763) draws 0x5A untested.
  expect(lobOf(MORTAR)).toMatchObject({ effect: 0x58 })
  expect(lobOf(AIRBURST)).toMatchObject({ effect: 0x5a })
  expect(lobOf(SUPER_AIRBURST)).toMatchObject({ effect: 0x5a })
  // exe: effects/rows.md, § Row 6 — id 399's destructor 0x433249 pushes 0x4A at
  // 0x433295; the mortar's and the airburst's children are both id 399.
  expect(lobOf(SUB_SHELL)).toMatchObject({ id: 399, effect: 0x4a })
  expect(lobOf(MORTAR)!.scatter).toMatchObject({ child: SUB_SHELL })
  expect(lobOf(AIRBURST)!.scatter).toMatchObject({ child: SUB_SHELL })
})

test('0x58 and 0x5A read row 3, and 0x4A reads row 6', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 3 — "Read by 0x58 and 0x5A".
  expect(MORTAR_EFFECT).toMatchObject({ id: 0x58, kind: 3 })
  expect(AIRBURST_EFFECT).toMatchObject({ id: 0x5a, kind: 3 })
  expect(AIRBURST_EFFECT.bursts).toEqual(MORTAR_EFFECT.bursts)
  // exe: effects/rows.md, § Row 6 — the slot byte at 0x4896C9 gives the arm
  // 0x488F8E, `push 6`, the bomblet's 0x47 arm.
  expect(SUB_SHELL_EFFECT).toMatchObject({ id: 0x4a, kind: 6 })
  expect(SUB_SHELL_EFFECT.bursts).toEqual(BOMBLET_EFFECT.bursts)
})

test('row 3 is I J K L, to the number', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 3 — the row at 0x4D6395 through the scale table at
  // 0x4D6C88; a stage's frame is its `when` + 1 (effects/stages.md, 0x48BC81).
  // I: when 0, 7, up 20, out 20, jitter 20, gravity 0, step 4; J: when 0, 7, up 0,
  // out 20, jitter 20, gravity 4, step 4 — both in 0x48C160's hard-coded grey 0x4210
  // (effects/burst.md). K and L: when 4, 5 each, up 20, out 20, jitter 20, step 4,
  // gravity 0 and 4, colour 16,16,16 out of the row.
  const puff = { colour: [16, 16, 16], out: 20, jitter: 20, step: 4, size: 15, growth: 20, brightness: 16 }
  expect(MORTAR_EFFECT.bursts).toEqual([
    { ...puff, at: 1, count: 7, up: 20, gravity: 0 },
    { ...puff, at: 1, count: 7, up: 0, gravity: 4 },
    { ...puff, at: 5, count: 5, up: 20, gravity: 0 },
    { ...puff, at: 5, count: 5, up: 20, gravity: 4 }
  ])
  // exe: effects/rows.md, § Row 3 — "no clouds and no rings": A..H and C are off.
  expect(MORTAR_EFFECT.rings).toEqual([])
  expect(MORTAR_EFFECT.clouds).toBeUndefined()
  expect(MORTAR_EFFECT.jets).toBeUndefined()
})

test('row 3 throws fourteen puffs on its first frame and ten more on its fifth', { tag: '@nodata' }, () => {
  const effect = loneEffect(MORTAR_EFFECT, AT)
  // exe: effects/rows.md, § Row 3 — I and J on frame 1, K and L on frame 5; every
  // puff's step 4 is twenty-five frames, so none is gone by then.
  const want = [14, 14, 14, 14, 24]
  for (const [index, count] of want.entries()) {
    frames(effect, 1)
    expect(effect.smoke, `puffs on frame ${index + 1}`).toHaveLength(count)
    expect(effect.clouds, `fireball on frame ${index + 1}`).toHaveLength(0)
  }
})

test('the field draws 0x58 and 0x5A with row 3, 0x4A with row 6, and 0x54 still with row 0', { tag: '@nodata' }, () => {
  for (const id of [0x58, 0x5a]) {
    const field = createEffectField(() => 0)
    field.blast(AT, id)
    field.update(FRAME_SECONDS)
    // exe: effects/rows.md, § Row 3 — frame 1 is I's and J's fourteen puffs, and
    // there is no cloud: no fireball.
    expect(field.smoke(), `puffs of 0x${id.toString(16)}`).toBe(14)
    expect(field.fire(), `fireball of 0x${id.toString(16)}`).toBe(0)
    expect(field.rings()).toBe(0)
  }
  const crack = createEffectField(() => 0)
  crack.blast(AT, 0x4a)
  crack.update(FRAME_SECONDS)
  // exe: effects/rows.md, § Row 6 — nothing on frame 1, I's six on frame 2, K's six
  // more on frame 3, and never a cloud.
  expect(crack.smoke()).toBe(0)
  crack.update(FRAME_SECONDS)
  expect(crack.smoke()).toBe(6)
  crack.update(FRAME_SECONDS)
  expect(crack.smoke()).toBe(12)
  expect(crack.fire()).toBe(0)
  // UNCHANGED: the grenade's own 0x54 is row 0 — B's seventy orange sprites on frame 1.
  // exe: effects/rows.md, § Row 0.
  const grenade = createEffectField(() => 0)
  grenade.blast(AT, LOB_EFFECT_ID)
  grenade.update(FRAME_SECONDS)
  expect(grenade.fire()).toBe(70)
  expect(grenade.smoke()).toBe(0)
})
