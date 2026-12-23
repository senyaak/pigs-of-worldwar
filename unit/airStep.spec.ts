// PHASE 002 (domain) — A PIG IN THE AIR MOVES BY THE EXE'S OWN STEP (#1701): the
// frame's order out of `movement/physics.md` § The step's order in the disasm repo,
// flown at the engine's own sixtieths. lib/game/airStep.ts, lib/game/locomotion.ts.

import { expect, test } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { copyLocomotion, createLocomotion, redirect, updateLocomotion } from '../src/lib/game/locomotion'
import type { Airborne, LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { DropLift, createDrop, cutChute, fallDrop } from '../src/lib/game/parachute'
import type { DropState } from '../src/lib/game/parachute'
import { PIG_HALF } from '../src/lib/game/pigBox'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

const STILL = { walk: 0, turn: 0, jump: false }
const FLAT = terrain(() => 0)
/** The engine's steps in five of the exe's frames, which is where the two meet:
 * 200 ms (0x48F02B: a frame is 40). */
const STEPS_IN_FIVE = 12

interface Point {
  x: number
  y: number
  z: number
}

/** Units a frame, up positive, as the exe has them. */
interface Flight {
  at: Point
  v: Point
}

/**
 * One frame of the exe's, up positive, written out from the reading and not from the
 * code: the pull from the speed as it was (0x40A950), a 128th off (0x410DE0), the
 * move, and only then the pull.
 */
const exeFrame = ({ at, v }: Flight, terminal = 320, over = 32): Flight => {
  const axis = (p: number, s: number, toward: number): [number, number] => {
    const pull = (toward - s) / over
    const dragged = s - s / 128
    return [p + dragged, dragged + pull]
  }
  const [x, vx] = axis(at.x, v.x, 0)
  const [y, vy] = axis(at.y, v.y, -terminal)
  const [z, vz] = axis(at.z, v.z, 0)
  return { at: { x, y, z }, v: { x: vx, y: vy, z: vz } }
}

const pigAt = (query: TerrainQuery, { x, y, z }: Point): LocomotionState => {
  const state = createLocomotion(query, x, z, 0)
  state.y = -y
  state.heldAtLimit = false
  return state
}

const thrown = ({ x, y, z }: Point, more: Partial<Airborne> = {}): Airborne => ({
  vx: fromExeSpeed(x),
  vy: fromExeSpeed(-y),
  vz: fromExeSpeed(z),
  bouncing: true,
  pushIn: null,
  hurled: true,
  ...more
})

const step = (state: LocomotionState, query = FLAT, obstruction: Obstruction = NO_OBSTACLES): void =>
  updateLocomotion(state, query, STILL, STEP_SECONDS, obstruction)

/** Jump, and the most its feet rise over the ground it left. */
const riseOf = (walk: number): number => {
  const pig = createLocomotion(FLAT, 0, 0, 0)
  updateLocomotion(pig, FLAT, { walk, turn: 0, jump: true }, STEP_SECONDS)
  let steps = 0
  while (pig.airborne === null && steps++ < 120) step(pig)
  let rise = 0
  while (pig.airborne !== null && steps++ < 240) {
    step(pig)
    rise = Math.max(rise, -pig.y)
  }
  expect(pig.airborne, 'it comes down').toBeNull()
  return rise
}

test('R1 #1701: a running jump rises 262', { tag: '@nodata' }, () => {
  // exe: movement/jump.md, 0x46C1E7..0x46C1F8 — 48 and half the run's 52, 74 up;
  // movement/physics.md, 0x410DE0, 0x40A950 — 262.2 by the seventh frame.
  expect(Math.abs(riseOf(1) - 262)).toBeLessThan(1)
})

test('R2 #1701: a standing jump rises 125', { tag: '@nodata' }, () => {
  // exe: the same, from 48: 124.8 by the fifth frame.
  expect(Math.abs(riseOf(0) - 125)).toBeLessThan(1)
})

test('R3 #1701: a thrown pig is where the exe’s is, at every fifth frame of a long flight', { tag: '@nodata' }, () => {
  const start = { x: 100, y: 6000, z: -40 }
  const push = { x: 90, y: 90, z: -30 }
  const pig = pigAt(FLAT, start)
  pig.airborne = thrown(push)
  let exe: Flight = { at: start, v: push }
  for (let five = 0; five < 8; five++) {
    for (let i = 0; i < STEPS_IN_FIVE; i++) step(pig)
    for (let i = 0; i < 5; i++) exe = exeFrame(exe)
    expect(pig.x).toBeCloseTo(exe.at.x, 6)
    expect(-pig.y).toBeCloseTo(exe.at.y, 6)
    expect(pig.z).toBeCloseTo(exe.at.z, 6)
  }
})

test('R3 #1701: a throw comes down as far off and as late as the exe’s, at the exe’s speed', { tag: '@nodata' }, () => {
  // A blade's knock: 45° up (0x4786C1).
  const push = { x: 0, y: 110, z: 110 }
  const pig = pigAt(FLAT, { x: 0, y: 0, z: 0 })
  pig.airborne = thrown(push)
  let exe: Flight = { at: { x: 0, y: 0, z: 0 }, v: push }
  let frames = 0
  do {
    exe = exeFrame(exe)
    frames++
  } while (exe.at.y > 0)
  let steps = 0
  while (pig.impact === null && steps < 600) {
    step(pig)
    steps++
  }
  // In the frame the exe's touches in, its ground being asked at the frame's end.
  expect(Math.ceil((steps * STEP_SECONDS) / FRAME_SECONDS - 1e-6)).toBe(frames)
  expect(pig.z).toBeLessThanOrEqual(exe.at.z + 1e-6)
  expect(pig.z).toBeGreaterThan(exe.at.z - exe.v.z * 1.1)
  // exe: 0x4166A0 — the contact is answered after the integration, so it reads the
  // speed the frame ends on.
  const impact = pig.impact
  expect(impact === null ? NaN : impact.speed * FRAME_SECONDS).toBeCloseTo(Math.hypot(exe.v.x, exe.v.y, exe.v.z), 4)
})

test('R3 #1701: a bounce rises off the ground as high as its own speed takes it', { tag: '@nodata' }, () => {
  const pig = pigAt(FLAT, { x: 0, y: 0, z: 0 })
  pig.airborne = thrown({ x: 0, y: 150, z: 0 })
  let steps = 0
  while (pig.impact === null && steps++ < 600) step(pig)
  const { airborne } = pig
  expect(airborne).not.toBeNull()
  if (airborne === null) return
  let exe: Flight = { at: { x: 0, y: 0, z: 0 }, v: { x: 0, y: -airborne.vy * FRAME_SECONDS, z: 0 } }
  let most = 0
  while (exe.v.y > 0) {
    exe = exeFrame(exe)
    most = Math.max(most, exe.at.y)
  }
  expect(most).toBeGreaterThan(20)
  let rise = 0
  for (let i = 0; i < 40 && pig.impact === null || i === 0; i++) {
    step(pig)
    rise = Math.max(rise, -pig.y)
  }
  expect(Math.abs(rise - most)).toBeLessThan(1)
})

for (const [name, walk, launch, flown] of [
  // exe: 0x46C22F, inside `UpdateMovement` (0x46D55C, 0x46D734): the state switch after
  // it in the same update (0x46DCD5..0x46DCE4) finds the pig falling and counts one
  // before it has flown, so the count of 3 comes after two frames.
  ['running', 1, 74, 2],
  // exe: 0x46E8FA..0x46E8FF — launched in the switch itself, and the update left at
  // once: nothing is counted, and it is three.
  ['standing', 0, 48, 3]
] as const) {
  test(`R3 #1701: the push of a ${name} jump goes on after ${flown} frames flown, and moves the pig in the next`, { tag: '@nodata' }, () => {
    // exe: movement/jump.md, 0x46E92F..0x46E958 — counted by the pig's update, which
    // follows the world's step (0x4A8945).
    const pig = createLocomotion(FLAT, 0, 0, 0)
    updateLocomotion(pig, FLAT, { walk, turn: 0, jump: true }, STEP_SECONDS)
    for (let i = 0; pig.airborne === null && i < 120; i++) step(pig)
    expect(pig.airborne, 'it is off the ground').not.toBeNull()
    let exe: Flight = { at: { x: 0, y: 0, z: 0 }, v: { x: 0, y: launch, z: 0 } }
    for (let i = 1; i <= STEPS_IN_FIVE; i++) {
      step(pig)
      if (i * STEP_SECONDS <= flown * FRAME_SECONDS) expect(pig.z, `step ${i}`).toBe(0)
    }
    for (let frame = 1; frame <= 5; frame++) {
      exe = exeFrame(exe)
      if (frame === flown) exe.v.z += 48
    }
    expect(pig.z).toBeCloseTo(exe.at.z, 6)
    expect(-pig.y).toBeCloseTo(exe.at.y, 6)
  })
}

test('R3 #1701: under a canopy, and once it is cut, a pig sinks by the same step', { tag: '@nodata' }, () => {
  // exe: movement/physics.md § The forces — the parachute draws to 50 over 51 frames
  // (0x414F50), and a cut one is the falling force again (0x4678F0).
  const drop: DropState = createDrop(0, 0, DropLift.Pass)
  let exe: Flight = { at: { x: 0, y: -drop.y, z: 0 }, v: { x: 0, y: 0, z: 0 } }
  const five = (terminal: number, over: number): void => {
    for (let i = 0; i < STEPS_IN_FIVE; i++) fallDrop(drop, STEP_SECONDS)
    for (let i = 0; i < 5; i++) exe = exeFrame(exe, terminal, over)
    expect(-drop.y).toBeCloseTo(exe.at.y, 6)
    expect(-drop.vy * FRAME_SECONDS).toBeCloseTo(exe.v.y, 6)
  }
  for (let i = 0; i < 4; i++) five(50, 51)
  cutChute(drop)
  for (let i = 0; i < 3; i++) five(320, 32)
})

test('the picture never waits for a frame: every step of the engine moves a pig in the air', { tag: '@nodata' }, () => {
  const pig = pigAt(FLAT, { x: 0, y: 4000, z: 0 })
  pig.airborne = thrown({ x: 60, y: 0, z: 0 })
  let last = { x: pig.x, y: pig.y }
  // The share of a frame a step is, times the frame's own move: 60 across, fading by
  // 5/128 a frame.
  for (let i = 0; i < 48; i++) {
    step(pig)
    const moved = pig.x - last.x
    const frame = Math.floor(i / 2.4)
    expect(moved).toBeLessThanOrEqual((60 / 2.4) * (123 / 128) ** frame)
    expect(moved).toBeGreaterThanOrEqual(((60 * 127) / 128 / 2.4) * (123 / 128) ** (frame + 1) - 1e-9)
    if (i > 2) expect(pig.y).toBeGreaterThan(last.y)
    last = { x: pig.x, y: pig.y }
  }
})

/** A standing block, `size` across, tall and deep; only the fields collision reads. */
const block = (x: number, size: [number, number, number]): MapObject => ({
  name: 'CRATE1',
  id: 1,
  type: 0,
  x,
  y: size[1] / 2,
  z: 0,
  yaw: -Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: size[0], y: size[1], z: size[2] },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31)
})

