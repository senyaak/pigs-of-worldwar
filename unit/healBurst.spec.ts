// PHASE 002 (domain) — the MEDICINE BALL bursts as effect 0x60, which reads parameter
// row 4: one slow blue-violet ring that runs a hundred frames, and twenty blue motes.
// No cloud. Pure, no Electron.
//
// Every number is out of the original: the ball's destructor (kind 0x25's, 0x4331D1)
// and row 4 of the table at 0x4D61E8, scaled by 0x4D6C88 (`effects/rows.md`, § Row 4,
// the row at 0x4D6424; `python effects/row4.py 4` prints it).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HEAL_EFFECT_ID } from '../src/lib/game/blast'
import { createEffectField } from '../src/lib/game/effectField'
import { HEAL_EFFECT, RING_DEAD } from '../src/lib/game/effects'
import { lobOf } from '../src/lib/game/grenade'
import { SKILL } from '../src/lib/game/skills'
import { loneEffect } from './loneEffect'
import type { LoneEffect } from './loneEffect'

const AT = { x: 0, y: 0, z: 0 }

const frames = (effect: LoneEffect, n: number): void => {
  for (let i = 0; i < n; i++) effect.step(() => 0)
}

test('R1: row 4 is F, K and L, to the number, and nothing else', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 4 — read by id 0x60 alone, the medicine ball's burst.
  expect(HEAL_EFFECT).toMatchObject({ id: 0x60, kind: 4 })
  expect(HEAL_EFFECT_ID).toBe(0x60)
  // exe: effects/rows.md, § Row 4, the row at 0x4D6424 — F: when 0, radius 20, growth
  // 75, drift 0, width 20, spread 60, step 1, colour (4,2,10), lift +100 with +y up, so
  // -100 in the remake's Y-down space (effects/ring.md, § The eleven parameters, +9).
  expect(HEAL_EFFECT.rings).toEqual([
    { at: 1, radius: 20, growth: 75, drift: 0, width: 20, spread: 60, step: 1, colour: [4, 2, 10], lift: -100 }
  ])
  // exe: effects/rows.md, § Row 4 — K: when 0, 10, up 10, out 10, jitter 15, gravity 2,
  // step 1, colour (4,1,16); L: when 0, 10, up 20, out 10, jitter 10, gravity 2, step 1,
  // colour (4,1,9), the row's own through 0x48C860.
  expect(HEAL_EFFECT.bursts).toEqual([
    { at: 1, count: 10, colour: [4, 1, 16], out: 10, up: 10, jitter: 15, gravity: 2, step: 1, size: 9, growth: 30, brightness: 31 },
    { at: 1, count: 10, colour: [4, 1, 9], out: 10, up: 20, jitter: 10, gravity: 2, step: 1, size: 8, growth: 19, brightness: 16 }
  ])
  // exe: effects/rows.md, § Row 4 — "no clouds, no fireball": A and B are off, and so
  // are the authored G, D, E, C, I and J.
  expect(HEAL_EFFECT.clouds ?? []).toEqual([])
  expect(HEAL_EFFECT.jets ?? []).toEqual([])
})

test('R1: the ring grows a hundred frames, to 7520 units, and no cloud goes up', { tag: '@nodata' }, () => {
  const effect = loneEffect(HEAL_EFFECT, AT)
  frames(effect, 1)
  // exe: effects/rows.md, § Row 4 — all three stages on frame 1; the ring sits 100
  // above the burst (effects/ring.md, +9, +y up), so at -100 Y-down.
  expect(effect.rings).toHaveLength(1)
  expect(effect.smoke).toHaveLength(20)
  expect(effect.clouds).toHaveLength(0)
  const [ring] = effect.rings
  expect(ring.y).toBe(-100)
  // A ring a fresh effect throws on its first frame grows from the frame after
  // (effects/child-first-update.md, 0x4A896B).
  expect(ring.radius).toBe(20)
  for (let frame = 2; frame <= 100; frame++) {
    frames(effect, 1)
    // exe: effects/ring.md, 0x48a840 — the age steps by 1 and the radius by 75 a frame.
    expect(effect.rings, `the ring on frame ${frame}`).toHaveLength(1)
    expect(effect.rings[0].radius).toBe(20 + 75 * (frame - 1))
    expect(effect.rings[0].age).toBe(frame - 1)
    expect(effect.clouds, `a cloud on frame ${frame}`).toHaveLength(0)
  }
  // exe: effects/ring.md, 0x48a840 — the hundredth step takes the age to 100, where
  // the ring dies, and the radius to 20 + 75 × 100 = 7520 (effects/rows.md, § Row 4).
  expect(effect.rings[0].radius + effect.rings[0].growth).toBe(7520)
  expect(effect.rings[0].age + effect.rings[0].step).toBe(RING_DEAD)
  frames(effect, 1)
  expect(effect.rings).toHaveLength(0)
})

test('R1: the field draws 0x60 with row 4: a ring and twenty motes, no cloud', { tag: '@nodata' }, () => {
  const field = createEffectField(() => 0)
  field.blast(AT, 0x60)
  field.update(FRAME_SECONDS)
  // exe: effects/rows.md, § Row 4 — frame 1 is F's ring and K's and L's ten each.
  expect(field.rings()).toBe(1)
  expect(field.smoke()).toBe(20)
  expect(field.fire()).toBe(0)
})

test('UNCHANGED: the ball heals as far and as much as before', { tag: '@nodata' }, () => {
  // exe: weapons/medic.md, kind 37's destructor 0x4331D1 — it reads the row live:
  // radius 2048, force 0, amount 5120. What the burst looks like is not what it does.
  expect(lobOf(SKILL.MEDICINE_BALL)).toMatchObject({ kind: 37, damage: 5120, blast: 2048, force: 0, heals: true })
})
