// PHASE 002 (domain) — a walking pig looks a whole request ahead, 64, and settles its
// step once a frame of the exe (lib/game/stride.ts; `movement/pig-ground-step.md` § In the
// walk and `movement/step.md` in the disasm repo): with that spot clear the step is taken
// whatever stands where it ends, else it is `TryMove`'s.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { TRIED_EARLY, touchDue } from '../src/lib/game/battle/homeThrow'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField, bodiesOverlap } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { Side } from '../src/lib/game/sidestep'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import { bridgeRamp } from './bridgeRamp'
import { terrain, terrainBlocks } from './fixture'

/** Heading 0 faces +z. */
const NORTH = 0
const flat = terrain(() => 0)
const WALK = { walk: 1, turn: 0, jump: false }

/** Something across the way from `near` to `far`, both sides shut beside it. */
const across = (near: number, far = Infinity): Obstruction => ({
  ...NO_OBSTACLES,
  blocks: (x, z) => (z > near && z < far) || Math.abs(x) > 50
})

/** Twelve of the engine's steps are five frames of the exe (docs/facts/time.md). */
const steps = (state: LocomotionState, count: number, field: Obstruction): void => {
  for (let k = 0; k < count; k++) updateLocomotion(state, flat, WALK, STEP_SECONDS, field)
}

test('R1 WHEN the spot 64 ahead is clear THEN the step is taken, whatever stands where it ends', { tag: '@nodata' }, () => {
  // The step from 90 ends at 142, in it, and 64 on is 154, past it.
  const past = createLocomotion(flat, 0, 90, NORTH)
  steps(past, 12, across(100, 150))
  // exe: 0x46AB36..0x46AC1B, 0x46B3E3..0x46B52C.
  expect([past.x, past.steps.side]).toEqual([0, Side.None])
  expect(past.z).toBeCloseTo(90 + 5 * 52, 6)
  // …and with that spot in it too the step is `TryMove`'s, which both sides shut refuse.
  const held = createLocomotion(flat, 0, 90, NORTH)
  steps(held, 12, across(100, 160))
  expect([held.x, held.z]).toEqual([0, 90])
  // …a refused pig running on the spot all the same (0x46B8B9..0x46B8CF).
  expect(held.clip).toBe(ANIM.RUN)
})

test('R1: such a step leaves the pig on the ground inside something low, moving and standing', { tag: '@nodata' }, () => {
  const inIt = (z: number): boolean => z > 100 && z < 150
  const low: Obstruction = {
    ...NO_OBSTACLES,
    blocks: (_x, z, footY, reach) => inIt(z) && footY - reach > -64,
    standOn: (_x, z, footY, reach) => (inIt(z) && footY - reach <= -64 ? -64 : null)
  }
  const s = createLocomotion(flat, 0, 90, NORTH)
  steps(s, 1, low)
  // exe: 0x46B499..0x46B52C puts it at `GetGroundY`, and a stand moves nothing.
  expect(s.z).toBeGreaterThan(100)
  expect(s.y).toBeCloseTo(0, 9)
  updateLocomotion(s, flat, { walk: 0, turn: 0, jump: false }, STEP_SECONDS, low)
  expect(s.y).toBeCloseTo(0, 9)
})

test('R2 WHEN the spot 64 ahead is not clear THEN the whole step is asked, not the engine’s part of it', { tag: '@nodata' }, () => {
  // From 0 the first step ends at 52. From there 64 on is 116, in it, and so is the
  // step's end at 104: refused, 48 short, where a sixtieth's 22 would still go.
  const short = createLocomotion(flat, 0, 0, NORTH)
  steps(short, 24, across(100))
  // exe: 0x478E12..0x478E73, 0x479513.
  expect(short.z).toBeCloseTo(52, 6)
  // …but from 40 that end is 92, clear of it: the step is taken, and the next refused.
  const near = createLocomotion(flat, 0, 40, NORTH)
  steps(near, 24, across(100))
  // exe: 0x478E7C.
  expect(near.z).toBeCloseTo(92, 6)
})

test('R1 R2: in the engine’s steps a pig goes the very way it goes in the exe’s frames', { tag: '@nodata' }, () => {
  /** A post turned by `turn` in a pig's way north. */
  const post = (turn: number): MapObject => ({
    name: 'M1S_SU03',
    id: 1,
    type: 0,
    x: 0,
    y: 500,
    z: 1000,
    yaw: turn,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 192, y: 1000, z: 320 },
    flags: 0x13f,
    contents: null,
    fields: new Int16Array(31)
  })
  let round = 0
  for (let k = 0; k < 60; k++) {
    const field = new ObstacleField([post(k * 0.1)])
    const [x, z] = [(k * 37) % 300 - 150, k % 52]
    const [fine, whole] = [createLocomotion(flat, x, z, NORTH), createLocomotion(flat, x, z, NORTH)]
    for (let five = 0; five < 14; five++) {
      steps(fine, 12, field)
      for (let one = 0; one < 5; one++) updateLocomotion(whole, flat, WALK, FRAME_SECONDS, field)
      expect(fine.x, `walk ${k}, frame ${five * 5}`).toBeCloseTo(whole.x, 6)
      expect(fine.z, `walk ${k}, frame ${five * 5}`).toBeCloseTo(whole.z, 6)
    }
    if (Math.abs(whole.x - x) > 1) round++
  }
  // …and there was something in the way to go round.
  expect(round).toBeGreaterThan(20)
})

