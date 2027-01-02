// PHASE 002 (domain) — how much speed a thrown lob keeps off a building, a vehicle, a
// prop or a crate, and what one of those on the move takes of it (#1581). Pure: a whole
// headless engine over flat ground, no installation.
//
// Read in `movement/projectile-contact.md` and `movement/prop-contact.md` (the disasm
// repo): the projectile's contact methods 0x414010, 0x4139B0 and 0x413160. Speeds are the
// exe's units a frame.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import type { Velocity } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { PROJECTILE } from '../src/lib/game/contactResponse'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { BOMBLET } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { colliderPose } from '../src/lib/game/hullCollider'
import { startHullFlight } from '../src/lib/game/hullFlight'
import type { HullFlight } from '../src/lib/game/hullFlight'
import { giveProp } from '../src/lib/game/lobThing'
import { orientedOf } from '../src/lib/game/obstacles'
import type { Oriented } from '../src/lib/game/orientedBox'
import { propBoxAt, wakeProp } from '../src/lib/game/propBody'
import type { PropBody } from '../src/lib/game/propBody'
import { NO_TURN } from '../src/lib/game/quaternion'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'
import { WALL, record } from './looseField'

const GRENADE = 19
const ROLLER = 22
/** The sphere's middle over a lob's place (lib/game/lobFlight.ts, `lobLift`), and its
 * radius (exe: 0x4322AE). */
const LIFT = 63
const RADIUS = 64
/** The thing under trial. */
const THING = 40

/** Every kind that bounces, and its row's pair, friction and restitution over 4096 (exe:
 * the rows 0x4C2030 + 40·kind, +0x20 and +0x22). */
const BOUNCERS: readonly (readonly [string, number, number, number])[] = [
  ['a GRENADE', GRENADE, 1228, 3276],
  ['a CLUSTER', 20, 1228, 3276],
  ['an HE GRENADE', 21, 2048, 3276],
  ['a ROLLER', ROLLER, 4, 4],
  ['a FREEZE GAS', 24, 2048, 3276],
  ['a MADNESS GAS', 25, 2048, 3276],
  ['a POISON GAS', 26, 2048, 3276],
  ['a SUPER GRENADE', 27, 1228, 3276],
  ["the launcher's grenade", 30, 2048, 3276],
  ['a MEDICINE BALL', 33, 2048, 3276],
  ["the CLUSTER's bomblet", BOMBLET, 1638, 3276]
]

/** A building's own pair (exe: 0x43F339..0x43F356). */
const BUILDING = { mu: 0.6, e: 0.4 }

interface Field {
  engine: Engine
  heard: BattleEvent[]
  /** A lob whose middle is `off` short of touching the thing's −z side, `up` over the
   * middle of it, going at `velocity`. */
  let(skill: number, velocity: Velocity, off?: number, up?: number): Lobbed
  /** …and one over its top. */
  drop(skill: number, velocity: Velocity): Lobbed
  box(): Oriented
}

