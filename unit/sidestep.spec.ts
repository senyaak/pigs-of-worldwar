// PHASE 002 (domain) — the sidestep: a pig in front of an object it cannot step up
// onto slides to one side of it (lib/game/sidestep.ts; `movement/sidestep.md` in the
// disasm repo, `Pig::TryMove` 0x478CA0..0x47968C).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { ANIM, SWIM_SINK, WALL_CLIMB, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { Side, createStepMemory, raiseStepCount } from '../src/lib/game/sidestep'
import type { StepMemory } from '../src/lib/game/sidestep'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { TILE_MINE, TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

/** Heading 0 faces +z; forward is (sin h, cos h). The pig's left is then −x: its left
 * key lowers the heading here and raises the exe's angle (0x492C46, 0x46AFA8). */
const NORTH = 0
const EAST = Math.PI / 2
const flat = terrain(() => 0)

/** An object, blocking wherever `at` says, at any height. */
const thing = (at: (x: number, z: number) => boolean): Obstruction => ({ ...NO_OBSTACLES, blocks: at })

/** One exe frame with the walk held. */
const walk = (state: LocomotionState, query: TerrainQuery, field: Obstruction, frames = 1): void => {
  for (let k = 0; k < frames; k++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, field)
  }
}

/** A side already taken, whatever took it. */
const keeping = (state: LocomotionState, side: Side): LocomotionState => {
  state.steps.side = side
  return state
}

// ---------------------------------------------------------- R2, the left first

test('R2: with nothing remembered and both sides clear the pig goes to its own left', { tag: '@nodata' }, () => {
  const wall = thing((_x, z) => z >= 100)
  const north = createLocomotion(flat, 0, 90, NORTH)
  walk(north, flat, wall)
  // exe: 0x47913A, 0x479383..0x4793A8 — left is facing + 0x400 and is tried first.
  expect(north.x).toBeLessThan(0)
  expect(north.z, 'nothing forward (0x4794C4, 0x4794D1)').toBe(90)
  expect(north.heading, 'still facing ahead').toBe(NORTH)
  expect(north.steps.side).toBe(Side.Left)
  // …and the left is the PIG's: facing +x it is +z.
  const east = createLocomotion(flat, 90, 0, EAST)
  walk(east, flat, thing((x) => x >= 100))
  expect(east.z).toBeGreaterThan(0)
  expect(east.x).toBe(90)
})

test('R2: walking backwards the left is still the left of the way it faces', { tag: '@nodata' }, () => {
  const s = createLocomotion(flat, 0, -90, NORTH)
  updateLocomotion(s, flat, { walk: -1, turn: 0, jump: false }, FRAME_SECONDS, thing((_x, z) => z <= -100))
  // exe: 0x47911F, 0x47925E — the facing is read, never the way of travel.
  expect(s.x).toBeLessThan(0)
  expect(s.z).toBe(-90)
})

test('R2: the right is taken only with the left blocked, and both blocked it stands', { tag: '@nodata' }, () => {
  const leftShut = createLocomotion(flat, 0, 90, NORTH)
  walk(leftShut, flat, thing((x, z) => z >= 100 || x < -50))
  // exe: 0x479383..0x4793A8.
  expect(leftShut.x).toBe(8)
  expect(leftShut.steps.side).toBe(Side.Right)
  const shut = createLocomotion(flat, 0, 90, NORTH)
  walk(shut, flat, thing((x, z) => z >= 100 || Math.abs(x) > 50), 60)
  // exe: 0x4794F0 — both blocked: it stands for as long as it pushes, nothing counted.
  expect([shut.x, shut.z, shut.steps.refusals]).toEqual([0, 90, 0])
})