test('R2: a pig walks up a ramp, or aside of it when its step would end too far up the slope', { tag: '@nodata' }, () => {
  const field = new ObstacleField([bridgeRamp()])
  /** From where its first step leaves its front `short` of the plank's lower edge. */
  const up = (short: number): LocomotionState => {
    const s = createLocomotion(flat, -(256 + 8) * Math.SQRT1_2 - 80 - short - 52, 0, Math.PI / 2)
    steps(s, 24, field)
    return s
  }
  // exe: 0x478EF9..0x4790D9, 0x4AAED8..0x4AAF3E (objects/ramps.md § A pig's step at
  // the foot and the head, its script) — the edge is 80.6 up and the step
  // up reaches 128, so a step of 52 may end 47.4 past the edge and no more.
  const climbed = up(8)
  expect(climbed.z).toBeCloseTo(0, 6)
  expect(climbed.y).toBeLessThan(-200)
  const aside = up(2)
  expect(aside.steps.side).toBe(Side.Left)
  expect(aside.y).toBeCloseTo(0, 6)
})

test('R2: what a step meets is told once a frame, where the whole step ends', { tag: '@nodata' }, () => {
  const s = createLocomotion(flat, 0, 90, NORTH)
  const told: NonNullable<LocomotionState['tried']>[] = []
  for (let k = 0; k < 12; k++) {
    steps(s, 1, across(100))
    if (s.tried !== null) told.push(s.tried)
  }
  // exe: one queueing sweep a frame, at the step's end (0x478DEE, 0x478E73;
  // movement/walk-contacts.md), and five frames in twelve steps.
  expect(told).toHaveLength(5)
  for (const one of told) {
    expect(one.z).toBeCloseTo(90 + 52, 6)
    expect(one.refused).toBe(true)
  }
  // …and every one of them is a touch due, though the engine's steps come to some a
  // part of a step before a whole frame is up on the battle's clock.
  const pair = { clock: 0, homeTouches: new Map() }
  const pushing = createLocomotion(flat, 0, 90, NORTH)
  let touches = 0
  for (let k = 0; k < 120; k++) {
    pair.clock = k * STEP_SECONDS * 100
    steps(pushing, 1, across(100))
    if (pushing.tried !== null && touchDue(pair, '1:2', TRIED_EARLY)) touches++
  }
  expect(touches).toBe(50)
  // exe: 0x46B3E3..0x46B52C — a step with the way free asks and queues nothing.
  const open = createLocomotion(flat, 0, 0, NORTH)
  updateLocomotion(open, flat, WALK, STEP_SECONDS)
  expect(open.tried).toBeNull()
})

test('a key let go, or the other way pressed, ends the step where it is', { tag: '@nodata' }, () => {
  const s = createLocomotion(flat, 0, 0, NORTH)
  steps(s, 1, NO_OBSTACLES)
  const { z } = s
  updateLocomotion(s, flat, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
  expect(s.z).toBe(z)
  updateLocomotion(s, flat, { walk: -1, turn: 0, jump: false }, STEP_SECONDS)
  expect(s.z).toBeLessThan(z)
})

// ------------------------------------------------- R3, the bodies no sweep finds

interface Scene {
  engine: Engine
  acting: Pig
  mover: Pig
  hidden: Pig
  step: () => void
}

/** The acting pig, one more of the other side's that is to walk, and a third, hidden
 * under a disguise. */
const scene = (): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['mover', 'hidden'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: NORTH, body: NO_BODY },
      { x: 4000, z: 0, heading: NORTH, body: NO_BODY },
      { x: -4000, z: 0, heading: NORTH, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(() => 0), terrainArt: [], objects: [], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: flat,
    computer: () => false
  })
  const [mover, hidden] = game.players[1].pigs
  hidden.hidden = true
  return { engine, acting: game.players[0].pigs[0], mover, hidden, step: () => engine.update(STEP_SECONDS) }
}

test('R3 WHEN a driven pig walks at a hidden one THEN it goes straight through', { tag: '@nodata' }, () => {
  const { engine, acting, hidden, step } = scene()
  hidden.position = { x: 0, y: 0, z: 600 }
  engine.battle.setIntent(1, 0, true)
  for (let k = 0; k < 60; k++) step()
  // exe: 0x406A3F, 0x47D3B0 (movement/sweep.md § The candidates).
  expect(acting.position.x).toBeCloseTo(0, 6)
  expect(acting.position.z).toBeGreaterThan(1000)
})

test('R3 WHEN a pig walking home meets a hidden one THEN it walks on through, and throws it not', { tag: '@nodata' }, () => {
  const { engine, mover, hidden, step } = scene()
  mover.position = { x: WORLD_LIMIT + 700, y: 0, z: 256 }
  mover.heading = -Math.PI / 2
  for (let k = 0; !engine.walkHome.walking(mover); k++) {
    if (k > 600) throw new Error('it never set off home')
    step()
  }
  hidden.position = { x: mover.position.x - 300, y: 0, z: mover.position.z }
  const { health } = hidden
  const along = mover.position.z
  for (let k = 0; engine.walkHome.walking(mover); k++) {
    if (k > 600) throw new Error('it never got home')
    step()
    // exe: 0x406A3F: neither the look ahead nor the step's sweep finds it.
    expect(mover.position.z).toBeCloseTo(along, 6)
  }
  expect(mover.position.x).toBeLessThan(WORLD_LIMIT)
  expect(hidden.health).toBe(health)
})

test('R3 WHEN a mad pig runs at a hidden one THEN it runs through it', { tag: '@nodata' }, () => {
  const { engine, mover, hidden, step } = scene()
  engine.madness.afflict(mover)
  engine.madness.release([mover])
  hidden.position = { x: mover.position.x, y: 0, z: mover.position.z + 250 }
  for (let k = 0; !bodiesOverlap(mover.position, hidden.position); k++) {
    if (k > 60) throw new Error('it never ran into it')
    step()
    // exe: 0x406A3F: nothing to go round.
    expect(mover.steps.side).toBe(Side.None)
  }
})