/** One thing on flat ground at 0, its pigs far from it. */
const field = (object: MapObject): Field => {
  const game = new Game({
    players: [{ name: 'OURS', pigNames: ['ABLE'] }, { name: 'THEIRS', pigNames: ['DOG'] }],
    spawns: [
      { x: 9000, z: 9000, body: NO_BODY },
      { x: -9000, z: -9000, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects: [object],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(() => 0)
  })
  engine.update(STEP_SECONDS)
  const box = (): Oriented => {
    const solid = engine.obstacles.around(object.x, object.z, 1000).find(({ id }) => id === THING)
    if (solid !== undefined) return orientedOf(solid)
    const crate = engine.scenery.remaining().find(({ id }) => id === THING)
    if (crate === undefined) {
      // A pickup in the air, or a drum coming down.
      const pickup = engine.scenery.bodyOf(THING)
      if (pickup === null) throw new Error('the thing is nowhere')
      const descent = engine.airDrops.live().find(({ id }) => id === THING)
      return propBoxAt(descent === undefined ? pickup.at : { ...pickup.at, y: descent.drop.y }, pickup.half)
    }
    // A crate coming down is where its fall has it.
    const falling = engine.airDrops.live().find(({ id }) => id === THING)
    const lying = orientedOf(crate.body)
    return falling === undefined ? lying : { ...lying, centre: { ...lying.centre, y: falling.drop.y } }
  }
  const put = (skill: number, at: Velocity, { x, y, z }: Velocity): Lobbed => {
    const shot = engine.grenades.drop(skill, { ...at, y: at.y + LIFT }, 0, 0, 0)
    if (shot === null) throw new Error(`skill ${skill} is no lob`)
    return Object.assign(shot, { vx: fromExeSpeed(x), vy: fromExeSpeed(y), vz: fromExeSpeed(z) })
  }
  /** Its half-extents along the world's axes. */
  const reach = ({ axes, half }: Oriented): Velocity => {
    const along = (axis: 'x' | 'y' | 'z'): number => axes.reduce((sum, one, i) => sum + Math.abs(one[axis]) * half[i], 0)
    return { x: along('x'), y: along('y'), z: along('z') }
  }
  return {
    engine,
    heard,
    box,
    let(skill, velocity, off = 10, up = 0) {
      const one = box()
      const { x, y, z } = one.centre
      return put(skill, { x, y: y - up, z: z - reach(one).z - RADIUS - off }, velocity)
    },
    drop(skill, velocity) {
      const one = box()
      const { x, y, z } = one.centre
      return put(skill, { x, y: y - reach(one).y - RADIUS - 10, z }, velocity)
    }
  }
}

/** One of its frames, and nothing else of the battle's. */
const frame = ({ engine }: Field): void => engine.grenades.update(FRAME_SECONDS)

const perFrame = ({ vx, vy, vz }: Lobbed): Velocity => ({
  x: vx * FRAME_SECONDS,
  y: vy * FRAME_SECONDS,
  z: vz * FRAME_SECONDS
})

const building = (): MapObject => record(THING, 0, 200, 0, { name: 'SHELTER', box: { x: 512, y: 400, z: 512 } })
/** Everything that stands and is no building. Every speed here is under the one whose
 * friction would stop the slip dead, where the pair no longer shows (0x410F70). */
const STANDING: readonly (readonly [string, () => MapObject])[] = [
  ['a prop', () => record(THING, 0, 100, 0, { box: { x: 200, y: 200, z: 200 } })],
  ['a parked vehicle', () => record(THING, 0, 192, 0, { name: 'TANK', box: { x: 640, y: 384, z: 384 } })],
  ['a crate', () => record(THING, 0, 96, 0, { name: 'CRATE1', type: 67, box: { x: 192, y: 192, z: 256 } })]
]

// ── R1 ──────────────────────────────────────────────────────────────────────

for (const [what, skill, friction, restitution] of BOUNCERS) {
  test(`#1581 R1 WHEN ${what} comes back off a building THEN it keeps what its pair times the building's leaves it`, { tag: '@nodata' }, () => {
    const one = field(building())
    // 20 a frame into the wall and 100 along it.
    const shot = one.let(skill, { x: 100, y: 0, z: 20 })
    frame(one)
    // exe: 0x414010 — e and mu the products (0x414209..0x41422C); 0x43F339..0x43F356.
    const mu = (friction / 4096) * BUILDING.mu
    const e = (restitution / 4096) * BUILDING.e
    const now = perFrame(shot)
    expect(now.z).toBeCloseTo(-e * 20, 5)
    expect(now.x).toBeCloseTo(100 - mu * (1 + e) * 20, 5)
  })
}

test('#1581 R1 a GRENADE by hand: 20 into a wall and 100 along it come back at 6.40 and 95.25', { tag: '@nodata' }, () => {
  const one = field(building())
  const shot = one.let(GRENADE, { x: 100, y: 0, z: 20 })
  frame(one)
  // exe: 0x43F339..0x43F356 — e 0.79980 x 0.4 = 0.31992, of 20; mu 0.29980 x 0.6 = 0.17988,
  // of the 26.398 the wall gives.
  expect(perFrame(shot).z).toBeCloseTo(-6.398, 3)
  expect(perFrame(shot).x).toBeCloseTo(95.251, 3)
})

// ── R2 ──────────────────────────────────────────────────────────────────────

for (const [what, object] of STANDING) {
  test(`#1581 R2 WHEN a lob comes off the side or the top of ${what} THEN its own pair squared counts, and the thing stays`, { tag: '@nodata' }, () => {
    for (const [name, skill, friction, restitution] of BOUNCERS) {
      const one = field(object())
      const before = one.box()
      // exe: 0x413192..0x4131EF a prop or a crate, 0x4139E2..0x413A3F a vehicle.
      const mu = (friction / 4096) ** 2
      const e = (restitution / 4096) ** 2
      const side = one.let(skill, { x: 100, y: 0, z: 20 })
      frame(one)
      expect(perFrame(side).z, `${name}, the side`).toBeCloseTo(-e * 20, 5)
      expect(perFrame(side).x, `${name}, the side`).toBeCloseTo(100 - mu * (1 + e) * 20, 5)
      const top = one.drop(skill, { x: 100, y: 20, z: 0 })
      frame(one)
      // …and the frame's gravity after it.
      expect(perFrame(top).y, `${name}, the top`).toBeCloseTo(-e * 20 + 10, 5)
      expect(perFrame(top).x, `${name}, the top`).toBeCloseTo(100 - mu * (1 + e) * 20, 5)
      expect(one.box(), name).toEqual(before)
      expect(one.engine.woken.awake() + one.engine.wokenCrates.awake(), name).toBe(0)
      expect(one.engine.indoors.all().every(({ flight }) => flight === null), name).toBe(true)
    }
  })
}

test('#1581 R2 a GRENADE by hand: 20 into a crate and 100 along it come back at 12.79 and 97.05', { tag: '@nodata' }, () => {
  const one = field(STANDING[2][1]())
  const shot = one.let(GRENADE, { x: 100, y: 0, z: 20 })
  frame(one)
  // exe: 0x4131A2..0x4131BC — e 0.79980 squared, 0.63969, of 20; mu 0.29980 squared,
  // 0.08988, of the 32.794 the crate gives.
  expect(perFrame(shot).z).toBeCloseTo(-12.794, 3)
  expect(perFrame(shot).x).toBeCloseTo(97.052, 3)
})

// ── R3 ──────────────────────────────────────────────────────────────────────

/** A loose piece in the air, 128 a side, awake and still. */
const loosePiece = (): { one: Field; body: PropBody } => {
  const one = field(record(THING, 0, 600, 0, { name: WALL }))
  const body = one.engine.woken.wake(THING)
  if (body === null) throw new Error('the piece did not wake')
  return { one, body }
}

test('#1581 R3 WHEN a grenade meets a loose piece on the move THEN the two share the push by their masses', { tag: '@nodata' }, () => {
  const { one, body } = loosePiece()
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  // exe: 0x4131F4..0x413983 — e 0.79980 x 0.4 (0x48D47F..0x48D49C), both masses 30: each
  // takes 1.31992 x 60 / 2 = 39.598.
  expect(body.velocity.z).toBeCloseTo(39.598, 3)
  expect(perFrame(shot).z).toBeCloseTo(20.402, 3)
})

test('#1581 R3 WHEN the piece runs into the grenade THEN its own speed counts as well', { tag: '@nodata' }, () => {
  const { one, body } = loosePiece()
  body.velocity = { x: 0, y: 0, z: -40 }
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 20 })
  frame(one)
  // exe: 0x4131F4..0x413983 — closing at 60, as above, each about its own speed.
  expect(body.velocity.z).toBeCloseTo(-0.402, 3)
  expect(perFrame(shot).z).toBeCloseTo(-19.598, 3)
})