test('UNCHANGED: the slide is 8 along every axis, and 5 and 5 on a diagonal', { tag: '@nodata' }, () => {
  // exe: 0x4793F4, 0x44E634, 0x44E642 — whole(8 cos), whole(8 sin), the product rounded
  // to the x87's 24 bits before the cut (0x4820A0), so 8 is 8 on all four axes.
  for (const [heading, x, z] of [
    [NORTH, -8, 0],
    [EAST, 0, 8],
    [Math.PI, 8, 0],
    [-EAST, 0, -8]
  ] as const) {
    const s = createLocomotion(flat, 0, 0, heading)
    // The first probe, ahead, meets it; the sides' do not.
    const ahead = { x: Math.sin(heading), z: Math.cos(heading) }
    walk(s, flat, thing((px, pz) => px * ahead.x + pz * ahead.z > 40))
    expect(s.x, `facing ${heading}, x`).toBeCloseTo(x, 9)
    expect(s.z, `facing ${heading}, z`).toBeCloseTo(z, 9)
  }
  const s = createLocomotion(flat, 0, 0, Math.PI / 4)
  walk(s, flat, thing((x, z) => x + z > 40))
  // The left of north-east is north-west.
  expect(s.x).toBeCloseTo(-5, 9)
  expect(s.z).toBeCloseTo(5, 9)
  // …and no faster at the engine's own step: 12 steps are 5 frames.
  const fine = createLocomotion(flat, 0, 0, Math.PI / 4)
  for (let k = 0; k < 12; k++) {
    updateLocomotion(fine, flat, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, thing((x, z) => x + z > 5))
  }
  expect(fine.x).toBeCloseTo(-25, 6)
})

test('R2: a side is probed at twice the step from where the pig stands', { tag: '@nodata' }, () => {
  // exe: 0x47911A..0x47912C — 104 for a grunt's step of 52 (movement/walk-speed.md),
  // whole on an axis in the x87's 24 bits (0x4820A0).
  for (const [shutFrom, side] of [
    [-105, Side.Left],
    [-104, Side.Right]
  ] as const) {
    const s = createLocomotion(flat, 0, 90, NORTH)
    walk(s, flat, thing((x, z) => z >= 100 || x <= shutFrom))
    expect(s.steps.side, `shut from ${shutFrom}`).toBe(side)
  }
})

test('R2: the slide is not probed where it ends, and goes into a corner the probe is past', { tag: '@nodata' }, () => {
  // A corner from 4 to 40 on its left: the probe 104 out is clear of it.
  const s = createLocomotion(flat, 0, 90, NORTH)
  const corner = thing((x, z) => z >= 100 || (x < -4 && x > -40))
  walk(s, flat, corner)
  // exe: 0x4794C4, 0x4794D1 (movement/sidestep.md, How far): the spot 8 aside is written
  // with no sweep.
  expect([s.x, s.z]).toEqual([-8, 90])
  expect(corner.blocks(s.x, s.z, 0, 0)).toBe(true)
  walk(s, flat, corner, 5)
  expect(s.x, 'through it and out').toBe(-48)
})

test('R2: a side past the edge of the world is blocked for the pig the line holds, and for no other', { tag: '@nodata' }, () => {
  const wall = thing((_x, z) => z >= 100)
  const x = -WORLD_LIMIT + 50
  const held = createLocomotion(flat, x, 90, NORTH)
  walk(held, flat, wall)
  // exe: 0x4791A9..0x4791C5 under the gate 0x479188..0x4791A7.
  expect(held.steps.side).toBe(Side.Right)
  const free = createLocomotion(flat, x, 90, NORTH)
  free.heldAtLimit = false
  walk(free, flat, wall)
  expect(free.steps.side).toBe(Side.Left)
})

// ------------------------------------------------------ R3, the side it keeps to

test('R3: a pig keeps to its side though the other is clear, and turns back on the 27th try', { tag: '@nodata' }, () => {
  // An inner corner on the left, the way right open.
  const corner = thing((x, z) => z >= 100 || x < -50)
  const s = keeping(createLocomotion(flat, 0, 90, NORTH), Side.Left)
  walk(s, flat, corner, 26)
  // exe: 0x4794F8..0x47950C — the count is over 0x19 at the 26th refusal, which
  // forgets the side and still answers 1.
  expect(s.x, 'moved within its 26 tries').toBe(0)
  expect(s.steps.side).toBe(Side.None)
  // exe: 0x4794F8 — the count itself is not cleared there.
  expect(s.steps.refusals).toBe(26)
  walk(s, flat, corner)
  expect(s.x, 'the 27th goes the other way').toBe(8)
  // exe: 0x479452 — a slide clears it.
  expect(s.steps.refusals).toBe(0)
})