test('the frame is not a way through a thin wall: met at any point of it, once, at the face', { tag: '@nodata' }, () => {
  // 240 a frame at a wall 32 thick, from 48 starts over the length of a frame's move.
  const field = new ObstacleField([block(0, [32, 2000, 4000])])
  const face = -16 - PIG_HALF[0]
  for (let back = 1; back <= 480; back += 10) {
    const pig = pigAt(FLAT, { x: face - back, y: 900, z: 0 })
    pig.airborne = thrown({ x: 240, y: 0, z: 60 })
    let contacts = 0
    let last = pig.airborne.vx
    for (let i = 0; i < STEPS_IN_FIVE; i++) {
      const z = pig.z
      step(pig, FLAT, field)
      const { airborne } = pig
      if (airborne === null) break
      if (last > 0 && airborne.vx < 0) contacts++
      last = airborne.vx
      expect(pig.x, `from ${back} back`).toBeLessThanOrEqual(face + 1e-6)
      // The way along the face is not the wall's to stop.
      expect(pig.z, `from ${back} back`).toBeGreaterThan(z)
    }
    expect(contacts, `from ${back} back`).toBe(1)
    // exe: movement/pig-contact.md, 0x411652..0x4116AF — once, so 0.42 of it back.
    expect(-last * FRAME_SECONDS).toBeGreaterThan(240 * 0.42 * (123 / 128) ** 6)
  }
})