test('#1581 R3 WHEN the piece goes away faster than the grenade comes THEN nothing of either changes', { tag: '@nodata' }, () => {
  const { one, body } = loosePiece()
  body.velocity = { x: 0, y: 0, z: 40 }
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 20 })
  const { share } = body
  frame(one)
  // exe: 0x413160 — no contact when the two are not closing (movement/prop-contact.md).
  expect(body.velocity).toEqual({ x: 0, y: 0, z: 40 })
  expect(body.share).toBe(share)
  expect(perFrame(shot).z).toBeCloseTo(20, 9)
})

test('#1581 R3 one frame is one contact, however long its way', { tag: '@nodata' }, () => {
  const { one, body } = loosePiece()
  const { share } = body
  one.let(GRENADE, { x: 0, y: 0, z: 290 }, 10, 50)
  frame(one)
  // exe: 0x4104E0 — one step of 0.005 off the share of the spin for each impulse.
  expect(body.share).toBeCloseTo(share - 0.005, 6)
})

test('#1581 R3 a piece struck off its middle moves less and turns by its share', { tag: '@nodata' }, () => {
  // exe: movement/prop-contact.md § Worked numbers — debris, a cube of 128, awake and
  // still, struck on top by a shell of pair 0.5 / 0.5 at 60: what the exe's own 0x40F180
  // gave, which 0x413160 gives to the last bit.
  for (const [off, debris, shell, spin] of [
    [0, 36.0, 24.0, 0],
    [20, 25.7, 34.3, 0.037],
    [60, 7.8, 52.2, 0.034]
  ] as const) {
    const body = wakeProp({ x: 0, y: 0, z: 0, turn: NO_TURN }, [64, 64, 64])
    const one = field(building())
    const shot = one.let(GRENADE, { x: 0, y: 60, z: 0 })
    const touch = { normal: { x: 0, y: -1, z: 0 }, lever: { x: off, y: 36, z: 0 } }
    // e 0.5 x 0.4, mu 0.5 x 0.6.
    giveProp(shot, touch, { point: { x: off, y: -64, z: 0 }, box: propBoxAt(body, body.half) }, { friction: 0.3, restitution: 0.2 }, body, PROJECTILE)
    expect(Math.abs(body.velocity.y - debris), `${off} off, the debris`).toBeLessThanOrEqual(0.051)
    expect(Math.abs(perFrame(shot).y - shell), `${off} off, the shell`).toBeLessThanOrEqual(0.051)
    expect(Math.hypot(body.spin.x, body.spin.y, body.spin.z), `${off} off, its spin`).toBeCloseTo(spin, 3)
  }
})