test('R3: the 26 tries are frames of the exe, at the engine’s own step too', { tag: '@nodata' }, () => {
  const corner = thing((x, z) => z >= 100 || x < -50)
  const s = keeping(createLocomotion(flat, 0, 95, NORTH), Side.Left)
  // The 26th frame begins as 25 of 2.4 steps are over, 60 (docs/facts/time.md): the side
  // goes on the 61st.
  const step = (): void =>
    updateLocomotion(s, flat, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, corner)
  for (let k = 0; k < 60; k++) step()
  expect(s.steps.side).toBe(Side.Left)
  step()
  expect(s.x).toBe(0)
  expect(s.steps.side).toBe(Side.None)
})

test('R3: a try with both sides blocked is none of the 26', { tag: '@nodata' }, () => {
  const s = keeping(createLocomotion(flat, 0, 90, NORTH), Side.Left)
  walk(s, flat, thing((x, z) => z >= 100 || Math.abs(x) > 50), 40)
  // exe: 0x4794F0 → 0x479513 — past the count.
  expect(s.steps.refusals).toBe(0)
  expect(s.steps.side).toBe(Side.Left)
})

// ------------------------------------------------------------- R4, the height

/** Ground falling away to the west (−x), a pig's left facing +z. */
const slope = terrain((x) => x / 2)

test('R4: a sliding pig keeps its height, standing and turning too, until its next plain step', { tag: '@nodata' }, () => {
  const s = createLocomotion(slope, 0, 90, NORTH)
  const y = s.y
  walk(s, slope, thing((_x, z) => z >= 100), 6)
  expect(s.x).toBeLessThan(-40)
  // exe: 0x4793BC..0x4794E1 — y is the old one: it hovers over the falling ground.
  expect(s.y).toBe(y)
  expect(slope.height(s.x, s.z) - s.y, 'off the ground').toBeGreaterThan(20)
  // exe: a pig that takes no step is not in `TryMove` at all.
  updateLocomotion(s, slope, { walk: 0, turn: 1, jump: false }, FRAME_SECONDS)
  updateLocomotion(s, slope, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.y).toBe(y)
  s.heading = NORTH
  walk(s, slope, NO_OBSTACLES)
  // exe: 0x46B52C, 0x478EF1 — the plain step puts it on the ground.
  expect(s.y).toBe(slope.height(s.x, s.z))
})

test('R4: the other way it sinks into the rising ground', { tag: '@nodata' }, () => {
  const rising = terrain((x) => -x / 2)
  const s = createLocomotion(rising, 0, 90, NORTH)
  walk(s, rising, thing((_x, z) => z >= 100), 6)
  expect(s.y).toBeCloseTo(0, 9)
  expect(s.y - rising.height(s.x, s.z), 'in the ground').toBeGreaterThan(20)
})

test('R4: left 32 and more over the ground, its next clear step is a fall', { tag: '@nodata' }, () => {
  const s = createLocomotion(slope, 0, 90, NORTH)
  walk(s, slope, thing((_x, z) => z >= 100), 30)
  expect(slope.height(s.x, s.z) - s.y).toBeGreaterThan(64)
  walk(s, slope, NO_OBSTACLES)
  // exe: 0x479B30 raises the feet, so the step is `TryMove`'s: nothing under the box 32
  // lower is the answer 2 (0x47956F).
  expect(s.airborne).not.toBeNull()
  // exe: 0x47967A.
  expect(s.steps.side).toBe(Side.None)
})

