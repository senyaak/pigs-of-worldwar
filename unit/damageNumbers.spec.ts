// PHASE 002 (domain) — THE NUMBER OVER A HURT PIG (#807 R2): effect 0x35 as an entry of
// the battle's list. How it moves, how long it is up, what it rolls and what waits for
// it. Pure, no Electron. That the pool keeps it: unit/effectLimit.spec.ts.
//
// Read in the exe: Init's arm 0x488E4F, the update's 0x48B92D, the particle setters
// 0x4870F5 (type 0x23) and 0x486CF3 (type 5); `effects/pool.md` for the slot.

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createDamageNumbers } from '../src/lib/game/damage'
import type { DamageNumbers } from '../src/lib/game/damage'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'

const AT = { x: 100, y: -500, z: 200 }

const rig = (value = 0.5): { field: EffectField; numbers: DamageNumbers; frame: () => number } => {
  let rolls = 0
  const field = createEffectField(() => {
    rolls++
    return value
  })
  return {
    field,
    numbers: createDamageNumbers(field),
    frame() {
      rolls = 0
      field.update(FRAME_SECONDS)
      return rolls
    }
  }
}

test('#807: a number climbs 10 a frame for a hundred frames, shaken by three rolls each', { tag: '@nodata' }, () => {
  const { numbers, field, frame } = rig()
  numbers.show(AT, 25)
  expect(numbers.all()).toEqual([{ ...AT, value: 25, style: 'damage', age: 0 }])
  // exe: 0x488E53 — up 0xA a frame; 0x4870F5 — jitter 10, age step 1. A roll of the
  // middle shakes nothing (0x48A6D6).
  expect(frame()).toBe(3)
  expect(numbers.all()).toEqual([{ x: 100, y: -510, z: 200, value: 25, style: 'damage', age: 1 }])
  for (let n = 2; n < 100; n++) expect(frame()).toBe(3)
  expect(numbers.all()[0].y).toBe(-500 - 990)
  expect(field.all()).toHaveLength(1)
  frame()
  expect(numbers.all()).toEqual([])
  expect(field.all()).toEqual([])
})

test('#807: the shake is −10..+9 on every axis', { tag: '@nodata' }, () => {
  const shaken = (roll: number): number[] => {
    const { numbers, frame } = rig(roll)
    numbers.show(AT, 25)
    frame()
    const [{ x, y, z }] = numbers.all()
    return [x, y, z]
  }
  // exe: 0x48A6D6..0x48A735 — `(rand() % 1024 · 10 >> 9) − 10`, on the engine's y, up:
  // the lowest roll, 0, and the highest, 1023.
  expect(shaken(0)).toEqual([100 - 10, -510 + 10, 200 - 10])
  expect(shaken(1023 / 1024)).toEqual([100 + 9, -510 - 9, 200 + 9])
})

test('#807: a heal rolls for a heart on every sixth of its first sixty frames', { tag: '@nodata' }, () => {
  const { numbers, frame, field } = rig()
  numbers.show(AT, 25, 'heal')
  const laid: number[] = []
  let hearts = 0
  for (let n = 1; n <= 99; n++) {
    // exe: 0x48B933, 0x48B94A — while the counter is 60 or less and divides by 6; two
    // rolls for its place (0x48B966, 0x48B980), then the particle pass's three for each
    // that is up, the heart's own type being shaken by 3 (0x486CF3).
    const born = n <= 60 && n % 6 === 0
    const rolls = frame()
    if (born) laid.push(n)
    // A heart's age step is 5: twenty passes, the one of the frame that laid it the first.
    hearts = laid.filter((from) => n - from < 20).length
    expect(rolls, `frame ${n}`).toBe((born ? 2 : 0) + 3 + 3 * hearts)
  }
  expect(laid).toHaveLength(10)
  frame()
  expect(field.all()).toEqual([])
})

test('#807: the beat after a blow waits a second for a number, and no other wait counts it', { tag: '@nodata' }, () => {
  const { numbers, field, frame } = rig()
  numbers.show(AT, 25)
  expect(numbers.live()).toBe(1)
  // The remake's own second, until #1189 says what the exe waits on.
  for (let n = 1; n < 1 / FRAME_SECONDS; n++) {
    frame()
    expect(numbers.live()).toBe(1)
  }
  frame()
  expect(numbers.live()).toBe(0)
  expect(numbers.all()).toHaveLength(1)
  expect(field.busy()).toBe(false)
})

test('#807: nothing is shown for no points at all', { tag: '@nodata' }, () => {
  const { numbers, field } = rig()
  numbers.show(AT, 0)
  expect(field.all()).toEqual([])
})
