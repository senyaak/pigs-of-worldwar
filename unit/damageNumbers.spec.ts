// PHASE 002 (domain) — THE NUMBER OVER A HURT PIG (#807 R2): effect 0x35 as an entry of
// the battle's list. How it moves, how long it is up, what it rolls and what waits for
// it; its colour and what it says, and the hearts of a heal's (#1710). Pure, no Electron.
// That the pool keeps it: unit/effectLimit.spec.ts. How its digits lie on the screen:
// unit/numberDigits.spec.ts.
//
// Read in the exe: Init's arm 0x488E4F, the update's 0x48B92D, the particle setters
// 0x4870F5 (type 0x23) and 0x486CF3 (type 5); `effects/pool.md` for the slot.

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createDamageNumbers } from '../src/lib/game/damage'
import type { DamageNumbers, NumberStyle } from '../src/lib/game/damage'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { moteWidth } from '../src/lib/game/motes'
import type { Mote } from '../src/lib/game/motes'
import { particleChannel } from '../src/lib/game/particleDraw'
import { liveMotes } from '../src/lib/game/particleSlots'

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

test('#1710 R1: the hearts rise one after another, 100 over the number and up to 50 off it, and are out in twenty frames', { tag: '@nodata' }, () => {
  const hearts = (field: EffectField): Mote[] =>
    field.all().flatMap(({ number }) => (number === null ? [] : liveMotes(number.slots).filter(({ kind }) => kind.type === 5)))
  // exe: 0x48B95D..0x48B980 — `rand() % 100 − 50` on x and on z. The roll is the same for
  // both here, and the number's own shake too, so the number is where it was, less the
  // shake (0x48A6D6), and the heart is laid by it before either moves.
  const born = (roll: number): { off: number; over: number } => {
    const { numbers, frame, field } = rig(roll)
    numbers.show(AT, 25, 'heal')
    for (let n = 1; n < 6; n++) frame()
    expect(hearts(field), 'before the sixth frame').toEqual([])
    const [before] = numbers.all()
    frame()
    const [heart] = hearts(field)
    // Its own first pass is over: shaken by −3..+2 (0x486CF3), 5 up (0x48B995) and its
    // gravity's 1 more.
    const shake = Math.floor((Math.floor(roll * 1024) * 3) / 512) - 3
    expect(heart.x - before.x).toBe(heart.z - before.z)
    return { off: heart.x - before.x - shake, over: before.y - heart.y - shake - 6 }
  }
  expect(born(0)).toEqual({ off: -50, over: 100 })
  expect(born(0.5)).toEqual({ off: 0, over: 100 })
  expect(born(1023 / 1024)).toEqual({ off: 49, over: 100 })

  const { numbers, frame, field } = rig()
  numbers.show(AT, 25, 'heal')
  for (let n = 1; n <= 6; n++) frame()
  const [first] = hearts(field)
  const from = first.y
  const life = [{ up: 0, age: first.age, width: moteWidth(first, 480) }]
  for (let n = 1; n <= 18; n++) {
    frame()
    life.push({ up: from - first.y, age: first.age, width: moteWidth(first, 480) })
  }
  // exe: 0x48A747 — gravity −1, so 6 up on its first frame, 7 on its second and so on; 0x486CF3
  // — age step 5. 0x489CCB..0x489D16 — 2·age/10 × 6000 over the screen's 480.
  life.forEach((one, n) => {
    expect(one.up, `after ${n} more`).toBe(6 * n + (n * (n + 1)) / 2)
    expect(one.age).toBe(5 * (n + 1))
    expect(one.width).toBe(Math.floor((5 * (n + 1)) / 5) * 12.5)
  })
  // Four were laid by now, and the first is gone on its twentieth pass (0x48A783).
  expect(hearts(field)).toHaveLength(4)
  frame()
  expect(hearts(field)).not.toContain(first)
  // …and the last, of the sixtieth frame, on the seventy-ninth.
  for (let n = 26; n < 79; n++) frame()
  expect(hearts(field)).toHaveLength(1)
  frame()
  expect(hearts(field)).toEqual([])
  expect(numbers.all()).toHaveLength(1)
})

test('#1710 R1: a heart is dark, then red, and fades; the red it has over a byte is lost', { tag: '@nodata' }, () => {
  // exe: 0x489CD7..0x489D90 — 25·(31·(100 − age) >> 4) >> 4 of red, kept in a byte: 287 is
  // 31, 271 is 15 and 256 is 0. The rest goes into the alpha.
  const red = (age: number): number => particleChannel(25, 0x1f, age)
  expect([5, 10, 15].map(red)).toEqual([31, 15, 0])
  expect([20, 40, 60, 80, 95].map(red)).toEqual([242, 181, 120, 59, 14])
  // …and 5 of blue, which never gets there.
  expect([5, 20, 50, 95].map((age) => particleChannel(5, 0x1f, age))).toEqual([57, 48, 30, 2])
})

test('#1710 R2: a hit\'s number is in the colour of the hurt pig\'s skin, what is no pig\'s in the first, a heal\'s in red', { tag: '@nodata' }, () => {
  const colourOf = (style?: NumberStyle, skin?: number): readonly number[] => {
    const { numbers, field } = rig()
    numbers.show(AT, 25, style, skin)
    const [{ number }] = field.all()
    if (number === null) throw new Error('no number is up')
    return number.slots[0].kind.colour
  }
  // exe: 0x487C33..0x487C73 — the record of 0x4CF1E0, each channel over 8.
  expect([0, 1, 2, 3, 4, 5, 6].map((skin) => colourOf('damage', skin))).toEqual([
    [8, 30, 8],
    [8, 30, 30],
    [8, 8, 30],
    [31, 31, 31],
    [30, 8, 8],
    [30, 30, 8],
    [31, 4, 31]
  ])
  // exe: 0x48DA59, 0x43F75D, 0x49A2A5 — a skin of 0 for the dummy, a building, a vehicle.
  expect(colourOf()).toEqual([8, 30, 8])
  // exe: 0x487C19 — 0x6405, whoever the pig is.
  expect(colourOf('heal', 3)).toEqual([25, 0, 5])
})

test('#1710 R2: a number is the whole points, and a hit of less than one has none', { tag: '@nodata' }, () => {
  const said = (value: number, style?: NumberStyle): number[] => {
    const { numbers } = rig()
    numbers.show(AT, value, style)
    return numbers.all().map((one) => one.value)
  }
  // exe: 0x467B4B, 0x467B68 — over 127 of 128ths, and then shifted by seven.
  expect([0.99, 1, 29.9].map((value) => said(value))).toEqual([[], [1], [29]])
  // exe: 0x46806E, 0x46807A — a heal of anything at all.
  expect([0, 0.5, 7.5].map((value) => said(value, 'heal'))).toEqual([[], [0], [7]])
})