test('R4: whatever else moves the pig ends the height it kept', { tag: '@nodata' }, () => {
  const s = createLocomotion(slope, 0, 90, NORTH)
  walk(s, slope, thing((_x, z) => z >= 100), 6)
  s.x += 100
  updateLocomotion(s, slope, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
  expect(s.y).toBe(slope.height(s.x, s.z))
})

// ------------------------------------------------------------------ R4, at the water

const WATER = { type: TILE_WATER | 4 }
const wetWest = (x: number): Partial<TerrainTile> => (x < -512 ? WATER : {})
const wetEast = (x: number): Partial<TerrainTile> => (x < -512 ? {} : WATER)
const aheadShut = thing((_x, z) => z >= 100)

test('R4: a pig a slide left 32 and more over the water does not swim', { tag: '@nodata' }, () => {
  const shore = terrain((x) => x / 2, wetWest)
  const s = createLocomotion(shore, -480, 90, NORTH)
  walk(s, shore, aheadShut, 30)
  expect(shore.isWater(s.x, s.z)).toBe(true)
  expect(shore.height(s.x, s.z) - s.y).toBeGreaterThan(64)
  // exe: 0x46AD7A, 0x46C39B — the swim asks for the feet down first.
  expect(s.swimming).toBe(false)
  expect(s.clip).toBe(ANIM.RUN)
  // …so the step it asks for is the whole one, 0x46AE14, and not the water's 16.
  const from = s.z
  walk(s, shore, aheadShut)
  expect(s.tried?.z).toBeCloseTo(from + 52, 6)
  // …and a state made anew where it hangs has it there, no more in the water
  // than before (0x479B9F..0x479BBB).
  const again = createLocomotion(shore, s.x, s.z, NORTH, { y: s.y, obstruction: NO_OBSTACLES, steps: s.steps })
  expect([again.y, again.swimming]).toEqual([s.y, false])
  // exe: 0x46ABFD: nor does the walk look ahead for a free way with its feet up.
  const [open, over] = [createLocomotion(shore, s.x, s.z, NORTH), again]
  for (const one of [open, over]) walk(one, shore, NO_OBSTACLES)
  expect([open, over].map((one) => one.tried === null)).toEqual([true, false])
})

test('R4: a slide into the water ends in it, as deep as any swimmer', { tag: '@nodata' }, () => {
  // Level, and falling so little that the feet stay down on the height it keeps.
  for (const grade of [Infinity, 64]) {
    const shore = terrain((x) => x / grade, wetWest)
    const s = createLocomotion(shore, -480, 90, NORTH)
    const foot = s.y
    walk(s, shore, aheadShut, 10)
    expect(s.x).toBeLessThan(-512)
    // exe: 0x46B511, 0x479860 — it stands on the bed; the sink is the picture's
    // own (`SWIM_SINK`), and goes with being in the water.
    expect(s.swimming).toBe(true)
    expect(s.y).toBe(shore.surface(s.x, s.z) + SWIM_SINK)
    const again = createLocomotion(shore, s.x, s.z, NORTH, { y: s.y, obstruction: NO_OBSTACLES, steps: s.steps })
    expect([again.y, again.swimming]).toEqual([s.y, true])
    // …and the height kept is still the one it slid with (0x4793BC): back on the dry
    // side it has it.
    s.steps.side = Side.Right
    walk(s, shore, aheadShut, 10)
    expect(s.x).toBeGreaterThan(-512)
    expect(s.y).toBe(foot)
  }
})

test('R4: a slide out of the water leaves the sink in it', { tag: '@nodata' }, () => {
  for (const grade of [Infinity, 64]) {
    const shore = terrain((x) => x / grade, wetEast)
    const s = createLocomotion(shore, -480, 90, NORTH)
    const bed = shore.height(s.x, s.z)
    walk(s, shore, aheadShut, 10)
    expect(s.x).toBeLessThan(-512)
    // exe: 0x4793BC, 0x479860 — the old height is the bed's.
    expect(s.y).toBe(bed)
    expect(s.swimming).toBe(false)
  }
})

test('R4: in the water both probes are made from the bed: a low top is stepped onto', { tag: '@nodata' }, () => {
  const sea = terrain(() => 0, () => WATER)
  for (const [height, steps] of [
    [32, true],
    [64, true],
    [100, true],
    [WALL_CLIMB - 1, true],
    [WALL_CLIMB, false],
    [200, false]
  ] as const) {
    const s = createLocomotion(sea, 0, 940, NORTH)
    walk(s, sea, new ObstacleField([slab(height)]))
    // exe: 0x478F6C, 0x479053 — 128 over the height it has, the bed's.
    expect(s.z > 940, `${height}: forward`).toBe(steps)
    expect(s.x < 0, `${height}: round it`).toBe(!steps)
    expect(s.y, `${height}`).toBeCloseTo(steps ? -height : SWIM_SINK, 9)
    updateLocomotion(s, sea, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS, new ObstacleField([slab(height)]))
    expect(s.swimming, `${height}`).toBe(!steps)
  }
  // exe: 0x47913A, 0x47927E — a side is probed at the height it has: what is all
  // under the bed is in nobody's way.
  const s = createLocomotion(sea, 0, 90, NORTH)
  const buried: Obstruction = { ...NO_OBSTACLES, blocks: (x, z, footY) => z >= 100 || (x < -10 && footY > 0) }
  walk(s, sea, buried)
  expect(s.steps.side).toBe(Side.Left)
  // exe: 0x478B80 — …and so is the step's own spot: a beam that a pig sunk 140 would
  // pass under stops one on the bed.
  const under = createLocomotion(sea, 0, 90, NORTH)
  walk(under, sea, thing((_x, z) => z >= 100))
  const beam: Obstruction = { ...NO_OBSTACLES, blocks: (_x, z, footY) => z >= 100 && footY < 100 }
  const low = createLocomotion(sea, 0, 90, NORTH)
  walk(low, sea, beam)
  expect([low.x, low.z]).toEqual([under.x, under.z])
  // exe: 0x46B52C — a top under the bed holds nobody up.
  const over = createLocomotion(sea, 0, 1500, NORTH)
  walk(over, sea, new ObstacleField([{ ...slab(64), y: -82 }]))
  expect(over.y).toBe(SWIM_SINK)
})

// ------------------------------------------------- R5, the count that comes round

/** `updates` of a pig's own, its walk not asked for. */
const wait = (memory: StepMemory, updates: number): void => {
  for (let k = 0; k < updates; k++) raiseStepCount(memory, FRAME_SECONDS)
}

test('R5: 256 updates after the last try the pig stands one frame into an object', { tag: '@nodata' }, () => {
  const wall = thing((_x, z) => z >= 100)
  for (const [updates, stands] of [
    [1, false], // a battle's first: raised before the first step (0x46CBED)
    [255, false],
    [256, true],
    [257, false],
    [512, true]
  ] as const) {
    const s = keeping(createLocomotion(flat, 0, 90, NORTH), Side.Right)
    wait(s.steps, updates)
    walk(s, flat, wall)
    // exe: 0x478F02..0x478F4F.
    expect(s.x === 0, `after ${updates} updates`).toBe(stands)
    // exe: 0x478F4F leaves the side as it was.
    expect(s.steps.side).toBe(Side.Right)
    // …and the next frame it goes on.
    const before = s.x
    wait(s.steps, 1)
    walk(s, flat, wall)
    expect(s.x).toBe(before + 8)
  }
})

test('R5: the frame it stands is no step up either, and open ground is walked all the same', { tag: '@nodata' }, () => {
  const low = new ObstacleField([slab(64)])
  const s = createLocomotion(flat, 0, 900, NORTH)
  wait(s.steps, 256)
  walk(s, flat, low)
  // exe: 0x478F0A, ahead of the step up 0x478F5E.
  expect(s.z).toBe(900)
  expect(s.y).toBeCloseTo(0, 9)
  wait(s.steps, 1)
  walk(s, flat, low)
  expect(s.y).toBe(-64)
  const open = createLocomotion(flat, 0, 0, NORTH)
  wait(open.steps, 256)
  walk(open, flat, NO_OBSTACLES)
  // exe: 0x478E7C..0x478E8E — only a step that meets an object asks.
  expect(open.z).toBeGreaterThan(50)
})

test('R5: a pig that goes on pushing never stands: every try starts the count over', { tag: '@nodata' }, () => {
  const s = createLocomotion(flat, 0, 90, NORTH)
  for (let k = 0; k < 600; k++) {
    const { x } = s
    raiseStepCount(s.steps, FRAME_SECONDS)
    walk(s, flat, thing((_x, z) => z >= 100))
    // exe: 0x478F81.
    expect(s.x, `frame ${k}`).toBeLessThan(x)
  }
})

test('R5: at the engine’s own step the byte comes round after 256 frames, for one', { tag: '@nodata' }, () => {
  const memory = createStepMemory()
  const round: number[] = []
  // 257 frames are 616.8 steps, 256 are 614.4.
  for (let k = 1; k <= 700; k++) {
    raiseStepCount(memory, STEP_SECONDS)
    if (memory.cameRound) round.push(k)
  }
  expect(round).toEqual([615, 616])
})

// -------------------------------------------------------- R6, what forgets the side

/** A slab across the way from z 1024, its top `height` over the floor. The stored y is
 * the box's CENTRE. */
const slab = (height: number): MapObject => ({
  name: 'M1S_SU03',
  id: 1,
  type: 0,
  x: 0,
  y: height / 2,
  z: 2048,
  yaw: -Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 4096, y: height, z: 2048 },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31)
})

