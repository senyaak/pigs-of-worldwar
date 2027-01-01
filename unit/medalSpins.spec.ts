// PHASE 002 (domain) — A PROMOTION POINT TURNS ALL THE TIME AND BOBS 75 (#1654): the
// numbers of its cycle, its box with it, and when it does not run. Pure, a whole
// headless engine over flat ground at 0.
//
// `[exe]` `objects/pickup-height.md` § The height, `movement/turned-bodies.md` § The other
// classes, in the disasm repo, every number cited beside its assertion.
// lib/game/medalSpins.ts. What is drawn is e2e/002/medal-spins.spec.ts.

import { expect, test } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { solidsOf } from '../src/lib/game/aiGround'
import { NO_BODY } from '../src/lib/game/body'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { createMedalSpins } from '../src/lib/game/medalSpins'
import { createWaterMemo } from '../src/lib/game/pathgrid'
import { reached } from '../src/lib/game/pickups'
import type { Quat } from '../src/lib/game/quaternion'
import type { PickupBody } from '../src/lib/game/wokenCrates'
import { terrain, terrainBlocks } from './fixture'

const MEDAL = 20
/** A medal's half-height: the centre of one the map places stands 192 over the ground
 * (`objects/pickup-height.md` § The height). */
const HALF = 192
/** What it rises: 25 steps of 3 (0x464D82..0x464E06). */
const RISE = 75
/** The steps of a cycle, the one that puts the count back with them (0x464E14..0x464E24). */
const CYCLE = 201
/** A yaw no quarter turn looks the same at. */
const YAW = 1584

/** A pickup on flat ground at 0, its box counts in the file's order, its handover in field
 * 12. */
const pickup = (name: string, type: number, box: [number, number, number], { id = MEDAL, x = 0, count = 0 } = {}): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  ;[fields[0], fields[1], fields[3], fields[5], fields[7]] = [x, box[1] * 32, id, YAW, type]
  ;[fields[8], fields[9], fields[10]] = box
  fields[12] = count
  fields[14] = 19
  fields[15] = 1 << 8
  fields[16] = 1
  return objectFromFields(name, fields)
}
/** As every shipped map places one (e2e/002/objective-medal.spec.ts). */
const medal = (more: Parameters<typeof pickup>[3] = {}): MapObject => pickup('PROPOINT', 395, [3, 6, 3], more)

/** A turn about the vertical in 4096ths of a circle, 0 to 4096. */
const unitsOf = ({ x, y, z, w }: Quat): number => {
  expect(Math.hypot(x, z), 'about the vertical alone').toBeCloseTo(0, 9)
  return ((((2 * Math.atan2(y, w)) / (2 * Math.PI)) * 4096) % 4096 + 4096) % 4096
}

interface Step {
  /** How far its centre is over the ground. */
  up: number
  /** Its turn, 4096ths of a circle. */
  angle: number
}

const stateOf = (body: PickupBody): Step => ({ up: 0 - body.at.y, angle: Math.round(unitsOf(body.at.turn)) % 4096 })

interface Field {
  engine: Engine
  game: Game
  body(id?: number): PickupBody
  step(): void
  /** The medal after each of its next `n` steps: its angle is another at each. */
  steps(n: number): Step[]
}

/** Two pigs far from it. Nothing of the battle has run yet. */
const field = (objects: MapObject[]): Field => {
  const flat = (): number => 0
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 9000, z: 9000, body: NO_BODY },
      { x: 9000, z: -9000, body: NO_BODY }
    ]
  })
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat)
  })
  const body = (id = MEDAL): PickupBody => {
    const one = engine.scenery.bodyOf(id)
    if (one === null) throw new Error(`pickup ${id} is not there`)
    return one
  }
  const step = (): void => {
    engine.update(STEP_SECONDS)
  }
  return {
    engine,
    game,
    body,
    step,
    steps(n) {
      const out: Step[] = []
      let still = 0
      for (let was = stateOf(body()).angle; out.length < n; ) {
        step()
        const now = stateOf(body())
        still = now.angle === was ? still + 1 : 0
        if (still * STEP_SECONDS > 2 * FRAME_SECONDS) throw new Error(`it stopped turning after ${out.length} steps`)
        if (still === 0) out.push(now)
        was = now.angle
      }
      return out
    }
  }
}