test('#1581 R3 WHEN it meets a crate coming down THEN the crate loses its canopy and is pushed, half as much', { tag: '@nodata' }, () => {
  const one = field(STANDING[2][1]())
  const { engine, heard } = one
  engine.airDrops.send(THING, -96, 2560)
  for (let i = 0; i < 20; i++) engine.airDrops.update(FRAME_SECONDS)
  const fall = engine.airDrops.live()[0].drop.vy * FRAME_SECONDS
  expect(fall).toBeGreaterThan(0)
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  // exe: 0x4665B1..0x466649 — the canopy gone, the puff and the thud, and gravity on.
  expect(heard.filter(({ kind }) => kind === 'crateCut' || kind === 'crateThud')).toHaveLength(2)
  expect(engine.airDrops.falling()).toBe(0)
  const [crate] = engine.wokenCrates.live()
  // exe: 0x4131F4..0x413983 — e 0.79980 x 0.1 (0x46445C..0x46448E), masses 30 and 60
  // (0x46438B): 1.07998 x 60 x 2/3 = 43.199 off the grenade, half that into the crate.
  expect(crate.body.velocity.z).toBeCloseTo(21.6, 2)
  expect(perFrame(shot).z).toBeCloseTo(16.801, 2)
  // What the crate's fall rubs off on the grenade comes off the crate, by the masses.
  const rubbed = perFrame(shot).y - 10
  expect(rubbed).toBeGreaterThan(0)
  expect(crate.body.velocity.y).toBeCloseTo(fall - rubbed / 2, 6)
  // …and it goes on down with the push in it, to lie further off.
  const { z } = crate.body
  for (let i = 0; i < 200 && engine.wokenCrates.awake() > 0; i++) engine.wokenCrates.update(FRAME_SECONDS)
  expect(engine.wokenCrates.awake()).toBe(0)
  expect(one.box().centre.z).toBeGreaterThan(z + 200)
})

test('#1581 R3 WHEN it meets a vehicle in the air THEN both take the push, the vehicle in its travel alone', { tag: '@nodata' }, () => {
  const one = field(STANDING[1][1]())
  const tank = one.engine.indoors.all()[0]
  const flight: HullFlight = startHullFlight(colliderPose(tank))
  flight.velocity = { x: 0, y: 0, z: -20 }
  tank.flight = flight
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  // exe: 0x413A44..0x413FEB — closing at 80, e 0.79980 x 0.4 (0x499AD7..0x499AF4), both
  // masses 30: each takes 1.31992 x 80 / 2 = 52.797.
  expect(flight.velocity.z).toBeCloseTo(32.797, 3)
  expect(perFrame(shot).z).toBeCloseTo(7.203, 3)
  expect(flight.spin).toBe(0)
})

// ── R3, a thing that has been moving: the collision world has its box between the last two
// of its frames, the body a part of a frame ahead ────────────────────────────

/** The engine's steps to let it move: three ways a touch can fall in the exe's frame. */
const PHASES = [36, 37, 38] as const