test('R6: a plain step, a step up and the world’s limit forget the side', { tag: '@nodata' }, () => {
  const plain = keeping(createLocomotion(flat, 0, 0, NORTH), Side.Right)
  walk(plain, flat, NO_OBSTACLES)
  // exe: 0x46B535, 0x479649.
  expect(plain.steps.side).toBe(Side.None)
  const up = keeping(createLocomotion(flat, 0, 900, NORTH), Side.Right)
  walk(up, flat, new ObstacleField([slab(64)]))
  expect(up.y, 'stepped up').toBe(-64)
  expect(up.steps.side).toBe(Side.None)
  const limit = keeping(createLocomotion(flat, 0, WORLD_LIMIT, NORTH), Side.Right)
  walk(limit, flat, NO_OBSTACLES)
  // exe: 0x478DCB.
  expect(limit.z).toBe(WORLD_LIMIT)
  expect(limit.steps.side).toBe(Side.None)
  // …and standing or turning does not: no step, no `TryMove`.
  const still = keeping(createLocomotion(flat, 0, 0, NORTH), Side.Right)
  updateLocomotion(still, flat, { walk: 0, turn: 1, jump: false }, FRAME_SECONDS)
  expect(still.steps.side).toBe(Side.Right)
})

// ----------------------------------------------------- a top exactly 128 over the feet