/** What each of a cycle's 201 steps turns it by. exe: 0x464572 — 64 to start with;
 * 0x464D4A..0x464D56 — 6 more each of the 50 from count 0; 0x464DB7..0x464DC3 — 6 less
 * each of the 50 from count 100; 0x464E17 — 64 on the one that finds 150. */
const TURNS = [
  ...Array.from({ length: 50 }, () => 64),
  ...Array.from({ length: 50 }, (_, i) => 70 + 6 * i),
  ...Array.from({ length: 50 }, () => 364),
  ...Array.from({ length: 50 }, (_, i) => 358 - 6 * i),
  64
]

/** How far each of them leaves its centre over the ground. exe: 0x464D53, 0x464D87 — 3 up a
 * step over counts 25..49; 0x464DC0, 0x464DF0 — 3 down over 100..124. */
const HEIGHTS = Array.from({ length: CYCLE }, (_, i) => {
  const count = i - 50
  if (count < 25) return HALF
  if (count < 50) return HALF + 3 * (count - 24)
  if (count < 100) return HALF + RISE
  if (count < 125) return HALF + RISE - 3 * (count - 99)
  return HALF
})

test('R1 WHEN a promotion point lies on the map THEN it turns slowly, faster and slowly again, without ever stopping', { tag: '@nodata' }, () => {
  const seen = field([medal()]).steps(2 * CYCLE + 1)
  // exe: 0x46456C, 0x464ED8 — from a count of its own that starts at 0, less 0x400: the
  // first angle is 0xC40, whatever the record's.
  expect(seen[0].angle).toBe(0xc40)
  const turned = seen.slice(1).map(({ angle }, i) => (angle - seen[i].angle + 4096) % 4096)
  // exe: 0x464EBC..0x464EEC — on every step of the arm, the one that puts the count back
  // with them, and the cycle starts again.
  expect(turned).toEqual([...TURNS.slice(1), ...TURNS, TURNS[0]])
  // exe: movement/turned-bodies.md — 42864 of 4096ths a cycle.
  expect(TURNS.reduce((sum, one) => sum + one, 0)).toBe(42864)
})

test('R2 WHEN its cycle runs THEN it rises 75 over 25 steps, stays up 50 and sinks 75 over 25', { tag: '@nodata' }, () => {
  const seen = field([medal()]).steps(2 * CYCLE)
  // exe: 0x464D82..0x464E06, 0x464DEB..0x464E06 — and the next cycle from where it was.
  expect(seen.map(({ up }) => up)).toEqual([...HEIGHTS, ...HEIGHTS])
})

test('R3 WHEN it is up THEN its box is up with it, for a pig and for everything else that meets it', { tag: '@nodata' }, () => {
  const one = field([medal()])
  const lying = (): ReturnType<Engine['scenery']['remaining']>[number] => {
    const [point] = one.engine.scenery.remaining()
    return point
  }
  const cube = (): { top: number; bottom: number } => {
    const { query, scenery } = one.engine
    const [solid] = solidsOf({ query, objects: scenery.objects, obstacles: scenery.obstacles, water: createWaterMemo() })
    return { top: solid.top, bottom: solid.bottom }
  }
  one.steps(75)
  expect(lying().body).toMatchObject({ top: -2 * HALF, bottom: 0 })
  // On something 400 high, its feet 16 over the box's top.
  const perched = { x: 0, y: -400, z: 0 }
  expect(reached(lying(), perched)).toBe(false)
  const low = cube()

  one.steps(25)
  // exe: 0x464E06 — the arm writes the body's own height, which every box is about.
  expect(lying().body).toMatchObject({ top: -2 * HALF - RISE, bottom: -RISE })
  expect(reached(lying(), perched)).toBe(true)
  // exe: 0x4A8F2A — the computer's gun test has it where the body is.
  expect(cube()).toEqual({ top: low.top - RISE, bottom: low.bottom - RISE })
  // …and its turn is the body's too: the one 3x3 (0x464EEC).
  const { angle } = stateOf(one.body())
  expect(unitsOf({ x: 0, y: Math.sin(lying().body.turn / 2), z: 0, w: Math.cos(lying().body.turn / 2) })).toBeCloseTo(angle, 6)
})

