// PHASE 002 (domain) — the MAP'S EDGE under a thrown or lobbed thing: past
// ±15871 its update puts it back where the frame before left it and finishes it,
// so it goes off there as on land; one that touched the ground or the water on
// that frame is put back by the landscape handler first. #765.
//
// The sources, of the disasm repo: `weapons/fire/bazooka-after-skim.md` § What
// ends it for the update's arm (0x43600D..0x436162), and 0x437882..0x4379A5,
// the landscape handler's.

import { test, expect } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { groundBox } from '../src/lib/game/boxGround'
import type { BattleEvent } from '../src/lib/game/events'
import { AIRSHIP_BOMB, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED } from '../src/lib/game/projectileBody'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

const BAZOOKA = 29
const GRENADE = 19
const POISON_GAS = 26

/** The last whole coordinate inside the map (exe: `cmp` with 0x3DFF, 0x436044..0x4360CA). */
const EDGE = 15871

const LAND = terrain(() => 0)
const WATER = terrain(
  () => 0,
  () => ({ type: TILE_WATER | 4 })
)

function battle(query: TerrainQuery): { lobs: Lobs; heard: BattleEvent[]; popped: Point[] } {
  const heard: BattleEvent[] = []
  const popped: Point[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: 0, z: 0 }) },
      gas: { stream: () => undefined, quench: () => undefined, pop: ({ x, y, z }: Lobbed) => void popped.push({ x, y, z }) } as never,
      random: () => 0
    },
    (event) => void heard.push(event)
  )
  return { lobs, heard, popped }
}

