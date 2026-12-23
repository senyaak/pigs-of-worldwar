// PHASE 002 (domain) — a thrown lob bounces off a PIG with its own pair, does not
// burst there and does the pig nothing (#855).
//
// Read in `weapons/fire/lob-pig-touch.md` (the disasm repo): the pair test 0x404200
// of a sphere of 64 and the pig's box, the physics' answer 0x4139B0 → 0x414010, and
// the two contact handlers, 0x4381F0 and `Pig::OnHit` 0x477390, neither of which has
// an arm for one of these. Speeds are the exe's units a frame.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import type { Bounciness, Velocity } from '../src/lib/game/ballistics'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { BOMBLET } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { DropLift } from '../src/lib/game/parachute'
import type { Point } from '../src/lib/game/pose'
import { terrain, terrainBlocks } from './fixture'
import { heldRig } from './launchHoldFixture'

const GRENADE = 19
const HE = 21
const ROLLER = 22

/** The sphere's middle over a lob's place: 63 (lib/game/lobFlight.ts, `lobLift`). */
const LIFT = 63
/** The battle's step is finer than the exe's frame, so a frame is flown in pieces;
 * what is counted a frame is counted once however many. */
const PIECES = 4
/** Halfway up the pig. */
const MIDDLE = -160
/** Half its box, and the lob's sphere (exe: 0x466F19, 0x4322AE). */
const SIDE = 80
const RADIUS = 64

interface Range {
  lobs: Lobs
  pigs: Pig[]
  heard: BattleEvent[]
  /** A lob whose MIDDLE is at `at`, going at `velocity`. */
  let(skill: number, at: Point, velocity: Velocity): Lobbed
  /** `frames` of the exe's, each in `PIECES`. */
  run(frames: number): void
}

/** Flat ground at 0 and pigs standing on it, the first at the origin. */
function range(at: Point[] = [{ x: 0, y: 0, z: 0 }], hand: Point = { x: 0, y: 0, z: 0 }): Range {
  const heard: BattleEvent[] = []
  const game = new Game({
    players: [{ name: 'A', pigNames: at.map((_, i) => `a${i}`) }],
    spawns: at.map((one) => ({ ...one, body: { footOffset: 100 } }))
  })
  const { pigs } = game.players[0]
  const held = heldRig()
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ ...hand }) },
      random: () => 0,
      holds: held.holds
    },
    (event) => heard.push(event)
  )
  return {
    lobs,
    pigs,
    heard,
    let(skill, middle, velocity) {
      const shot = lobs.drop(skill, { ...middle, y: middle.y + LIFT }, 0, 0, 0)
      if (shot === null) throw new Error(`no lob of skill ${skill}`)
      return send(shot, velocity)
    },
    run(frames) {
      for (let frame = 0; frame < frames; frame++) {
        held.step(() => {
          for (let i = 0; i < PIECES; i++) lobs.update(FRAME_SECONDS / PIECES)
        })
      }
    }
  }
}

const send = (shot: Lobbed, { x, y, z }: Velocity): Lobbed =>
  Object.assign(shot, { vx: fromExeSpeed(x), vy: fromExeSpeed(y), vz: fromExeSpeed(z) })

const perFrame = ({ vx, vy, vz }: Lobbed): Velocity => ({
  x: vx * FRAME_SECONDS,
  y: vy * FRAME_SECONDS,
  z: vz * FRAME_SECONDS
})

// ── R1 ──────────────────────────────────────────────────────────────────────

