// PHASE 002 (domain) — THE FRAME A JUMP IS ASKED ON STILL TAKES ITS WALKING STEP (#1726):
// `movement/jump.md` § The launch in the disasm repo. lib/game/locomotion.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { terrain } from './fixture'

const FLAT = terrain(() => 0)
const STILL = { walk: 0, turn: 0, jump: false }

/** What one step of the engine is asked. */
const drive = (pig: LocomotionState, intent: Partial<typeof STILL>, obstruction: Obstruction = NO_OBSTACLES): void =>
  updateLocomotion(pig, FLAT, { ...STILL, ...intent }, STEP_SECONDS, obstruction)

/** Ask for a jump under `walk` and go on, with `held` down, until the jump or a fall has
 * the pig. How many of the engine's steps that took. */
const ask = (pig: LocomotionState, walk: number, obstruction?: Obstruction, held = walk): number => {
  drive(pig, { walk, jump: true }, obstruction)
  let steps = 1
  for (; pig.airborne === null && pig.windUp <= 0 && steps < 10; steps++) drive(pig, { walk: held }, obstruction)
  return steps
}

/** The engine's steps one of the exe's frames ends in: 40 ms (0x48F02B). */
const STEPS_IN_ONE = Math.ceil(FRAME_SECONDS / STEP_SECONDS)

test('R1 WHEN a running pig is asked to jump THEN it moves its 52 on that frame too and then leaves the ground', { tag: '@nodata' }, () => {
  const pig = createLocomotion(FLAT, 0, 0, 0)
  // On the run already, and in the middle of a step.
  for (let i = 0; i < 4; i++) drive(pig, { walk: 1 })
  const from = pig.z
  expect(from).toBeGreaterThan(0)
  const steps = ask(pig, 1)
  // exe: movement/jump.md, 0x46B6B9, 0x46C199 — the step, then the launch: 64 by a
  // grunt's 13 sixteenths.
  expect(pig.z - from).toBeCloseTo(52, 6)
  expect(pig.y).toBeCloseTo(0, 6)
  expect(pig.airborne, 'off the ground').not.toBeNull()
  expect(steps, 'in that one frame').toBe(STEPS_IN_ONE)
  // exe: 0x46C1E7..0x46C1F8 — 48 and half the step, straight up.
  expect(-(pig.airborne?.vy ?? 0) * FRAME_SECONDS).toBeCloseTo(74, 6)
  expect(pig.airborne?.vz).toBe(0)
})

test('R1 the step is the frame’s, whatever is held for the rest of it', { tag: '@nodata' }, () => {
  // exe: 0x46B227..0x46B289, 0x46C199 — both read off the movement byte of the one update.
  for (const held of [0, -1]) {
    const pig = createLocomotion(FLAT, 0, 0, 0)
    ask(pig, 1, NO_OBSTACLES, held)
    expect(pig.z, `${held} held`).toBeCloseTo(52, 6)
    expect(pig.airborne, `${held} held`).not.toBeNull()
  }
})

test('R2 WHEN a pig backing away is asked to jump THEN it moves its 26 back on that frame, then crouches', { tag: '@nodata' }, () => {
  const pig = createLocomotion(FLAT, 0, 0, 0)
  const steps = ask(pig, -1)
  // exe: movement/jump.md, 0x46B6B9, 0x46C199 — 32 by 13 sixteenths, backwards.
  expect(pig.z).toBeCloseTo(-26, 6)
  expect(steps, 'in that one frame').toBe(STEPS_IN_ONE)
  // exe: 0x46C220..0x46C254 — a step not above 0 takes clip 8 first.
  expect(pig.airborne).toBeNull()
  expect(pig.clip).toBe(ANIM.JUMP_START)
  for (let i = 0; pig.airborne === null && i < 120; i++) drive(pig, { walk: -1 })
  expect(pig.airborne, 'and leaves after it').not.toBeNull()
  expect(pig.z, 'the crouch goes nowhere').toBeCloseTo(-26, 6)
})

test('R3 WHEN that step leads off an edge THEN the pig starts to fall and there is no jump on that frame', { tag: '@nodata' }, () => {
  /** A top 400 up that ends at z = 512, and nothing past it. */
  const deck: Obstruction = { ...NO_OBSTACLES, standOn: (_x, z) => (z <= 512 ? -400 : null) }
  const pig = createLocomotion(FLAT, 0, 505, 0, { y: -400, obstruction: deck })
  ask(pig, 1, deck)
  // exe: movement/jump.md, 0x46B969, 0x46B974 — the fall starts and the launch is left out:
  // level, and with no push to come (0x46B96E).
  expect(pig.airborne).not.toBeNull()
  expect(pig.airborne?.vy).toBe(0)
  expect(pig.airborne?.pushIn).toBeNull()
  // …nor one later: it only falls from there, and is on its feet at the end.
  let highest = pig.y
  for (let i = 0; pig.airborne !== null && i < 240; i++) {
    drive(pig, {}, deck)
    highest = Math.min(highest, pig.y)
  }
  expect(highest).toBeGreaterThanOrEqual(-400)
  expect(pig.airborne, 'down').toBeNull()
  for (let i = 0; i < 2 * STEPS_IN_ONE; i++) drive(pig, {}, deck)
  expect(pig.airborne, 'and stays down').toBeNull()
  expect(pig.windUp).toBe(0)
})

test('R4 WHEN that step is refused by what stands in the way THEN the pig does not get its step ahead, and the jump comes all the same', { tag: '@nodata' }, () => {
  /** Too high to step up onto, and on the sides as well, so there is no way round. */
  const wall: Obstruction = { ...NO_OBSTACLES, blocks: (x, z) => Math.hypot(x, z) > 20 }
  const pig = createLocomotion(FLAT, 0, 0, 0)
  expect(ask(pig, 1, wall), 'in that one frame').toBe(STEPS_IN_ONE)
  // exe: movement/jump.md, 0x46B8B9, 0x46BAC8, 0x46C199 — refused, and on to the launch.
  expect({ x: pig.x, z: pig.z }).toEqual({ x: 0, z: 0 })
  expect(pig.airborne, 'off the ground').not.toBeNull()
  // The step asked for, not the one it got, is in the launch (0x46C1D9..0x46C1F8).
  expect(-(pig.airborne?.vy ?? 0) * FRAME_SECONDS).toBeCloseTo(74, 6)
})

test('UNCHANGED: a jump from a stand crouches where it is asked, there and then', { tag: '@nodata' }, () => {
  const pig = createLocomotion(FLAT, 0, 0, 0)
  // exe: movement/jump.md, 0x46BAC1, 0x46C199 — no step, straight to the launch.
  expect(ask(pig, 0)).toBe(1)
  expect(pig.z).toBe(0)
  expect(pig.clip).toBe(ANIM.JUMP_START)
})