for (const steps of PHASES) {
  test(`#1581 R3 WHEN a piece has fallen for ${steps} of the engine's steps THEN a grenade on the middle of its side pushes it by what its box tells`, { tag: '@nodata' }, () => {
    const one = field(record(THING, 0, 6000, 0, { name: WALL }))
    const body = one.engine.woken.wake(THING)
    if (body === null) throw new Error('the piece did not wake')
    for (let i = 0; i < steps; i++) one.engine.woken.update(STEP_SECONDS)
    expect(body.velocity.y).toBeGreaterThan(100)
    const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
    frame(one)
    // exe: 0x4132C0..0x41330B — the lever from the middle of the box touched, so on the
    // middle of a side none of the push goes into a turn: 39.598, as for one standing still.
    expect(body.velocity.z).toBeCloseTo(39.598, 3)
    expect(perFrame(shot).z).toBeCloseTo(20.402, 3)
  })
}

const pickup = (name: string, up = 3000): MapObject =>
  record(THING, 0, up, 0, { name, type: name.startsWith('CRATE') ? 67 : 393, box: { x: 192, y: 192, z: 192 } })

for (const name of ['CRATE1', 'CRATE2', 'DRUM']) {
  for (const steps of PHASES) {
    test(`#1581 R3 WHEN a grenade meets a ${name} thrown ${steps} of the engine's steps ago THEN the two share the push`, { tag: '@nodata' }, () => {
      const one = field(pickup(name))
      const { wokenCrates } = one.engine
      wokenCrates.push(THING, { vx: 0, vy: 0, vz: 0 })
      for (let i = 0; i < steps; i++) wokenCrates.update(STEP_SECONDS)
      const [{ body }] = wokenCrates.live()
      expect(body.velocity.y).toBeGreaterThan(100)
      const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
      frame(one)
      // exe: 0x4131F4..0x413983 — as off a crate that loses its canopy, above.
      expect(body.velocity.z).toBeCloseTo(21.6, 2)
      expect(perFrame(shot).z).toBeCloseTo(16.801, 2)
    })
  }
}

test('#1581 R3 WHEN a grenade meets a promotion point in the air, turned as it spins, THEN what one loses the other has', { tag: '@nodata' }, () => {
  const one = field(pickup('PROPOINT'))
  const { wokenCrates } = one.engine
  wokenCrates.push(THING, { vx: 0, vy: 0, vz: 0 })
  for (let i = 0; i < PHASES[1]; i++) wokenCrates.update(STEP_SECONDS)
  // Its side is not square to the grenade's way, so some of the push goes into the turns.
  expect(Math.abs(one.box().axes[0].z)).toBeGreaterThan(0.01)
  const [{ body }] = wokenCrates.live()
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  expect(body.velocity.z).toBeGreaterThan(10)
  // exe: 0x41396F, 0x413983 — the one impulse, over 30 and over 60 (0x46438B).
  expect(60 * body.velocity.z).toBeCloseTo(30 * (60 - perFrame(shot).z), 6)
})

test('#1581 R3 WHEN a grenade meets a drum under its parachute THEN the canopy goes and the drum is pushed', { tag: '@nodata' }, () => {
  const one = field(pickup('DRUM', 96))
  const { engine, heard } = one
  // Off the collision world until it lands, as a handover sends one.
  engine.scenery.obstacles.remove(THING)
  engine.airDrops.send(THING, -96, 2560)
  for (let i = 0; i < 20; i++) engine.airDrops.update(FRAME_SECONDS)
  const shot = one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  // exe: 0x4665B1..0x466649 for any toucher; 0x4131F4..0x413983.
  expect(heard.filter(({ kind }) => kind === 'crateCut' || kind === 'crateThud')).toHaveLength(2)
  expect(engine.airDrops.falling()).toBe(0)
  expect(engine.wokenCrates.live()[0].body.velocity.z).toBeCloseTo(21.6, 2)
  expect(perFrame(shot).z).toBeCloseTo(16.801, 2)
  // …and in the air again a frame later it is met as well.
  engine.wokenCrates.update(FRAME_SECONDS)
  const second = one.let(GRENADE, { x: 0, y: 0, z: 100 })
  frame(one)
  expect(perFrame(second).z).toBeLessThan(60)
})