test('#855 R1 WHEN a lob comes at a pig THEN it touches 144 out from a side, 177 at a corner, 384 over the ground', { tag: '@nodata' }, () => {
  const diagonal = Math.SQRT1_2
  const ways: { what: string; way: Velocity; from: (reach: number) => Point; reach: number }[] = [
    // exe: 0x404200 — 80 + 64 (weapons/fire/lob-pig-touch.md § The touch).
    { what: 'a side', way: { x: 0, y: 0, z: 1 }, from: (r) => ({ x: 0, y: MIDDLE, z: -r }), reach: 144 },
    // exe: 0x404200 — rounded there: 80·√2 + 64.
    {
      what: 'a corner',
      way: { x: diagonal, y: 0, z: diagonal },
      from: (r) => ({ x: -r * diagonal, y: MIDDLE, z: -r * diagonal }),
      reach: 177.13
    },
    // exe: 0x404200 — 320 + 64.
    { what: 'the head', way: { x: 0, y: 1, z: 0 }, from: (r) => ({ x: 0, y: -r, z: 0 }), reach: 384 }
  ]
  for (const { what, way, from, reach } of ways) {
    for (const [off, met] of [
      [-0.1, true],
      [0.1, false]
    ] as const) {
      const one = range()
      // One unit a frame, so the frame's end is where it is tested.
      const shot = one.let(GRENADE, from(reach + off + 1), way)
      one.run(1)
      const now = perFrame(shot)
      // A frame of gravity, 10, is in it by then.
      const along = now.x * way.x + (now.y - 10) * way.y + now.z * way.z
      if (met) expect(along, `${what}, ${off} in`).toBeLessThan(0)
      else expect(along, `${what}, ${off} out`).toBeCloseTo(1, 6)
    }
  }
})

// ── R2 ──────────────────────────────────────────────────────────────────────

/** Every kind that bounces, and its row's pair (exe: the rows 0x4C2030 + 40·kind,
 * friction +0x20 and restitution +0x22, over 4096). */
const BOUNCERS: { what: string; skill: number; pair: readonly [number, number] }[] = [
  { what: 'a GRENADE', skill: GRENADE, pair: [1228, 3276] },
  { what: 'a CLUSTER', skill: 20, pair: [1228, 3276] },
  { what: 'an HE GRENADE', skill: HE, pair: [2048, 3276] },
  { what: 'a ROLLER', skill: ROLLER, pair: [4, 4] },
  { what: 'a FREEZE GAS', skill: 24, pair: [2048, 3276] },
  { what: 'a MADNESS GAS', skill: 25, pair: [2048, 3276] },
  { what: 'a POISON GAS', skill: 26, pair: [2048, 3276] },
  { what: 'a SUPER GRENADE', skill: 27, pair: [1228, 3276] },
  { what: "the launcher's grenade", skill: 30, pair: [2048, 3276] },
  { what: 'a MEDICINE BALL', skill: 33, pair: [2048, 3276] },
  { what: "the CLUSTER's bomblet", skill: BOMBLET, pair: [1638, 3276] }
]

for (const { what, skill, pair } of BOUNCERS) {
  test(`#855 R2 WHEN ${what} touches a pig THEN it comes off with its own pair twice over, and nothing else happens`, { tag: '@nodata' }, () => {
    const one = range()
    const [pig] = one.pigs
    const health = pig.health
    // 20 a frame into the side and 100 along it: 10 short of the touch.
    const shot = one.let(skill, { x: 0, y: MIDDLE, z: -(SIDE + RADIUS + 10) }, { x: 100, y: 0, z: 20 })
    const { fuse } = shot
    one.run(1)
    // exe: 0x414010 through 0x4139B0 — a pig on its feet is a wall of the lob's own
    // pair: 0.09 and 0.64 for the GRENADE, 0.25 and 0.64 for the HE.
    const [mu, e] = pair.map((half) => (half / 4096) ** 2)
    const now = perFrame(shot)
    expect(now.z).toBeCloseTo(-e * 20, 6)
    // The friction is μ·J over the mass, far under what would stop the slip (0x410F70).
    expect(now.x).toBeCloseTo(100 - mu * (1 + e) * 20, 6)
    // exe: 0x4382D6 → 0x438462, 0x478710 — no burst, no damage, no push, no click.
    expect(one.lobs.all()).toEqual([shot])
    expect(one.heard).toEqual([])
    expect(pig.health).toBe(health)
    expect(pig.position).toEqual({ x: 0, y: 0, z: 0 })
    // …and the fuse runs on.
    expect(shot.fuse).toBeCloseTo(fuse - FRAME_SECONDS, 9)
  })
}

