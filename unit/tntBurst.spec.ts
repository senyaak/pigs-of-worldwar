// PHASE 002 (domain) — TNT and the SUPER TNT go off as effect 0x59, which reads
// parameter row 15: one dim cloud, three warm rings stacked one over the other, and
// smoke thrown straight up. Not the grenade's 0x54 on row 0. Pure, no Electron.
//
// Every number is out of the original: the destructor arm both charges share,
// 0x4340c6 (`weapons/mines.md`), the slot map at 0x489680 (`effects/parameters.md`),
// and row 15 of the table at 0x4D61E8, scaled by 0x4D6C88 (`effects/rows.md`,
// § Row 15; `python effects/row4.py 15` prints it).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { LOB_EFFECT_ID } from '../src/lib/game/blast'
import { createEffectField } from '../src/lib/game/effectField'
import { TNT_EFFECT } from '../src/lib/game/effects'
import { lobOf } from '../src/lib/game/grenade'
import { loneEffect } from './loneEffect'
import type { LoneEffect } from './loneEffect'

const TNT = 37
const SUPER_TNT = 38
const GRENADE = 19
const AT = { x: 0, y: 0, z: 0 }

const frames = (effect: LoneEffect, n: number): void => {
  for (let i = 0; i < n; i++) effect.step(() => 0)
}

test('TNT and the SUPER TNT go off as effect 0x59, a grenade still as 0x54', { tag: '@nodata' }, () => {
  // exe: weapons/mines.md, 0x4340c6 — the destructor arm of rows 53 (TNT) and 52
  // (SUPER TNT) spawns effect 0x59.
  expect(lobOf(TNT)).toMatchObject({ effect: 0x59 })
  expect(lobOf(SUPER_TNT)).toMatchObject({ effect: 0x59 })
  // exe: effects/parameters.md, the slot map at 0x489680 — 0x59 is the one id on row 15.
  expect(TNT_EFFECT).toMatchObject({ id: 0x59, kind: 15 })
  // exe: effects/parameters.md, 0x432e75 — the grenade's own arm pushes 0x54, its
  // row carries no id of its own and falls to the family's.
  expect(lobOf(GRENADE)).not.toBeNull()
  expect(lobOf(GRENADE)).not.toHaveProperty('effect')
  expect(LOB_EFFECT_ID).toBe(0x54)
  // UNCHANGED: what the two charges do, as against what they look like.
  // exe: weapons/mines.md, rows 53 and 52 — +0x04 blast, +0x08 force, +0x0C damage.
  expect(lobOf(TNT)).toMatchObject({ damage: 6400, blast: 2048, force: 5200 })
  expect(lobOf(SUPER_TNT)).toMatchObject({ damage: 25600, blast: 2048, force: 6500 })
})

test('row 15 is A F G H I J K, to the number', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 15 — the row at 0x4D6A49 through the scale table at
  // 0x4D6C88; a stage's frame is its `when` + 1 (effects/stages.md, 0x48BC81).
  // A: when 0, 70, colour 5,2,0, up 5, out 3, gravity 30, size 4.
  expect(TNT_EFFECT.clouds).toEqual([{ at: 1, count: 70, colour: [5, 2, 0], up: 5, out: 3, gravity: 30, size: 4 }])
  // F, G, H: when 0, 4, 8; radius 0, growth 140, drift -3, width 0, spread 55, steps
  // 10, 12, 15, colour 15,13,7; lifts +100, +300, +600 with +y up, so -100, -300,
  // -600 in the remake's Y-down space (effects/stages.md, § +y is UP).
  const ring = { radius: 0, growth: 140, drift: -3, width: 0, spread: 55, colour: [15, 13, 7] }
  expect(TNT_EFFECT.rings).toEqual([
    { ...ring, at: 1, step: 10, lift: -100 },
    { ...ring, at: 5, step: 12, lift: -300 },
    { ...ring, at: 9, step: 15, lift: -600 }
  ])
  // I: when 0, 5, up 90, out 0, jitter 45, gravity 32, step 13; J: when 3, 4, step 12 —
  // both in 0x48c160's hard-coded grey 0x4210 (effects/burst.md). K: when 2, 2, step
  // 12, colour 13,13,6 out of the row.
  const puff = { out: 0, up: 90, jitter: 45, gravity: 32 }
  expect(TNT_EFFECT.bursts).toEqual([
    { ...puff, at: 1, count: 5, colour: [16, 16, 16], step: 13, size: 10, growth: -8, brightness: 15 },
    { ...puff, at: 4, count: 4, colour: [16, 16, 16], step: 12, size: 10, growth: -8, brightness: 16 },
    { ...puff, at: 3, count: 2, colour: [13, 13, 6], step: 12, size: 10, growth: 10, brightness: 8 }
  ])
  // B, C, D, E and L are off (effects/parameters.md, the stage table).
  expect(TNT_EFFECT.jets).toBeUndefined()
})

test('the three rings go up one over the other, four frames apart', { tag: '@nodata' }, () => {
  const effect = loneEffect(TNT_EFFECT, AT)
  const heights: number[] = []
  for (let frame = 1; frame <= 9; frame++) {
    frames(effect, 1)
    for (const one of effect.rings) if (!heights.includes(one.y)) heights.push(one.y)
    // exe: effects/rows.md, § Row 15 — F, G and H on when 0, 4 and 8.
    const born = [1, 5, 9].filter((at) => at <= frame).length
    // F lives 100 / 10 frames, so it is still up when H is born on frame 9.
    expect(effect.rings, `rings on frame ${frame}`).toHaveLength(born)
  }
  // exe: effects/rows.md, § Row 15 — lifts +100, +300, +600 above the blast, +y up.
  expect(heights).toEqual([-100, -300, -600])
})

test('the field draws 0x59 with row 15, and 0x54 still with row 0', { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.blast(AT, 0x59)
  field.update(FRAME_SECONDS)
  // exe: effects/rows.md, § Row 15 — frame 1 is A's cloud, F's ring and I's five puffs.
  expect(field.rings()).toBe(1)
  expect(field.smoke()).toBe(5)
  expect(field.fire()).toBe(70)
  field.clear()
  field.blast(AT, LOB_EFFECT_ID)
  field.update(FRAME_SECONDS)
  // exe: effects/rows.md, § Row 0 — no ring at all, and B's cloud alone on frame 1.
  expect(field.rings()).toBe(0)
  expect(field.smoke()).toBe(0)
})