test("#1581 R3 WHEN a grenade touches a wreck's crate THEN blasts find it from then on", { tag: '@nodata' }, () => {
  const one = field(pickup('CRATE1'))
  const { wokenCrates } = one.engine
  const found = (): boolean => wokenCrates.swept().some(({ id }) => id === THING)
  wokenCrates.drop(THING)
  for (let i = 0; i < PHASES[0]; i++) wokenCrates.update(STEP_SECONDS)
  expect(found()).toBe(false)
  one.let(GRENADE, { x: 0, y: 0, z: 60 })
  frame(one)
  // exe: 0x466530 — the head of the contact slot, whatever touched it.
  expect(found()).toBe(true)
})

// ── R3, the piece's own side of the touch ───────────────────────────────────

/** A loose piece awake for `updates` of its frames, held still in the air. */
const awakeFor = (updates: number, name: string, health: number): { one: Field; body: PropBody; health(): number | null } => {
  const one = field(record(THING, 0, 600, 0, { name }, health))
  const { woken, targets } = one.engine
  const body = woken.wake(THING)
  if (body === null) throw new Error('the piece did not wake')
  const { y } = body
  for (let i = 0; i < updates; i++) {
    body.velocity = { x: 0, y: 0, z: 0 }
    body.y = y
    woken.update(FRAME_SECONDS)
  }
  body.velocity = { x: 0, y: 0, z: 0 }
  one.heard.length = 0
  return { one, body, health: () => targets.find(({ id }) => id === THING)?.health ?? null }
}
const thuds = ({ heard }: Field): number[] => heard.flatMap((event) => (event.kind === 'pieceThudded' ? [event.volume] : []))

test('#1581 R3 WHEN a grenade touches a loose piece THEN it thuds at the speed the two met at and pays an eighth of a point', { tag: '@nodata' }, () => {
  const { one, body, health } = awakeFor(10, WALL, 60)
  body.velocity = { x: 0, y: 0, z: -40 }
  one.let(GRENADE, { x: 0, y: 0, z: 35 })
  frame(one)
  // exe: 0x48EE4F..0x48EE9A — a tenth of the 75 they closed at, before the answer
  // (0x407A6C); 0x48EF12..0x48EF1E — 0x10 of 128.
  expect(thuds(one)).toEqual([7])
  expect(health()).toBe(59.875)
})

test('#1581 R3 WHEN it touches one at 10 a frame or less THEN the piece pays and is not heard', { tag: '@nodata' }, () => {
  const { one, health } = awakeFor(10, WALL, 60)
  one.let(GRENADE, { x: 0, y: 0, z: 10 }, 5)
  frame(one)
  // exe: 0x48EE4F.
  expect(thuds(one)).toEqual([])
  expect(health()).toBe(59.875)
})

test('#1581 R3 WHEN the two touch and are not closing THEN the piece pays all the same', { tag: '@nodata' }, () => {
  const { one, body, health } = awakeFor(10, WALL, 60)
  body.velocity = { x: 0, y: 0, z: 40 }
  one.let(GRENADE, { x: 0, y: 0, z: 20 })
  frame(one)
  // exe: 0x4078AF — the contact is queued whenever the shapes meet.
  expect(body.velocity.z).toBe(40)
  expect(health()).toBe(59.875)
})

for (const name of [WALL, 'DUMMY']) {
  test(`#1581 R3 WHEN a grenade touches a loose ${name} of one point THEN it breaks`, { tag: '@nodata' }, () => {
    const { one, health } = awakeFor(10, name, 1)
    one.let(GRENADE, { x: 0, y: 0, z: 60 })
    frame(one)
    one.engine.woken.update(FRAME_SECONDS)
    // exe: 0x48DB23 — 0x7F or less left is none.
    expect(thuds(one)).toEqual([6])
    expect(one.heard.filter(({ kind }) => kind === 'broke')).toHaveLength(1)
    expect(health()).toBeNull()
  })
}

test('#1581 R3 WHEN the piece has been awake for over 100 frames THEN the touch takes all it has', { tag: '@nodata' }, () => {
  for (const [updates, left] of [
    [100, 59.875],
    [101, null]
  ] as const) {
    const { one, health } = awakeFor(updates, WALL, 60)
    one.let(GRENADE, { x: 0, y: 0, z: 60 })
    frame(one)
    one.engine.woken.update(FRAME_SECONDS)
    // exe: 0x48EF20..0x48EF32.
    expect(health(), `${updates} frames`).toBe(left)
  }
})