test('#855 R2 the numbers the issue names: e 0.64, mu 0.09 for the GRENADE and 0.25 for the HE', { tag: '@nodata' }, () => {
  // exe: weapons/fire/lob-pig-touch.md § The pair, 0x414209..0x41422C.
  for (const [skill, mu] of [
    [GRENADE, 0.09],
    [HE, 0.25]
  ] as const) {
    const one = range()
    const shot = one.let(skill, { x: 0, y: MIDDLE, z: -(SIDE + RADIUS + 10) }, { x: 100, y: 0, z: 20 })
    one.run(1)
    const now = perFrame(shot)
    expect(-now.z / 20).toBeCloseTo(0.64, 2)
    expect((100 - now.x) / (20 - now.z)).toBeCloseTo(mu, 2)
  }
})

test('#855 R2 WHEN a grenade rolls into a pig THEN it rolls back off it', { tag: '@nodata' }, () => {
  const one = range()
  const shot = one.let(GRENADE, { x: 0, y: -LIFT, z: -600 }, { x: 0, y: 0, z: 40 })
  let nearest = -Infinity
  for (let frame = 0; frame < 60; frame++) {
    one.run(1)
    nearest = Math.max(nearest, shot.z)
  }
  // exe: 0x404200 — 144 from the pig's middle, and a frame's travel at the most past it.
  expect(nearest).toBeGreaterThan(-(144 + 40))
  expect(nearest).toBeLessThan(-144 + 40)
  expect(shot.vz).toBeLessThan(0)
  expect(shot.z).toBeLessThan(-200)
})

test('#855 R2 WHEN a grenade falls on a pig THEN it bounces up off its head', { tag: '@nodata' }, () => {
  const one = range()
  const shot = one.let(GRENADE, { x: 0, y: -(384 + 5), z: 0 }, { x: 0, y: 50, z: 0 })
  one.run(1)
  // exe: 0x414010 — 0.64 of the 50 back up, and the frame's gravity after it.
  expect(perFrame(shot).y).toBeCloseTo(-((3276 / 4096) ** 2) * 50 + 10, 6)
})

test('#855 R2 WHEN the fuse of one that bounced runs out THEN it bursts then, and only then', { tag: '@nodata' }, () => {
  const one = range()
  const shot = one.let(GRENADE, { x: 0, y: MIDDLE, z: -300 }, { x: 0, y: 0, z: 60 })
  shot.fuse = 20 * FRAME_SECONDS
  one.run(19)
  expect(one.heard.some((event) => event.kind === 'blasted')).toBe(false)
  one.run(1)
  // exe: 0x4381F0 leaves the count alone.
  expect(one.heard.some((event) => event.kind === 'blasted')).toBe(true)
})

// ── R4 ──────────────────────────────────────────────────────────────────────

/** The thrower at the origin, its hand in the middle of its body: a lob that stands
 * still there. The throw's own velocity is written over. */
function thrown(): { one: Range; shot: Lobbed } {
  const one = range([{ x: 0, y: 0, z: 0 }], { x: 0, y: MIDDLE + LIFT, z: 0 })
  const [pig] = one.pigs
  pig.holding = GRENADE
  expect(one.lobs.throwOne(pig, 0, 0)).toBe(true)
  return { one, shot: one.lobs.all()[0] }
}

/** Put the lob a unit into its thrower's side, going in at 20, and step one frame:
 * whether it came off. */
const comesOff = (one: Range, shot: Lobbed): boolean => {
  Object.assign(shot, { x: 0, y: MIDDLE + LIFT, z: -(SIDE + RADIUS + 10) })
  send(shot, { x: 0, y: 0, z: 20 })
  one.run(1)
  return shot.vz < 0
}