test('a flight kept aside goes on as the one it was copied from', { tag: '@nodata' }, () => {
  const pig = pigAt(FLAT, { x: 0, y: 3000, z: 0 })
  pig.airborne = thrown({ x: 50, y: 60, z: 10 })
  step(pig)
  const kept = copyLocomotion(pig)
  for (let i = 0; i < 9; i++) step(pig)
  for (let i = 0; i < 9; i++) step(kept)
  expect({ x: kept.x, y: kept.y, z: kept.z }).toEqual({ x: pig.x, y: pig.y, z: pig.z })
})

test('a pig sent another way in the middle of a frame goes that way from there', { tag: '@nodata' }, () => {
  // exe: movement/physics.md, 0x4A9100 — the speed set is the next frame's own.
  const start = { x: 0, y: 3000, z: 0 }
  const pig = pigAt(FLAT, start)
  pig.airborne = thrown({ x: 50, y: 60, z: 10 })
  step(pig)
  const from = { x: pig.x, y: -pig.y, z: pig.z }
  const v = { x: -40, y: -20, z: 30 }
  redirect(pig.airborne, thrown(v))
  let exe: Flight = { at: from, v }
  for (let i = 0; i < STEPS_IN_FIVE; i++) step(pig)
  for (let i = 0; i < 5; i++) exe = exeFrame(exe)
  expect(pig.x).toBeCloseTo(exe.at.x, 6)
  expect(-pig.y).toBeCloseTo(exe.at.y, 6)
  expect(pig.z).toBeCloseTo(exe.at.z, 6)
})
