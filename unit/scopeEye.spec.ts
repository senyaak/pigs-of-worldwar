// PHASE 002 (domain) — THE RIFLE CAMERA'S EYE (#1874): the point of the hand it
// stands at, its height's lag, and the ground it is kept over. Pure.
// lib/game/scopeEye.ts.
//
// Every number is the disasm repo's `weapons/fire/rifle-cam.md`, the handler
// 0x4A2E30. How high that comes to on a posed pig is e2e/000/rifle-eye.spec.ts.

import { expect, test } from '@playwright/test'

import type { Pig } from '../src/lib/game/game'
import { HAND_BONE } from '../src/lib/game/pose'
import type { Point, Pose } from '../src/lib/game/pose'
import type { GroundAt } from '../src/lib/game/pressCamera'
import { createScopeEye } from '../src/lib/game/scopeEye'

const PIG = {} as Pig
/** Ground far under everything. */
const DEEP: GroundAt = () => 1000

/** An eye on a hand that is put where the spec says, game space (Y down). */
const eyeOn = (ground: GroundAt) => {
  const asked: { bone: number; offset: Point }[] = []
  let hand: Point = { x: 0, y: 0, z: 0 }
  const pose: Pose = {
    boneToWorld: (_pig, bone, offset) => {
      asked.push({ bone, offset })
      return hand
    }
  }
  const eye = createScopeEye(pose, ground)
  const step = (at: Point): Point | null => {
    hand = at
    eye.update(PIG, true)
    return eye.at()
  }
  return { asked, step }
}

test('R1: the eye stands at (44, 32, 0) of the hand, nothing along the barrel', { tag: '@nodata' }, () => {
  const { asked, step } = eyeOn(DEEP)
  step({ x: 0, y: -200, z: 0 })
  // exe: 0x4A2E72..0x4A2EC0 — bone 5, x and y of row 14 of 0x4D0EE0, 0 for z (0x4A2E9A).
  expect(asked).toEqual([{ bone: HAND_BONE, offset: { x: 44, y: 32, z: 0 } }])
  expect(HAND_BONE).toBe(5)
})

test('its height follows the hand by a third a frame, x and z at once', { tag: '@nodata' }, () => {
  const { step } = eyeOn(DEEP)
  step({ x: 0, y: -200, z: 0 })
  // exe: 0x4A304E..0x4A3082 — y moves by 0.333 of the way, [0x4BD6C8].
  const next = step({ x: 30, y: -300, z: 60 })
  expect(next?.x).toBe(30)
  expect(next?.y).toBeCloseTo(-233.3, 6)
  expect(next?.z).toBe(60)
})

test('the eye is never under the ground, and its lag goes on from where it was held', { tag: '@nodata' }, () => {
  // The ground 250 up at x = 0 and far below past x = 100.
  const { step } = eyeOn((x) => (x < 100 ? -250 : 1000))
  // exe: 0x4A31A1..0x4A31B0 — lower than the ground under it, it stands on it.
  expect(step({ x: 0, y: -200, z: 0 })?.y).toBe(-250)
  // exe: 0x4A2E64 reads back the camera's own height, the held one.
  expect(step({ x: 200, y: -200, z: 0 })?.y).toBeCloseTo(-250 + 50 * 0.333, 6)
  // Over the ground it is left alone.
  expect(eyeOn(() => -250).step({ x: 0, y: -300, z: 0 })?.y).toBe(-300)
})

test('past 15000 on either axis the ground is not asked', { tag: '@nodata' }, () => {
  // exe: 0x4A316D..0x4A318F — strictly inside ±15000 on x and z.
  const held = (x: number, z: number): number | undefined => eyeOn(() => -250).step({ x, y: -200, z })?.y
  for (const [x, z] of [[15000, 0], [-15000, 0], [0, 15000], [0, -15000]]) expect(held(x, z), `${x}, ${z}`).toBe(-200)
  for (const [x, z] of [[14999, 0], [-14999, 0], [0, 14999], [0, -14999]]) expect(held(x, z), `${x}, ${z}`).toBe(-250)
})