test('#855 R4 WHEN it is thrown THEN ten frames pass its thrower and the eleventh does not', { tag: '@nodata' }, () => {
  for (let frame = 1; frame <= 12; frame++) {
    const { one, shot } = thrown()
    for (let past = 1; past < frame; past++) {
      // Out of reach of anything while the count runs.
      Object.assign(shot, { x: 5000, y: -5000, z: 5000 })
      one.run(1)
    }
    // exe: 0x47B1CD writes 0x0A, 0x47B1DB takes the body out; the pig's update counts
    // it down after the step (0x46D17F..0x46D19A).
    expect(comesOff(one, shot), `frame ${frame}`).toBe(frame > 10)
  }
})

test('#855 R4 WHEN it touches something first THEN its thrower is back from the next frame', { tag: '@nodata' }, () => {
  // exe: 0x43828C..0x4382A0 an object; 0x437869..0x43787D the ground.
  const other = { x: 2000, y: 0, z: 0 }
  const touches: [string, Point, Velocity][] = [
    ['a pig', { x: 2000, y: MIDDLE, z: -(SIDE + RADIUS + 10) }, { x: 0, y: 0, z: 20 }],
    ['the ground', { x: -2000, y: -LIFT, z: 0 }, { x: 0, y: 10, z: 0 }]
  ]
  for (const [what, at, velocity] of touches) {
    const { one, shot } = thrown()
    one.pigs.push({ ...range([other]).pigs[0], id: 99 })
    expect(comesOff(one, shot), `${what}: before`).toBe(false)
    Object.assign(shot, { ...at, y: at.y + LIFT })
    send(shot, velocity)
    one.run(1)
    expect(comesOff(one, shot), what).toBe(true)
  }
})

test("#855 R4 a burst's bomblet and one let go by nobody have no hold: they meet any pig at once", { tag: '@nodata' }, () => {
  const one = range()
  const [pig] = one.pigs
  // exe: weapons/fire/lob-pig-touch.md — only a fire arm writes the count.
  const child = one.let(BOMBLET, { x: 0, y: MIDDLE, z: 0 }, { x: 0, y: 0, z: 0 })
  child.owner = pig.id
  expect(comesOff(one, child)).toBe(true)
})

// ── R3: the running battle ──────────────────────────────────────────────────

interface Battle {
  engine: Engine
  pig: Pig
  heard: BattleEvent[]
  step(frames: number): void
}

function battle(drop: boolean): Battle {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['a'] }, { name: 'B', pigNames: ['b'] }],
    spawns: [{ x: 9000, z: 9000 }, { x: 1000, z: 1000, ...(drop ? { drop: DropLift.Pass } : {}) }]
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: drop
    },
    bus,
    seed: 7,
    onChanged: () => {},
    query: terrain(() => 0),
    pose: { boneToWorld: () => ({ x: 0, y: 0, z: 0 }) }
  })
  const pig = game.players[1].pigs[0]
  return {
    engine,
    pig,
    heard,
    step(frames) {
      for (let i = 0; i < frames; i++) engine.update(STEP_SECONDS)
    }
  }
}

/** One frame of the lobs alone: the pig's own frame has a drag of its own. */
const flyLobs = ({ engine }: Battle): void => {
  for (let i = 0; i < PIECES; i++) engine.grenades.update(FRAME_SECONDS / PIECES)
}

/** A grenade at the pig's middle height, `off` short of its side, going in at `speed`. */
/** The pig's own pair as its touches have left it: `[body+0x58]`, `[body+0x5C]`. */
const pairOf = ({ engine, pig }: Battle): Bounciness => {
  const met = engine.battle.pigMetByLob(pig, false)
  if (met === null || met.awake === null) throw new Error('the pig is not in the air')
  return met.awake.material()
}