test('R1, R2 what is drawn is the body, on the battle\'s clock, between its last two steps', { tag: '@nodata' }, () => {
  let body: PickupBody = { id: MEDAL, at: { x: 0, y: -HALF, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, half: [96, HALF, 96] }
  const medals = createMedalSpins({
    standing: () => [body],
    ground: () => 0,
    place: (to) => {
      body = to
    }
  })
  expect(medals.drawn()).toEqual([])
  for (let i = 0; i < 90; i++) medals.update(FRAME_SECONDS)
  medals.update(FRAME_SECONDS / 2)
  const [drawn] = medals.drawn()
  // The 90th step is count 39's: 15 of the 25 risen, at a turn of 64 + 6 x 40.
  expect(0 - body.at.y).toBe(HALF + 45)
  expect(0 - drawn.y).toBeCloseTo(HALF + 45 - 1.5, 2)
  expect(unitsOf(body.at.turn) - unitsOf(drawn.turn)).toBeCloseTo((64 + 6 * 40) / 2, 2)
})

test('UNCHANGED every other pickup stays as it was put', { tag: '@nodata' }, () => {
  // exe: 0x464D22, 0x464D29 — kind 3 alone.
  const others = [
    pickup('CRATE1', 67, [4, 3, 3], { id: 1, x: 1000 }),
    pickup('CRATE2', 68, [4, 2, 2], { id: 2, x: 2000 }),
    pickup('CRATE4', 388, [4, 3, 3], { id: 3, x: 3000 }),
    pickup('DRUM', 393, [4, 6, 4], { id: 4, x: 4000 }),
    pickup('DRUM2', 435, [4, 6, 4], { id: 5, x: 5000 })
  ]
  const one = field([...others, medal()])
  const were = others.map(({ id }) => one.body(id))
  one.steps(110)
  expect(others.map(({ id }) => one.body(id))).toEqual(were)
  expect(one.engine.snapshot().turning.map(({ id }) => id)).toEqual([MEDAL])
})

test('UNCHANGED one held back to a handover keeps its record\'s angle, and its count starts at its first touch', { tag: '@nodata' }, () => {
  const one = field([medal({ count: 3 })])
  const { engine, game } = one
  const was = stateOf(one.body())
  expect(was.angle).toBe(YAW)
  // exe: 0x4648CE..0x4648DD — hidden, its update leaves at once.
  for (let i = 0; i < 300; i++) one.step()
  expect(stateOf(one.body())).toEqual(was)
  for (let i = 0; engine.airDrops.live().length === 0; i++) {
    if (i > 6000) throw new Error('it never came down')
    game.cutTurnStart()
    game.hurryTurn(STEP_SECONDS / 2)
    engine.battle.cutTurnBeat()
    one.step()
  }
  while (engine.airDrops.live().length > 0) {
    // exe: 0x464BD4..0x464BE5 — from its drop to its first touch the drop's arm has it.
    expect(stateOf(one.body())).toEqual(was)
    expect(engine.snapshot().turning).toEqual([])
    one.step()
  }
  const seen = one.steps(76)
  // exe: movement/turned-bodies.md — the next update jumps to the count's own, 0xC40.
  expect(seen[0]).toEqual({ up: HALF, angle: 0xc40 })
  expect(seen[74].up).toBe(HALF)
  expect(seen[75].up).toBe(HALF + 3)
})

test('touched on its way down it turns and bobs as it falls', { tag: '@nodata' }, () => {
  const CRATE = 1
  const one = field([medal(), pickup('CRATE1', 67, [4, 3, 3], { id: CRATE, x: 3000 })])
  const { airDrops } = one.engine
  const heightOf = (id: number): number => {
    const descent = airDrops.live().find((each) => each.id === id)
    if (descent === undefined) throw new Error(`${id} is not coming down`)
    return 0 - descent.drop.y
  }
  // 75 steps in: the next 25 rise.
  one.steps(75)
  for (const id of [MEDAL, CRATE]) airDrops.send(id, 0, 2560)
  const held = stateOf(one.body())
  for (let i = 0; i < 30; i++) one.step()
  expect(stateOf(one.body())).toEqual(held)
  expect(heightOf(MEDAL)).toBe(heightOf(CRATE))
  // exe: 0x4665D6 — the first touch, a round's or a body's, puts the drop's flag down, and
  // the medal's arm runs from the next update (0x464BDB).
  for (const id of [MEDAL, CRATE]) airDrops.touched(id)
  const seen = [held, ...one.steps(5)]
  expect(seen.slice(1).map(({ angle }, i) => (angle - seen[i].angle + 4096) % 4096)).toEqual(TURNS.slice(75, 80))
  // 3 up a step beside the crate that falls with it, each height cut to a whole one first.
  const over = heightOf(MEDAL) - heightOf(CRATE)
  expect(over).toBeLessThanOrEqual(5 * 3)
  expect(over).toBeGreaterThan(5 * 2)
})

test('thrown while it is up it turns upright in the air, and then bobs from where it came down, 75 under the ground at its lowest', { tag: '@nodata' }, () => {
  const one = field([medal()])
  const { wokenCrates } = one.engine
  one.steps(101)
  expect(stateOf(one.body()).up).toBe(HALF + RISE)
  wokenCrates.push(MEDAL, { vx: 2, vy: -20, vz: 0 })
  const angles = new Set<number>()
  while (wokenCrates.awake() > 0) {
    one.step()
    // exe: 0x464D22, 0x464EEC — the arm runs for one awake too, and writes the whole 3x3.
    angles.add(Math.round(unitsOf(one.body().at.turn)))
  }
  expect(angles.size).toBeGreaterThan(5)
  const landed = stateOf(one.body()).up
  expect(landed).toBeLessThanOrEqual(HALF)
  expect(landed).toBeGreaterThan(HALF - 3)
  const ups = one.steps(CYCLE).map(({ up }) => up)
  // exe: 0x464D82, 0x464DEB — the arm adds to the height it finds, and nothing but the arm
  // writes its count (objects/pickup-height.md § The medal's count is the arm's alone).
  expect(Math.min(...ups)).toBeLessThanOrEqual(HALF - RISE)
  expect(Math.max(...ups)).toBeLessThanOrEqual(HALF)
  // exe: 0x464E72..0x464EB9 — put up to the ground only if its CENTRE is under it.
  expect(ups.at(-1)).toBeLessThanOrEqual(HALF)
})

test('a centre under the ground is put up to it as the count goes back', { tag: '@nodata' }, () => {
  const spun = (ground: number): number[] => {
    let body: PickupBody = { id: MEDAL, at: { x: 0.9, y: -10, z: -0.9, turn: { x: 0, y: 0, z: 0, w: 1 } }, half: [96, HALF, 96] }
    const asked: number[][] = []
    const medals = createMedalSpins({
      standing: () => [body],
      ground: (x, z) => {
        asked.push([x, z])
        return ground
      },
      place: (to) => {
        body = to
      }
    })
    for (let i = 0; i < CYCLE - 1; i++) medals.update(FRAME_SECONDS)
    expect(body.at.y).toBe(-10)
    expect(asked).toEqual([])
    medals.update(FRAME_SECONDS)
    // exe: 0x464E5C..0x464E72 — the ground at its whole x and z, cut toward zero.
    expect(asked.flat().map((one) => one + 0)).toEqual([0, 0])
    return [body.at.y]
  }
  // exe: 0x464EA2..0x464EB9.
  expect(spun(-40)).toEqual([-40])
  expect(spun(-10)).toEqual([-10])
  expect(spun(0)).toEqual([-10])
})
