// PHASE 002 (domain) — a blast's shake, the throws themselves (lib/game/cameraShake.ts).
// What each view of the rig makes of them is unit/shakeByView.spec.ts.
//
// The source is the disasm repo's `weapons/fire/shake-and-tremor.md`.

import { test, expect } from '@playwright/test'

import { createCameraShake, shakeStrength } from '../src/lib/game/cameraShake'
import type { CameraShake, Throw } from '../src/lib/game/cameraShake'
import { exeRand, seeded } from '../src/lib/game/random'

/** Every throw of a blast beside the camera, a step at a time, and how much time is
 * `pictures` of them. A throw is taken the step after it is made. */
const throwsOf = (shake: CameraShake, pictures: number, steps: number): Throw[] => {
  const taken: Throw[] = []
  for (let step = 0; step < steps; step++) {
    const sum = { x: 0, y: 0, z: 0 }
    for (let picture = 0; picture < pictures; picture++) {
      const by = shake.pass(1 / pictures)
      sum.x += by.x
      sum.y += by.y
      sum.z += by.z
    }
    taken.push(sum)
  }
  return taken
}

test('R3 (#1624): a throw a step, a toss for the way and then the amount, whole and below the strength', { tag: '@nodata' }, () => {
  // Six rolls a step: a toss and an amount for each axis, in the order x, y, z.
  const rolls = [1, 250, 2, 250, 3, 99, 0, 97, 1, 98, 0, 197]
  const shake = createCameraShake(() => rolls.shift() ?? 0)
  shake.bang(0)
  // exe: weapons/fire/shake-and-tremor.md, 0x49FF28..0x49FF57 — odd adds the
  // remainder by the strength, even takes it off; 0x49FF59, 0x49FF8A the other two.
  // Beside the camera the strength is 100 (0x43ADA5..0x43AE06, 0x4A052D)…
  shake.pass(1)
  // …and 0x4A0002 takes 2 off it after: 98.
  expect(shake.pass(1)).toEqual({ x: 50, y: -50, z: 99 })
  expect(shake.pass(1)).toEqual({ x: -97, y: 0, z: -1 })
})

test('R3 (#1624): it falls by two a step and is over after fifty', { tag: '@nodata' }, () => {
  // 32767 is odd, and the remainder it leaves is told from any other strength's.
  const shake = createCameraShake(() => 32767)
  shake.bang(0)
  const seen = throwsOf(shake, 1, 60).map(({ x }) => x)
  // exe: weapons/fire/shake-and-tremor.md, 0x4A0002..0x4A0018 — 100, 98 … 2, 0.
  const wanted = Array.from({ length: 50 }, (_, step) => 32767 % (100 - 2 * step))
  expect(seen).toEqual([0, ...wanted, ...Array.from({ length: 9 }, () => 0)])
})

test('R3 (#1624): the same throws whatever the screen’s rate', { tag: '@nodata' }, () => {
  const at = (pictures: number): Throw[] => {
    const shake = createCameraShake(exeRand(seeded(3)))
    shake.bang(2000)
    return throwsOf(shake, pictures, 55)
  }
  // exe: scale/frame-rate.md, 0x47FC3E — the camera's update, its shake with it,
  // once a battle step.
  expect(at(6)).toEqual(at(1))
  expect(at(12)).toEqual(at(1))
})

test('#1624: between two steps a throw is drawn partway', { tag: '@nodata' }, () => {
  const shake = createCameraShake(() => 99)
  shake.bang(0)
  shake.pass(1)
  expect(shake.growing().x).toBe(0)
  shake.pass(0.25)
  expect(shake.growing().x).toBeCloseTo(99 / 4, 6)
  // At the step it is whole, and the view's: what is drawn goes on from there.
  expect(shake.pass(0.75).x).toBe(99)
  expect(shake.growing().x).toBe(0)
  expect(shake.leaving().x).toBe(99)
})

test('#1624: how hard each blast shakes, never under 2 however far', { tag: '@nodata' }, () => {
  // exe: 0x43ADB4..0x43ADDA, 0x43ADF1..0x43AE06, 0x4A052D — the square of the
  // distance over 26844, off 10000, over 100; half of it, whole, doubled.
  expect(shakeStrength(0)).toBe(100)
  expect(shakeStrength(3000)).toBe(96)
  expect(shakeStrength(8192)).toBe(74)
  // exe: 0x43ADF9..0x43ADFE — the half is raised to at least 1, whatever the distance.
  expect(shakeStrength(16384)).toBe(2)
  expect(shakeStrength(100000)).toBe(2)
})

test('#1624: a new blast is written over the shake there is, a stronger one too', { tag: '@nodata' }, () => {
  const second = (distance: number): number[] => {
    const shake = createCameraShake(() => 99)
    shake.bang(0)
    shake.bang(distance)
    return throwsOf(shake, 1, 4).map(({ x }) => x)
  }
  // exe: weapons/fire/shake-and-tremor.md, 0x4A0529..0x4A0534 — no comparison.
  expect(second(8192)).toEqual([0, 99 % 74, 99 % 72, 99 % 70])
  // …so one out of all reach ends it: one throw below 2, and no more.
  expect(second(50000)).toEqual([0, 99 % 2, 0, 0])
})