const at = ({ engine, pig }: Battle, off: number, speed: number, down = 0): Lobbed => {
  const { x, y, z } = pig.position
  const shot = engine.grenades.drop(GRENADE, { x, y: y + MIDDLE + LIFT, z: z - SIDE - RADIUS - off }, 0, 0, 0)
  if (shot === null) throw new Error('no grenade')
  return send(shot, { x: 0, y: down, z: speed })
}

test('#855 R3 WHEN it touches a pig under a canopy THEN the canopy is lost, it bounces, and the pig is shoved a little', { tag: '@nodata' }, () => {
  const one = battle(true)
  for (let i = 0; i < 2000 && one.pig.position.y < -1500; i++) one.step(1)
  const health = one.pig.health
  const shot = at(one, 5, 60)
  flyLobs(one)
  // exe: 0x47788A..0x477893.
  expect(one.heard.filter((event) => event.kind === 'dropCut')).toHaveLength(1)
  // exe: 0x413A44..0x413FEB — both weigh 30 and the pig's pair is the fresh one, so
  // the pig is off with what the grenade lost, and less than the grenade came with.
  const push = one.engine.battle.motion(one.pig)
  expect(push.vz).toBeGreaterThan(0)
  expect(push.vz + shot.vz).toBeCloseTo(fromExeSpeed(60), 3)
  expect(push.vz).toBeLessThan(fromExeSpeed(60))
  // exe: 0x4776B4 → 0x47788A — the canopy's arm is the touch's only one: the pair a
  // FLYING pig's touch steps is as it was.
  const fresh = pairOf(one)
  expect(fresh.friction).toBeCloseTo(0.25, 3)
  // The first out of the way, so that the second's is the one touch.
  shot.x += 5000
  at(one, 5, 60)
  flyLobs(one)
  // exe: 0x477718..0x47777A — the next touch meets a thrown pig: +0x15E and −0x199.
  expect(pairOf(one).friction).toBeCloseTo(fresh.friction + 0x15e / 4096, 6)
  expect(pairOf(one).restitution).toBeCloseTo(fresh.restitution - 0x199 / 4096, 6)
  expect(one.engine.grenades.all()).toContain(shot)
  expect(one.pig.health).toBe(health)
})

test('#855 R3 WHEN it touches a pig thrown by a blast THEN both take the push and the pig is not hurt, however fast it came', { tag: '@nodata' }, () => {
  const one = battle(false)
  one.step(1)
  const { health } = one.pig
  one.pig.position = { ...one.pig.position, y: -2000 }
  one.engine.battle.fling(one.pig, { vx: 0, vy: 0, vz: 0 }, true)
  one.step(1)
  const before = one.engine.battle.motion(one.pig)
  // Over the 250 a frame a slam is charged at.
  const shot = at(one, 5, 280)
  const came = shot.vz
  const own = pairOf(one)
  flyLobs(one)
  const after = one.engine.battle.motion(one.pig)
  const stepped = pairOf(one)
  // exe: 0x4122E0 — the pig's velocity takes the impulse over its own 30.
  expect(after.vz - before.vz).toBeCloseTo(came - shot.vz, 3)
  expect(after.vz).toBeGreaterThan(0)
  expect(stepped.friction).toBeCloseTo(own.friction + 0x15e / 4096, 6)
  // exe: 0x4776EF — the fall damage is passed over for a projectile.
  expect(one.pig.health).toBe(health)
  expect(one.heard.some((event) => event.kind === 'hurt')).toBe(false)
})

test('#855 R3 WHEN a pig stands on its feet THEN the touch does not move it', { tag: '@nodata' }, () => {
  const one = battle(false)
  one.step(1)
  const where = { ...one.pig.position }
  const shot = at(one, 5, 60)
  one.step(1)
  // exe: 0x4139B0 — asleep, `[+0x84]` 0: a wall.
  expect(shot.vz * FRAME_SECONDS).toBeCloseTo(-((3276 / 4096) ** 2) * 60, 4)
  one.step(3)
  expect(one.pig.position).toEqual(where)
  expect(one.engine.battle.aloft(one.pig)).toBe(false)
})