test('a top exactly 128 over the feet is gone round, one unit lower is stepped onto', { tag: '@nodata' }, () => {
  // exe: 0x478F6C, 0x479053 — the first probe's bottom is 128 over the feet, and a
  // bare touch is a hit: 0x4010F0..0x401114 take an edge that ends on the face.
  for (const [height, steps] of [
    [WALL_CLIMB - 1, true],
    [WALL_CLIMB, false]
  ] as const) {
    const s = createLocomotion(flat, 0, 900, NORTH)
    walk(s, flat, new ObstacleField([slab(height)]))
    expect(s.y, `${height}`).toBeCloseTo(steps ? -height : 0, 9)
    expect(s.z > 900, `${height}`).toBe(steps)
  }
})

test('a top exactly 128 up that is narrower than the pig is gone round too', { tag: '@nodata' }, () => {
  // exe: 0x4BC020..0x4BC03C, 0x401105..0x401114 — a post 32 across, wholly under the
  // probe's box: its upright edges end on the box's bottom face, which is a hit.
  const post = (height: number): MapObject => ({ ...slab(height), z: 1024, box: { x: 32, y: height, z: 32 } })
  for (const [height, steps] of [
    [WALL_CLIMB - 1, true],
    [WALL_CLIMB, false]
  ] as const) {
    // Its near side 5 ahead of the box's, so one step puts the box all over it.
    const s = createLocomotion(flat, 0, 1024 - 16 - 80 - 5, NORTH)
    walk(s, flat, new ObstacleField([post(height)]))
    expect(s.z, `${height}: nothing forward`).toBeCloseTo(1024 - 16 - 80 - 5 + (steps ? 52 : 0), 0)
    expect(s.x < 0, `${height}: round it by the left`).toBe(!steps)
  }
})

