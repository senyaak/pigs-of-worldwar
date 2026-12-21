// PHASE 002 (domain) — #728: a bird's frame. Pure.
//
// `objects/animals.md` § The bird (the disasm repo): the BYRD2 arm of the
// animals' update 0x438920, 0x438951..0x438C6B. The exe's `rand()` is scripted,
// so each assertion says which draw it is. lib/game/birdFlight.ts.

import { test, expect } from '@playwright/test'

import type { Rand } from '../src/lib/game/ambientAirship'
import { KIND, makeAnimal } from '../src/lib/game/animals'
import type { Animal } from '../src/lib/game/animals'
import { birdError, stepBird } from '../src/lib/game/birdFlight'

/** `rand()` answering `draw` for ever. */
const always = (draw: number): Rand => () => draw

/** A bird at (x, y, z) going to (tx, tz), yaw `yaw`. */
const bird = (at: { x: number; y: number; z: number }, target: { x: number; z: number }, yaw = 0): Animal => {
  const one = makeAnimal(0, KIND.BYRD2, at, yaw, always(0))
  one.target = { ...target, y: at.y }
  one.yaw = yaw
  return one
}

test('#728 R1: on course it flies 32 a frame along its yaw, at one height', { tag: '@nodata' }, () => {
  const one = bird({ x: 0, y: -1000, z: 0 }, { x: 8000, z: 0 })
  for (let i = 0; i < 10; i++) stepBird(one, always(1))
  // exe: objects/animals.md, 0x438BD5 — 0x44E620(0x20, yaw) added to x and z;
  // the arm writes x and z only, so the height never changes.
  expect(one.x).toBe(320)
  expect(one.z).toBe(0)
  expect(one.y).toBe(-1000)
  expect(one.turning).toBe(0)
})

test('#728 R1: within 512 on x and z it takes a new target and does not move that frame', { tag: '@nodata' }, () => {
  const one = bird({ x: 0, y: -1000, z: 0 }, { x: 511, z: -511 })
  one.turning = 5
  // exe: 0x4389FF, 0x438A38 — |target − body| < 0x200 on both; then
  // 0x438A3F..0x438A72 — ((rand % 0x30) − 0x18) << 9, x then z, the turn count
  // 0, and the ret at 0x438A8B before the move. The wing count draws no rand
  // on its first frame (it steps to 1).
  const draws = [0x30 + 3, 0x30 + 0x20]
  let at = 0
  stepBird(one, () => draws[at++])
  expect(one.target.x).toBe((3 - 0x18) << 9)
  expect(one.target.z).toBe((0x20 - 0x18) << 9)
  expect(one.turning).toBe(0)
  expect({ x: one.x, z: one.z }).toEqual({ x: 0, z: 0 })
  // 512 out on x alone is not arrived.
  const far = bird({ x: 0, y: -1000, z: 0 }, { x: 512, z: 0 })
  stepBird(far, always(1))
  expect(far.x).toBe(32)
})

test('#728 R1: off course it always turns the same way, faster the longer, banking', { tag: '@nodata' }, () => {
  // A target just to its right (negative error) and one just to its left: the
  // yaw grows either way (0x438A94..0x438A97 drops the sign; 0x438B54 adds).
  for (const side of [1, -1]) {
    const one = bird({ x: 0, y: -1000, z: 0 }, { x: 4000, z: side * 3000 }, 0)
    const yaws: number[] = []
    for (let i = 0; i < 6; i++) {
      stepBird(one, always(1))
      yaws.push(one.yaw)
    }
    // exe: 0x438AA2..0x438AB8 the count steps; 0x438B37..0x438B61 the yaw grows
    // by min(count, 0x7F) / 4: 0, 0, 0, 1, 1, 1 → 0, 0, 0, 1, 2, 3.
    expect(yaws).toEqual([0, 0, 0, 1, 2, 3])
    // exe: 0x438AD6..0x438B09 — the bank steps one toward the count.
    expect(one.bank).toBe(6)
    // exe: 0x438B67..0x438BB5 — slot +0x4C, Ry(−yaw)·Rx(4·bank)·Rz(0).
    expect(one.turn).toEqual({ order: 'yxz', y: (-3) & 0xfff, x: 24, z: 0 })
  }
})

test('#728 R1: on course again the count is 0 and the bank falls by 4 to level', { tag: '@nodata' }, () => {
  const one = bird({ x: 0, y: -1000, z: 0 }, { x: 8000, z: 0 })
  one.bank = 6
  one.turning = 40
  // exe: 0x438B75..0x438BB5 — within 0x30: the count 0, the bank less 4, not
  // under 0, and the turn written while it was above 0.
  stepBird(one, always(1))
  expect(one.turning).toBe(0)
  expect(one.bank).toBe(2)
  expect(one.turn.x).toBe(8)
  stepBird(one, always(1))
  expect(one.bank).toBe(0)
  expect(one.turn.x).toBe(0)
  // exe: 0x4394D0 — within 0x30 counts as on course.
  expect(Math.abs(birdError(one))).toBeLessThanOrEqual(0x30)
})

test('#728 R1, R2: the wings beat at 3, 6, 9 and 12, one time in four again, else glide to 80', { tag: '@nodata' }, () => {
  const one = bird({ x: 0, y: -1000, z: 0 }, { x: 30000, z: 0 })
  const kinds: number[] = []
  // rand & 3 not 0 at 12: no second beat (0x4389A4..0x4389AB).
  for (let i = 0; i < 13; i++) {
    stepBird(one, always(1))
    kinds.push(one.kind)
  }
  // exe: 0x43896A..0x43899D — 3 → 0x4B BYRD21, 6 → BYRD2, 9 → 0x4C BYRD22,
  // 12 → BYRD2; the kind holds between.
  const B2 = KIND.BYRD2
  const B21 = KIND.BYRD21
  const B22 = KIND.BYRD22
  expect(kinds).toEqual([B2, B2, B21, B21, B21, B2, B2, B2, B22, B22, B22, B2, B2])
  expect(one.wings).toBe(13)
  // exe: 0x4389AF..0x4389BE — on to 80 and back to 0 there: about 2.7 s at 25.
  for (let i = 13; i < 80; i++) stepBird(one, always(1))
  expect(one.wings).toBe(0)
  // exe: 0x4389AD — at 12, rand & 3 of 0 starts the count over: a second beat.
  const again = bird({ x: 0, y: -1000, z: 0 }, { x: 30000, z: 0 })
  for (let i = 0; i < 12; i++) stepBird(again, always(4))
  expect(again.wings).toBe(0)
})

test('#728 R1: the wings held still while it turns hard', { tag: '@nodata' }, () => {
  const one = bird({ x: 0, y: -1000, z: 0 }, { x: -4000, z: 1 })
  one.turning = 0x40
  one.wings = 2
  // exe: 0x438965, 0x4389B7..0x4389BE — a turn count of 0x40 or more: BYRD2
  // and the count back to 0, every frame.
  stepBird(one, always(1))
  expect(one.kind).toBe(KIND.BYRD2)
  expect(one.wings).toBe(0)
})