/** One of `skill` at `at`, moving `move` a frame in the exe's units (game space, y down). */
function loose(lobs: Lobs, skill: number, at: Point, move: Point): Lobbed {
  const shot = lobs.drop(skill, at, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} has no row`)
  shot.vx = fromExeSpeed(move.x)
  shot.vy = fromExeSpeed(move.y)
  shot.vz = fromExeSpeed(move.z)
  return shot
}

const blasts = (heard: BattleEvent[]): Extract<BattleEvent, { kind: 'blasted' }>[] =>
  heard.flatMap((event) => (event.kind === 'blasted' ? [event] : []))

test('R3: a rocket over the edge goes off in the air where the frame before left it', { tag: '@nodata' }, () => {
  for (const sign of [1, -1]) {
    for (const along of ['x', 'z'] as const) {
      const { lobs, heard } = battle(WATER)
      const at = { x: 0, y: -900.5, z: 0 }
      at[along] = sign * (EDGE - 700.5)
      const move = { x: 0, y: 0, z: 0 }
      move[along] = sign * 400
      loose(lobs, BAZOOKA, at, move)
      lobs.update(FRAME_SECONDS)
      expect(heard).toHaveLength(0)
      lobs.update(FRAME_SECONDS)
      // exe: 0x436110..0x436147 — back on `[obj+0x2C]`, `[obj+0x2E]`, whole,
      // written after the last frame's update (0x4A8AAA, 0x4A8ACB); its height
      // is this frame's, one frame of gravity's 10 down on 900.5, and
      // the blast is born at a whole place (0x432862..0x4328A8).
      const [blast, ...more] = blasts(heard)
      expect(more).toHaveLength(0)
      expect(blast.at[along]).toBe(sign * Math.trunc(EDGE - 300.5))
      expect(blast.at.y).toBe(-890)
      // …and no splash over the water: it touched none.
      expect(heard.map((event) => event.kind)).toEqual(['blasted', 'detonated'])
      expect(lobs.live()).toBe(0)
    }
  }
})

test('R3: its blast at the edge is the one it has on land', { tag: '@nodata' }, () => {
  // exe: 0x43614C finishes it either way, and Detonate 0x4327E0 sends kind 10
  // to 0x43533E: effect 0x53 with the row's three numbers (0x43534A..0x435370).
  const over = battle(WATER)
  loose(over.lobs, BAZOOKA, { x: EDGE - 100, y: -900, z: 0 }, { x: 400, y: 0, z: 0 })
  over.lobs.update(FRAME_SECONDS)
  const land = battle(LAND)
  loose(land.lobs, BAZOOKA, { x: 0, y: -40, z: 0 }, { x: 0, y: 300, z: 0 })
  land.lobs.update(FRAME_SECONDS)
  const [edge] = blasts(over.heard)
  const [ground] = blasts(land.heard)
  expect(edge.effect).toBe(0x53)
  expect({ ...edge, at: null }).toEqual({ ...ground, at: null })
})

test('R3: 15871 and what is left of its unit are inside', { tag: '@nodata' }, () => {
  // exe: 0x436044..0x43610E — each coordinate cut to a whole number, and only
  // one past 15871 (`jg`) is out.
  for (const [to, out] of [[EDGE + 0.9, false], [EDGE + 1, true]] as const) {
    const { lobs, heard } = battle(WATER)
    loose(lobs, BAZOOKA, { x: to - 200, y: -900, z: 0 }, { x: 200, y: 0, z: 0 })
    lobs.update(FRAME_SECONDS)
    expect(blasts(heard)).toHaveLength(out ? 1 : 0)
  }
})

test('R3: a skim on the frame that crosses the edge is a skim, and it goes off on the next', { tag: '@nodata' }, () => {
  const { lobs, heard } = battle(WATER)
  const shot = loose(lobs, BAZOOKA, { x: EDGE - 100, y: -60, z: 0 }, { x: 400, y: 40, z: 0 })
  lobs.update(FRAME_SECONDS)
  // exe: 0x437882..0x4379A5 — the landscape handler puts it back inside before
  // its water arm, so the update's edge test (0x436044) finds nothing.
  expect(heard.map((event) => event.kind)).toContain('skimmed')
  expect(blasts(heard)).toHaveLength(0)
  expect(shot.x).toBe(EDGE - 100)
  lobs.update(FRAME_SECONDS)
  expect(blasts(heard)).toHaveLength(1)
  expect(blasts(heard)[0].at.x).toBe(EDGE - 100)
})

test('R3: one that lands past the edge goes off back inside it', { tag: '@nodata' }, () => {
  const { lobs, heard } = battle(LAND)
  loose(lobs, BAZOOKA, { x: EDGE - 100, y: -60, z: 0 }, { x: 400, y: 100, z: 0 })
  lobs.update(FRAME_SECONDS)
  // exe: 0x437882..0x4379A5, before the land arm's state 6 (0x437F31).
  expect(blasts(heard)).toHaveLength(1)
  expect(blasts(heard)[0].at.x).toBe(EDGE - 100)
})

test('a grenade thrown over the edge goes off there, its fuse not run out', { tag: '@nodata' }, () => {
  // exe: 0x43600D..0x436162 asks for no kind: only the states 5 and 0 pass it by.
  const { lobs, heard } = battle(LAND)
  loose(lobs, GRENADE, { x: EDGE - 1000, y: -3000, z: 0 }, { x: 200, y: 0, z: 0 })
  for (let frame = 0; frame < 5; frame++) lobs.update(FRAME_SECONDS)
  expect(blasts(heard)).toHaveLength(0)
  lobs.update(FRAME_SECONDS)
  // Five frames of 200 bring it to 15871, inside; the sixth is over.
  expect(blasts(heard)).toHaveLength(1)
  expect(blasts(heard)[0].at.x).toBeCloseTo(EDGE, 0)
})

test('a grenade still arming is not finished by the edge', { tag: '@nodata' }, () => {
  const { lobs, heard } = battle(LAND)
  // exe: 0x43601C — state 0 passes the arm by, and is asked ahead of the switch
  // that ends it on update arming + 1 (0x43695A, 0x436967): so the first update
  // to put it back is the fifth, frame 4's (unit/lobFuse.spec.ts).
  const row = lobOf(GRENADE)
  expect(row?.arming).toBe(3)
  const shot = loose(lobs, GRENADE, { x: EDGE - 50, y: -3000, z: 0 }, { x: 100, y: 0, z: 0 })
  for (let frame = 0; frame < 3; frame++) lobs.update(FRAME_SECONDS)
  expect(blasts(heard)).toHaveLength(0)
  expect(shot.x).toBeGreaterThan(EDGE + 1)
  lobs.update(FRAME_SECONDS)
  expect(blasts(heard)).toHaveLength(1)
})

test('one still rising at the edge goes off there as a falling one does', { tag: '@nodata' }, () => {
  // exe: 0x436024..0x43610E — the arm reads the place alone: no speed, no
  // direction. Its height is this frame's, a frame of gravity's 10 under what
  // 100 up a frame made of it (0x436125 and 0x43613E write x and z alone).
  const { lobs, heard } = battle(LAND)
  const shot = loose(lobs, BAZOOKA, { x: EDGE - 100, y: -900, z: 0 }, { x: 400, y: -100, z: 0 })
  lobs.update(FRAME_SECONDS)
  expect(shot.vy).toBeLessThan(0)
  const [blast, ...more] = blasts(heard)
  expect(more).toHaveLength(0)
  expect(blast.at.x).toBe(EDGE - 100)
  expect(blast.at.y).toBe(-1000)
})

test('a doused one sinks past the edge and is never finished by it', { tag: '@nodata' }, () => {
  // exe: 0x435F8E..0x43600C — the sink is ahead of the edge's arm (0x43600D) and
  // returns, so nothing puts it back and nothing goes off.
  const { lobs, heard } = battle(WATER)
  const shot = loose(lobs, GRENADE, { x: 0, y: -5, z: 0 }, { x: 0, y: 10, z: 0 })
  lobs.update(FRAME_SECONDS)
  expect(shot.doused).toBe(true)
  shot.x = EDGE + 40
  for (let frame = 0; frame < 10; frame++) lobs.update(FRAME_SECONDS)
  expect(lobs.all()).toEqual([shot])
  expect(shot.x).toBe(EDGE + 40)
  for (let frame = 0; frame < 20; frame++) lobs.update(FRAME_SECONDS)
  expect(lobs.live()).toBe(0)
  expect(blasts(heard)).toHaveLength(0)
})

test('a grenade rolling on the ground is held at the edge until its fuse', { tag: '@nodata' }, () => {
  const { lobs, heard } = battle(LAND)
  const shot = loose(lobs, GRENADE, { x: EDGE - 500, y: 0, z: 0 }, { x: 60, y: 0, z: 0 })
  // exe: 0x437882..0x4379A5 — on the ground it is put back before the update
  // asks (0x436044); a frame it bobs clear of the ground over the line is the
  // update's, so it must be pressed on the ground all the way.
  let furthest = 0
  for (let frame = 0; frame < 60; frame++) {
    shot.vx = fromExeSpeed(60)
    shot.vy = fromExeSpeed(5)
    lobs.update(FRAME_SECONDS)
    furthest = Math.max(furthest, shot.x)
  }
  expect(blasts(heard)).toHaveLength(0)
  expect(furthest).toBeGreaterThan(EDGE - 61)
  expect(furthest).toBeLessThan(EDGE + 1)
})

test('a gas canister and an air strike\'s bomb go off at the edge too', { tag: '@nodata' }, () => {
  // exe: 0x43600D..0x436162, whatever the kind; a canister's own end is its pop.
  // Out of state 0 for the edge from frame arming + 1: the canister's 4th, the
  // bomb's 6th.
  for (const [skill, frames] of [[POISON_GAS, 5], [AIRSHIP_BOMB, 6]] as const) {
    const { lobs, heard, popped } = battle(LAND)
    loose(lobs, skill, { x: EDGE + 50 - 210 * frames, y: -6000, z: 0 }, { x: 210, y: 0, z: 0 })
    for (let frame = 1; frame < frames; frame++) lobs.update(FRAME_SECONDS)
    expect(lobs.live()).toBe(1)
    lobs.update(FRAME_SECONDS)
    expect(lobs.live()).toBe(0)
    const gone = [...popped, ...blasts(heard).map((blast) => blast.at)]
    expect(gone).toHaveLength(1)
    expect(gone[0].x).toBe(EDGE - 160)
  }
})

test('the walk of a box\'s corners ends at the first one off the map', { tag: '@nodata' }, () => {
  // exe: movement/pig-ground-step.md § The corner walk's end (0x40E7AA), run
  // there on flat ground with the box 50 deep.
  const lift = (x: number): number | null => {
    const met = groundBox({ centre: { x, y: -110, z: 0 }, axes: UNTURNED, half: [80, 160, 80] }, () => 0, true)
    return met === null ? null : met.lift
  }
  expect(lift(-16300)).toBe(49)
  expect(lift(-16350)).toBeNull()
  expect(lift(16350)).toBe(49)
})