// ------------------------------------------------------------ the pig's own, in a battle

interface Scene {
  game: Game
  engine: Engine
  first: Pig
  second: Pig
  step: (count?: number) => void
  /** How many mines a pig's foot has found. */
  trips: () => number
}

/** Two pigs on a slope that falls to the west by one in `grade`, a wall in front of the
 * first, and what the tiles are. */
const scene = (grade = 8, tile: (x: number, z: number) => Partial<TerrainTile> = () => ({})): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['first'] },
      { name: 'B', pigNames: ['second'] }
    ],
    spawns: [
      { x: 0, z: 900, heading: NORTH, body: NO_BODY },
      { x: 0, z: -6000, heading: NORTH, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  let trips = 0
  bus.on((event) => {
    if (event.kind === 'mineTripped') trips += 1
  })
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks((x) => x / grade, tile),
      terrainArt: [],
      objects: [slab(4000)],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain((x) => x / grade, tile),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  return { game, engine, first: game.players[0].pigs[0], second: game.players[1].pigs[0], step, trips: () => trips }
}

test('R3 R4: the side and the kept height outlast the turn', { tag: '@nodata' }, () => {
  const { game, engine, first, second, step } = scene()
  engine.battle.setIntent(1, 0, true)
  step(80)
  engine.battle.setIntent(0, 0, false)
  expect(first.position.x, 'slid to its left').toBeLessThan(-100)
  expect(first.steps.side).toBe(Side.Left)
  const { x, y, z } = first.position
  const ground = terrain((at) => at / 8).height(x, z)
  expect(ground - y, 'off the ground').toBeGreaterThan(10)
  game.hurryTurn(STEP_SECONDS / 2)
  step()
  engine.battle.cutTurnBeat()
  expect(game.currentPig).toBe(second)
  step(30)
  game.cutTurnStart()
  game.hurryTurn(STEP_SECONDS / 2)
  step()
  engine.battle.cutTurnBeat()
  expect(game.currentPig, 'its turn again').toBe(first)
  game.cutTurnStart()
  step(3)
  // exe: `[pig+0x3C6]` has no writer that is the turn's, and nothing puts a pig that
  // takes no step on the ground (0x4793BC). Under 32 it is not dropped either
  // (0x47D9CD).
  expect(first.position).toEqual({ x, y, z })
  expect(first.steps.side).toBe(Side.Left)
})

test('R5: every pig’s count goes up every frame, whoever’s turn it is', { tag: '@nodata' }, () => {
  const { first, second, step } = scene()
  step(24)
  // exe: 0x46CBED — 24 steps of a sixtieth are 10 frames, no pig walking.
  expect([first.steps.sinceStepUp, second.steps.sinceStepUp]).toEqual([10, 10])
})

test('R4: a pig left 32 over a mined tile does not tread on the mine', { tag: '@nodata' }, () => {
  const mined = (x: number): Partial<TerrainTile> => (x < -512 ? { type: TILE_MINE } : {})
  const slideOnto = (grade: number): Scene => {
    const one = scene(grade, mined)
    one.engine.battle.setIntent(1, 0, true)
    // Nine frames to the wall and 64 of 8 to the mine's edge at the very least.
    for (let k = 0; one.first.position.x > -520; k++) {
      if (k > 400) throw new Error('it never slid onto the mined tiles')
      one.step()
    }
    return one
  }
  // Down one in 64 the slide leaves it 8 over the ground: its feet are down.
  expect(slideOnto(64).trips(), 'feet down').toBe(1)
  // exe: 0x479B9F, 0x479BAC — down one in 8 it is 64 over it, and a mine is
  // found only with the feet down, `[pig+0x382]` (lib/game/mineTread.ts).
  expect(slideOnto(8).trips(), 'feet up').toBe(0)
})
