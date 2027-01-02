// PHASE 002 (domain) — a blast wakes and throws a pickup with no canopy, and a crate
// the battle makes is born at a pig's body centre (#1075). Pure, no Electron, no
// installation: a whole headless engine over ground built to order.
//
// `[exe]` `weapons/fire/phantom-sweep.md` (who the sweep wakes and what it adds),
// `objects/pickup-height.md` (where a pickup is born, and how a woken one lands),
// `damage/remains.md` (what a land death spills, and its own blast),
// `movement/physics.md` (the step, the rest rule). lib/game/wokenCrates.ts,
// lib/game/scenery.ts; whom the sweep pushes, alone, is unit/sweptPickups.spec.ts.

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { solidsOf } from '../src/lib/game/aiGround'
import { NO_BODY } from '../src/lib/game/body'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { BREAK_EFFECT } from '../src/lib/game/effects'
import { die } from '../src/lib/game/health'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { ObstacleField, orientedOf } from '../src/lib/game/obstacles'
import type { Vec } from '../src/lib/game/orientedBox'
import { DropLift } from '../src/lib/game/parachute'
import { pigBoxOn } from '../src/lib/game/pigBox'
import type { Point } from '../src/lib/game/pose'
import { stepProp, wakeProp } from '../src/lib/game/propBody'
import type { NearBody } from '../src/lib/game/propBody'
import { SKILL } from '../src/lib/game/skills'
import { PICKUP_MAKE } from '../src/lib/game/wokenCrates'
import { createWaterMemo } from '../src/lib/game/pathgrid'
import { terrain, terrainBlocks } from './fixture'

/** One exe frame. */
const FRAME = 1 / 25

/** A CRATE1's half-height, and so its centre's height over the ground it stands on:
 * the constructor's 0xC0 halved (0x4643AF, `objects/pickup-box.md`). */
const HALF = 96
/** A pickup's mass: 0x3C (0x46438B, `movement/body-mass.md`). */
const MASS = 60

/** A record as a map stores it: `box` in the file's order (z, y, x), counts of 64. */
const record = (
  name: string,
  id: number,
  { type, x = 0, y = 0, z = 0, box }: { type: number; x?: number; y?: number; z?: number; box: [number, number, number] },
  weapon: number | null = null
): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  ;[fields[0], fields[1], fields[2], fields[3], fields[7]] = [x, y, z, id, type]
  ;[fields[8], fields[9], fields[10]] = box
  if (weapon !== null) {
    fields[14] = 19
    fields[15] = weapon << 8
    fields[16] = 2
  }
  return objectFromFields(name, fields)
}

/** A weapon crate standing on flat ground at 0. */
const crateAt = (id: number, x: number, z: number): MapObject =>
  record('CRATE1', id, { type: 67, x, y: HALF, z, box: [4, 3, 3] }, 1)

const CRATE = 40

interface Field {
  engine: Engine
  events: BattleEvent[]
  game: Game
  /** Steps until `done`, `most` seconds at the longest. */
  until(done: () => boolean, most?: number): void
}

const FLAT: Parameters<typeof terrain>[0] = () => 0

/** Two sides far from the middle of the map, over flat ground at 0 unless `shape`
 * says how high it is, up-positive; ABLE comes down under a canopy given a `drop`. */
const field = (objects: MapObject[], tile: Parameters<typeof terrain>[1] = () => ({}), shape = FLAT, drop?: DropLift): Field => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [
      { x: 9000, z: 9000, body: NO_BODY, drop },
      { x: 10000, z: 9000, body: NO_BODY },
      { x: 9000, z: -9000, body: NO_BODY },
      { x: 10000, z: -9000, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(shape, tile), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: drop !== undefined },
    bus,
    onChanged: () => {},
    query: terrain(shape, tile)
  })
  engine.update(STEP_SECONDS)
  const until = (done: () => boolean, most = 12): void => {
    for (let step = 0; step * STEP_SECONDS < most; step++) {
      if (done()) return
      engine.update(STEP_SECONDS)
    }
    expect(done(), `it came within ${most} seconds`).toBe(true)
  }
  return { engine, events, game, until }
}

type Blasted = Extract<BattleEvent, { kind: 'blasted' }>
const blasts = (events: BattleEvent[]): Blasted[] => events.flatMap((one) => (one.kind === 'blasted' ? [one] : []))

/** Where the pickup is, as everything that asks is told. */
const placeOf = ({ engine }: Field, id: number): Point => {
  const at = engine.scenery.at(id)
  if (at === null) throw new Error(`pickup ${id} is nowhere`)
  return at
}

/**
 * The speed a blast gives a pickup at rest, units a frame, Y-down.
 *
 * exe: 0x40A500 — M = F·(1 − 3d/4R), along the bearing across, and up by 2M whatever
 * the bearing (0x40A82A..0x40A83A), all over its mass (`weapons/fire/phantom-sweep.md`
 * § The force formula).
 */
const pushOf = (blast: Blasted, centre: Point): Vec => {
  const { force, radius } = blast
  const off = { x: centre.x - blast.at.x, y: centre.y - blast.at.y, z: centre.z - blast.at.z }
  const d = Math.hypot(off.x, off.y, off.z)
  const m = ((force ?? 0) * (1 - (3 * d) / (4 * radius))) / MASS
  return { x: (off.x / d) * m, y: -2 * m, z: (off.z / d) * m }
}

/**
 * Where a crate thrown at `v` from `at` comes down on flat ground at 0, and how high it got.
 *
 * exe: 0x410DE0 — each frame the speed loses a 128th, the body moves by it, then
 * gravity, 10 (`movement/physics.md`); the first touch of the ground stops it dead
 * (0x466407), so x and z are where that frame left them.
 */
const flightOf = (at: Point, v: Vec): { x: number; z: number; top: number } => {
  let { x, y, z } = at
  let velocity = v
  let top = y
  for (let frame = 0; frame < 1000; frame++) {
    velocity = { x: (velocity.x * 127) / 128, y: (velocity.y * 127) / 128, z: (velocity.z * 127) / 128 }
    x += velocity.x
    y += velocity.y
    z += velocity.z
    velocity.y += 10
    top = Math.min(top, y)
    if (Math.trunc(y + HALF) >= 0 && velocity.y > 0) return { x, z, top }
  }
  throw new Error('it never came down')
}

/** exe: 0x40E875..0x40E8C2 — the step's box test leaves its deepest corner 1 to 2
 * under the ground, and the landing slot writes no position (0x466200). */
const expectOnTheGround = (at: Point): void => {
  expect(at.y + HALF).toBeGreaterThanOrEqual(1)
  expect(at.y + HALF).toBeLessThan(2)
}

/** 577 from the crate at the origin: past the 512 within which a grenade's 30 points are
 * whole (0x48CBA0) and all of a crate's (0x4641EC), so it is thrown and not blown up. */
const PAST_WHOLE = [-480, 320] as const

const grenadeAt = ({ engine }: Field, x: number, z: number): void => {
  expect(engine.grenades.drop(SKILL.GRENADE, { x, y: -40, z }, 0, 0, 0)).not.toBeNull()
}

test('#1075 R1: a blast that reaches a crate with no canopy wakes it and throws it, and it lies where it comes down', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 0, 0)])
  const born = placeOf(one, CRATE)
  expect(born).toEqual({ x: 0, y: -HALF, z: 0 })
  grenadeAt(one, ...PAST_WHOLE)
  one.until(() => blasts(one.events).length > 0)
  const [blast] = blasts(one.events)
  const flight = flightOf(born, pushOf(blast, born))
  // Thrown away from the burst, a good way: the scenario is no accident of rounding.
  expect(flight.x).toBeGreaterThan(200)
  let top = 0
  let last = born
  // Watched to its rest: a second in one place, once it has moved.
  let still = 0
  one.until(() => {
    const now = placeOf(one, CRATE)
    top = Math.min(top, now.y)
    still = now.x === last.x && now.y === last.y && now.z === last.z ? still + 1 : 0
    last = now
    return still > 60
  })
  const rest = placeOf(one, CRATE)
  // exe: 0x40A309 → 0x4A9720 wakes it; 0x40A500 pushes it; 0x410DE0 flies it.
  expect(rest.x).toBeCloseTo(flight.x, 6)
  expect(rest.z).toBeCloseTo(flight.z, 6)
  expect(top).toBeCloseTo(flight.top, 0)
  // exe: 0x466200 — stopped dead on the ground.
  expectOnTheGround(rest)
  // It is the same pickup, there: a pig walking into it takes it…
  const [able] = one.game.players[0].pigs
  able.position.x = rest.x
  able.position.z = rest.z
  expect(one.engine.scenery.collect(able)).not.toBeNull()
  expect(one.events).toContainEqual(expect.objectContaining({ kind: 'collected', pig: able.id }))
})

test('#1075 R2: the blast that throws a crate leaves the one under its canopy beside it', { tag: '@nodata' }, () => {
  const HUNG = 41
  const one = field([crateAt(CRATE, 0, 0), crateAt(HUNG, 0, 400)])
  one.until(() => one.engine.grenades.all().length === 0)
  grenadeAt(one, ...PAST_WHOLE)
  // Its canopy opens 500 up while the fuse burns, and it is still up at the burst.
  one.until(() => {
    const [lob] = one.engine.grenades.all()
    return lob !== undefined && Number.isFinite(lob.fuse) && lob.fuse < 0.2
  })
  one.engine.airDrops.send(HUNG, -HALF, 500)
  one.until(() => blasts(one.events).length > 0)
  const [descent] = one.engine.airDrops.live()
  expect(descent).toMatchObject({ id: HUNG, drop: { chute: true, landed: false } })
  one.until(() => one.events.some((event) => event.kind === 'crateLanded') && one.engine.wokenCrates.awake() === 0)
  // exe: 0x40A2C8 — `[obj+0x89]`, not 0 under a canopy: neither woken nor pushed
  // (0x40A2D5), so it comes down on its own spot.
  expect(placeOf(one, HUNG)).toEqual({ x: 0, y: -HALF, z: 400 })
  // …and 0 on the one with none.
  expect(placeOf(one, CRATE).x).toBeGreaterThan(200)
})

test("#1075 R3: a crate made at a pig hangs with its centre at the pig's, and is taken like any other", { tag: '@nodata' }, () => {
  const one = field([])
  one.engine.scenery.handOut(SKILL.BAZOOKA, 1, { x: 512, y: 0, z: -512 }, 0)
  const [crate] = one.engine.scenery.remaining()
  // exe: 0x4684F7, 0x479878 (damage/remains.md) — the body's centre, 160 over the
  // ground; the box's half-height 96 leaves its bottom 64 over it.
  expect(placeOf(one, crate.id)).toEqual({ x: 512, y: -160, z: -512 })
  expect(crate.body.bottom).toBe(-64)
  // exe: 0x4644C5 → 0x464562 (objects/pickup-height.md § The height) — not woken, so
  // it stays.
  for (let step = 0; step < 120; step++) one.engine.update(STEP_SECONDS)
  expect(placeOf(one, crate.id)).toEqual({ x: 512, y: -160, z: -512 })
  const [able] = one.game.players[0].pigs
  able.position.x = 512
  able.position.z = -512
  expect(one.engine.scenery.collect(able)).toBe(SKILL.BAZOOKA)
})

test("#1075 R4: a corpse's own blast throws the crates it has just spilled", { tag: '@nodata' }, () => {
  const one = field([])
  const [charlie] = one.game.players[1].pigs
  charlie.position.x = 0
  charlie.position.z = 0
  charlie.carrying.push(...[9, 20, SKILL.BAZOOKA, SKILL.TNT].map((skill) => ({ skill, amount: 1, gained: true })))
  die(charlie)
  one.engine.corpses.claim(charlie, null)
  // Marked as the turn-end pass marks it (exe: damage/dying-body.md, 0x49778A).
  one.engine.corpses.mark(charlie)
  one.until(() => one.events.some((event) => event.kind === 'remains'))
  const made = one.events.flatMap((event) => (event.kind === 'crateMade' ? [event] : []))
  // exe: 0x4684A1 — 132 out at bearing 0 and a quarter round, at the body's centre
  // height (0x4684F7), before the blast (0x4688AD).
  expect(made.map((event) => event.at)).toEqual([
    { x: 132, y: -160, z: 0 },
    { x: 0, y: -160, z: 131 },
    { x: -131, y: -160, z: 0 },
    { x: 0, y: -160, z: -131 }
  ])
  // exe: 0x4684DA, 0x46443A..0x46444D (damage/remains.md § Kind 0 only) — each is
  // turned about the vertical by the bearing it lies along: none, a quarter, a half
  // and three quarters. The art is stood on the scene with it.
  const quarters = made.map((event) => (2 * Math.atan2(event.turn.y, event.turn.w)) / (Math.PI / 2))
  expect(quarters.map((turn) => Math.round(turn * 1e6) / 1e6)).toEqual([0, 1, 2, 3])
  for (const { turn } of made) expect([turn.x, turn.z]).toEqual([0, 0])
  // exe: 0x4688AD — id 0x56, range 0x400, force 0xCB2.
  const [blast] = blasts(one.events)
  expect(blast).toMatchObject({ effect: 0x56, radius: 0x400, force: 0xcb2 })
  // The body the blast throws is turned the same, and a blow through its centre does
  // not turn it (0x40A3B1).
  expect(one.engine.wokenCrates.live().map(({ id, body }) => [id, body.turn])).toEqual(made.map(({ id, turn }) => [id, turn]))
  one.until(() => one.engine.snapshot().loose.length === 0)
  for (const [i, { id, at }] of made.entries()) {
    const flight = flightOf(at, pushOf(blast, at))
    const rest = placeOf(one, id)
    expect(Math.hypot(rest.x - at.x, rest.z - at.z)).toBeGreaterThan(500)
    expect(rest.x).toBeCloseTo(flight.x, 6)
    expect(rest.z).toBeCloseTo(flight.z, 6)
    expectOnTheGround(rest)
    // exe: 0x4643AF (objects/pickup-box.md) — 192 along its own x, 256 along its own
    // z: the second and the fourth lie crosswise, to whatever walks into them.
    const lying = one.engine.scenery.remaining().find((crate) => crate.id === id)
    if (lying === undefined) throw new Error(`crate ${id} is not there`)
    const { axes, half } = orientedOf(lying.body)
    const across = axes.reduce((sum, axis, k) => sum + Math.abs(axis.x) * half[k], 0)
    expect(across).toBeCloseTo(i % 2 === 0 ? 96 : 128, 6)
  }
})

/** Wake it with this speed, units a frame, as a sweep's push does. */
const shoved = (one: Field, id: number, vx: number, vy: number, vz: number): void =>
  one.engine.wokenCrates.push(id, { vx, vy, vz })

const restOf = (one: Field, id: number): Point => {
  one.until(() => one.engine.wokenCrates.awake() === 0)
  return placeOf(one, id)
}

test('a pig a thrown crate runs into takes it, whoever\'s turn it is, and one with a full kit does not', { tag: '@nodata' }, () => {
  const thrownAt = (kit: Pig['carrying']): { one: Field; dog: Pig } => {
    const one = field([crateAt(CRATE, 0, 0)])
    const [, dog] = one.game.players[1].pigs
    dog.position.x = 700
    dog.position.z = 0
    dog.carrying.length = 0
    dog.carrying.push(...kit)
    shoved(one, CRATE, 80, -60, 0)
    one.until(() => one.engine.wokenCrates.awake() === 0)
    return { one, dog }
  }
  // exe: 0x466782..0x4668AD (objects/vehicle-touch.md § On the ground) — the ground
  // arm hands it to the pig it met and the crate goes.
  const { one, dog } = thrownAt([])
  expect(one.events).toContainEqual(expect.objectContaining({ kind: 'collected', pig: dog.id }))
  expect(one.engine.scenery.remaining()).toEqual([])
  // exe: 0x466851 — fifteen skills refuse it; the pig is a wall of the crate's own
  // pair to its body (0x40FA42..0x40FA9F, movement/prop-meets-pig.md).
  const full = thrownAt(Array.from({ length: 15 }, (_, i) => ({ skill: 40 + i, amount: 1 })))
  expect(full.one.engine.scenery.remaining().map(({ id }) => id)).toEqual([CRATE])
  expect(placeOf(full.one, CRATE).x).toBeLessThan(700)
})

test('a crate and a pig in the air that cannot take it share the blow, each by its own mass', { tag: '@nodata' }, () => {
  const struck: number[] = []
  const pig: NearBody = {
    box: pigBoxOn({ x: 0, y: 0, z: 0 }),
    building: false,
    awake: {
      velocity: () => ({ x: 0, y: 0, z: 0 }),
      material: () => ({ friction: 0.25, restitution: 0.65 }),
      struck: (velocity) => void struck.push(velocity.y)
    }
  }
  const body = wakeProp({ x: 0, y: -320 - HALF - 40, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, [96, 96, 128], PICKUP_MAKE)
  // exe: 0x410DE0 — 60 a frame down once the step has taken its drag and gravity.
  body.velocity = { x: 0, y: (50 * 128) / 127, z: 0 }
  stepProp(body, [pig], { height: () => 10000, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => 0 })
  // exe: movement/prop-meets-pig.md § The body hit awake — J = (1 + e)·60 / (1/60 + 1/30),
  // e = 0.1 × 0.65 on the pig's first touch: 1278, over 60 and over 30.
  expect(body.velocity.y).toBeCloseTo(60 - 21.3, 6)
  expect(struck).toHaveLength(1)
  expect(struck[0]).toBeCloseTo(42.6, 6)
})

test('a full pig in the air is knocked on by a thrown crate', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 0, 0)])
  const [, dog] = one.game.players[1].pigs
  dog.position.x = 700
  dog.position.z = 0
  dog.carrying.push(...Array.from({ length: 15 }, (_, i) => ({ skill: 40 + i, amount: 1 })))
  // Both up at 60 a frame, so side by side when the crate gets there.
  one.engine.battle.fling(dog, { vx: 0, vy: -60 / FRAME, vz: 0 })
  shoved(one, CRATE, 80, -60, 0)
  one.until(() => one.engine.wokenCrates.awake() === 0)
  // exe: 0x410009 — the pig's velocity takes its half of the impulse; thrown straight
  // up it would come down where it stood.
  one.until(() => dog.position.x > 720)
  // …and the crate, twice as heavy, goes on, but short of where it would have come down.
  const alone = flightOf({ x: 0, y: -HALF, z: 0 }, { x: 80, y: -60, z: 0 })
  expect(placeOf(one, CRATE).x).toBeLessThan(alone.x - HALF)
})

test('#1075 R1: a push ADDS to the speed the crate has, and turns it not at all', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 0, 0)])
  shoved(one, CRATE, 60, -100, 0)
  one.until(() => (one.engine.wokenCrates.live()[0]?.body.y ?? 0) < -500)
  const [{ body }] = one.engine.wokenCrates.live()
  const was = { ...body.velocity }
  shoved(one, CRATE, -20, -50, 30)
  // exe: 0x40A41A..0x40A468 - added to `[body+0x64]`, not written over it; the spin's
  // coin is a pig's alone (0x40A3B1).
  expect(body.velocity).toEqual({ x: was.x - 20, y: was.y - 50, z: was.z + 30 })
  expect(body.spin).toEqual({ x: 0, y: 0, z: 0 })
  expect(one.engine.wokenCrates.awake()).toBe(1)
})

test('a crate thrown into water splashes, sinks and is gone', { tag: '@nodata' }, () => {
  const wetPast = 1024
  const one = field([crateAt(CRATE, 0, 0)], (x) => (x > wetPast ? { type: TILE_WATER | 4 } : {}))
  shoved(one, CRATE, 100, -100, 0)
  one.until(() => one.engine.scenery.at(CRATE) !== null && one.engine.wokenCrates.live().length === 0)
  // exe: 0x46642F..0x4664C6, 0x464956 (objects/pickup-height.md § The height).
  const splash = one.events.find((event) => event.kind === 'crateSplashed')
  if (splash?.kind !== 'crateSplashed') throw new Error('no splash')
  expect(splash.at.x).toBeGreaterThan(wetPast)
  expect(one.events).toContainEqual({ kind: 'taken', id: CRATE })
  expect(one.engine.scenery.remaining()).toEqual([])
  expect(one.engine.scenery.alive()).toBe(0)
})

/** How far past the shore's line, x = 0, the centre of the crate comes down. */
const CENTRE = 48
/**
 * A wreck's crate let fall over a shore on a slope, and how it ended. A tile is wet
 * where `wet` says of its low corner's x; the ground climbs one in two toward −x, so
 * the crate, straight down at `CENTRE`, is met at its uphill edge, 96 the other way
 * (0x4643AF): across the line, at −48.
 */
const landedOnShore = (wet: (x: number) => boolean): BattleEvent[] => {
  const one = field([], (x) => (wet(x) ? { type: TILE_WATER | 4 } : {}), (x) => -x / 2)
  const id = one.engine.scenery.fallFrom(SKILL.AIR_STRIKE, 1, { x: CENTRE, y: -3000, z: 256 })
  one.engine.wokenCrates.drop(id)
  one.until(() => one.engine.wokenCrates.awake() === 0)
  return one.events.filter((event) => event.kind === 'crateStopped' || event.kind === 'crateSplashed')
}

test('#1472 R1: a crate whose centre is over water and whose contact point is dry stops dead, no splash', { tag: '@nodata' }, () => {
  // Water on both sides: it splashes, and at the contact point, the line's other side.
  expect(landedOnShore(() => true)).toMatchObject([{ kind: 'crateSplashed', at: { x: CENTRE - HALF } }])
  // exe: 0x46642F — the type is water's, and the water test at the contact point says
  // no: neither the sound, the splash nor the sinking (`objects/airship-crate-fall.md`
  // § The landing).
  expect(landedOnShore((x) => x >= 0)).toMatchObject([{ kind: 'crateStopped', at: { x: CENTRE } }])
})

test("#1472 R2: a crate whose centre's tile is not water never splashes, its contact point in the water or not", { tag: '@nodata' }, () => {
  // exe: 0x46621E..0x46629E — the type is asked of the tile under the centre.
  expect(landedOnShore((x) => x < 0)).toMatchObject([{ kind: 'crateStopped', at: { x: CENTRE } }])
  expect(landedOnShore(() => false)).toMatchObject([{ kind: 'crateStopped', at: { x: CENTRE } }])
})

test('a crate thrown onto a box lies on it, put to sleep by the rest rule', { tag: '@nodata' }, () => {
  // A block 256 high and 1536 across, its near side 512 off.
  const block = record('STW02_', 7, { type: 200, x: 1280, y: 128, z: 0, box: [24, 4, 24] })
  const one = field([crateAt(CRATE, 0, 0), block])
  shoved(one, CRATE, 45, -120, 0)
  const rest = restOf(one, CRATE)
  expect(rest.x).toBeGreaterThan(512)
  expect(rest.x).toBeLessThan(2048)
  // exe: movement/sweep.md § The test — in a box as far as the frame that met it took
  // it, never farther than its smallest half-extent; nothing lifts it out.
  expect(rest.y + HALF).toBeGreaterThanOrEqual(-256)
  expect(rest.y + HALF).toBeLessThan(-256 + HALF)
  // exe: 0x4154DA — off the awake list, the ground's slot never run: it lies there.
  const later = placeOf(one, CRATE)
  for (let step = 0; step < 60; step++) one.engine.update(STEP_SECONDS)
  expect(placeOf(one, CRATE)).toEqual(later)
})

test('a crate that lies on a roof is taken from the roof, not from the ground under it', { tag: '@nodata' }, () => {
  // A block 640 high, its near side 512 off, and the crate thrown onto its edge.
  const block = record('STW02_', 7, { type: 200, x: 1280, y: 320, z: 0, box: [24, 10, 24] })
  const one = field([crateAt(CRATE, 0, 0), block])
  shoved(one, CRATE, 25, -140, 0)
  const rest = restOf(one, CRATE)
  expect(rest.y + HALF).toBeLessThan(-512)
  const [able] = one.game.players[0].pigs
  // Against the wall: the pig's half-width 80 and the crate's 96 overlap across.
  able.position = { x: 431, y: 0, z: 0 }
  expect(rest.x - able.position.x).toBeLessThan(80 + HALF)
  // exe: 0x402610 (movement/collision-box.md) — the two boxes must meet, and the pig's
  // is 320 tall from its feet (0x466F19): its head is under the crate's bottom.
  expect(one.engine.scenery.collect(able)).toBeNull()
  // …and one standing on the roof beside it takes it.
  able.position = { x: rest.x + 170, y: -640, z: 0 }
  expect(one.engine.scenery.collect(able)).not.toBeNull()
})

test("a crate thrown over the map's line is held on it", { tag: '@nodata' }, () => {
  for (const [x, z, vx, vz] of [
    [-12000, 0, -80, 0],
    [12000, 0, 80, 0],
    [0, -12000, 0, -80]
  ]) {
    const one = field([crateAt(CRATE, x, z)])
    shoved(one, CRATE, vx, -100, vz)
    const [{ body }] = one.engine.wokenCrates.live()
    let held = 0
    one.until(() => {
      const far = Math.max(Math.abs(body.x), Math.abs(body.z))
      if (one.engine.wokenCrates.awake() === 0) return true
      expect(far).toBeLessThanOrEqual(0x3000)
      if (far === 0x3000) held++
      return false
    })
    // exe: 0x464ADC..0x464B60 (objects/pickup-bounds.md) — put on ±0x3000 on every
    // update it is awake, its speed left alone: many frames of it.
    expect(held).toBeGreaterThan(10)
  }
})

test('#813 R3: a crate that crosses z +12288 is put on z -12288 and flies on as it was', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 700, 12000)])
  shoved(one, CRATE, 30, -100, 80)
  const [{ body }] = one.engine.wokenCrates.live()
  let before = { ...body, velocity: { ...body.velocity } }
  one.until(() => {
    if (body.z < 0) return true
    before = { ...body, velocity: { ...body.velocity } }
    expect(body.z).toBeLessThanOrEqual(0x3000)
    return false
  })
  // exe: objects/pickup-bounds.md, 0x4651A9..0x4651BF - a defect: the arm for +0x3000
  // writes the negative bound, over z alone.
  expect(body.z).toBe(-0x3000)
  // exe: 0x410DE0 - the step that took it over: a 128th off, the move, then gravity's 10.
  const kept = 127 / 128
  const { velocity } = before
  expect(body.x).toBeCloseTo(before.x + velocity.x * kept, 6)
  expect(body.y).toBeCloseTo(before.y + velocity.y * kept, 6)
  expect(body.velocity.x).toBeCloseTo(velocity.x * kept, 6)
  expect(body.velocity.y).toBeCloseTo(velocity.y * kept + 10, 6)
  expect(body.velocity.z).toBeCloseTo(velocity.z * kept, 6)
  // Nothing of it is drawn between the two edges.
  const drawn = one.engine.wokenCrates.drawn().find(({ id }) => id === CRATE)
  expect(drawn?.z).toBe(-0x3000)
  // ...and it comes down inside the far edge, where everything else finds it.
  one.until(() => one.engine.wokenCrates.awake() === 0)
  expect(placeOf(one, CRATE).z).toBeGreaterThan(-0x3000)
  expect(placeOf(one, CRATE).z).toBeLessThan(-0x3000 + 4000)
})

test("#813 R3: so is a downed airship's crate made past that line", { tag: '@nodata' }, () => {
  const one = field([record('CRATE1', CRATE, { type: 67, x: 700, y: 2000, z: 13000, box: [4, 3, 3] }, 1)])
  one.engine.wokenCrates.drop(CRATE)
  one.until(() => one.engine.wokenCrates.live()[0].body.z < 0)
  // exe: 0x4651A9..0x4651BF
  expect(one.engine.wokenCrates.live()[0].body).toMatchObject({ x: 700, z: -0x3000 })
})

test('a crate whose canopy was cut is thrown out of the air', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 0, 0)])
  one.engine.airDrops.send(CRATE, -HALF, 900)
  one.engine.airDrops.touched(CRATE)
  for (let step = 0; step < 12; step++) one.engine.update(STEP_SECONDS)
  const [descent] = one.engine.airDrops.live()
  const height = descent.drop.y
  expect(height).toBeLessThan(-HALF - 100)
  // exe: 0x4665CE — the pointer to its canopy is 0 from the cut on, which is what the
  // sweep's gate reads (0x40A2C8).
  expect(one.engine.wokenCrates.swept().map(({ id }) => id)).toEqual([CRATE])
  shoved(one, CRATE, 50, 0, 0)
  expect(one.engine.airDrops.live()).toEqual([])
  const [thrown] = one.engine.wokenCrates.live()
  expect(thrown.body).toMatchObject({ y: height, velocity: { x: 50 } })
  // It goes on falling as fast as it was.
  expect(thrown.body.velocity.y).toBeCloseTo(descent.drop.vy * FRAME, 6)
  const rest = restOf(one, CRATE)
  expect(rest.x).toBeGreaterThan(200)
  expectOnTheGround(rest)
})

test('#932 R2: a crate past its canopy is thrown by a blast, with the puff and the thud of its first touch', { tag: '@nodata' }, () => {
  const one = field([crateAt(CRATE, 0, 0)])
  one.engine.airDrops.send(CRATE, -HALF, 2560)
  one.until(() => one.events.some((event) => event.kind === 'crateCut'))
  // The canopy goes as any breakable does, in effect 0x3E (0x48D909..0x48D963).
  const [descent] = one.engine.airDrops.live()
  const [smoke] = one.engine.effects.all()
  expect(smoke).toMatchObject({ at: { x: 0, y: descent.drop.y, z: 0 }, row: BREAK_EFFECT })
  expect(one.events.some((event) => event.kind === 'crateThud')).toBe(false)
  // exe: 0x46618D — the pointer to its canopy is 0, which the sweep's gate reads
  // (0x40A2C8); 0x40A296 → 0x4665B1 — the blast's contact is a touch.
  const { y } = descent.drop
  shoved(one, CRATE, 50, 0, 0)
  expect(one.events).toContainEqual({ kind: 'crateThud', id: CRATE, at: { x: 0, y, z: 0 } })
  expectOnTheGround(restOf(one, CRATE))
  expect(one.events.filter((event) => event.kind === 'crateThud')).toHaveLength(1)
})

test('#932 R2: a pig with a full kit takes a falling crate at its first touch, and leaves one touched before', { tag: '@nodata' }, () => {
  for (const touched of [false, true]) {
    const one = field([crateAt(CRATE, 9000, 9000)], undefined, FLAT, DropLift.Pass)
    const [able] = one.game.players[0].pigs
    able.carrying = Array.from({ length: MAX_SLOTS }, (_, slot) => ({ skill: slot + 100, amount: 1 }))
    // Let go over a pig under its own canopy, the crate falls past it once its own is gone.
    one.engine.airDrops.send(CRATE, able.position.y, 1200)
    if (touched) one.engine.airDrops.touched(CRATE)
    one.until(() => one.engine.airDrops.falling() === 0)
    expect(one.engine.dropIn.running()).toBe(true)
    // exe: 0x4665B1, 0x466690 — the flag up, no kit is asked and the crate is gone;
    // 0x466851..0x466880 — the flag down, a full kit gets nothing.
    expect(one.engine.scenery.remaining()).toHaveLength(touched ? 1 : 0)
    expect(one.events.some((event) => event.kind === 'crateLanded')).toBe(touched)
    expect(one.events.filter((event) => event.kind === 'crateThud')).toHaveLength(1)
  }
})

test('the computer is told where a thrown crate lies', { tag: '@nodata' }, () => {
  const objects = [crateAt(CRATE, 0, 0)]
  const one = field(objects)
  shoved(one, CRATE, 60, -80, 40)
  const rest = restOf(one, CRATE)
  // The pickup it weighs walking to…
  expect(one.engine.scenery.remaining()).toMatchObject([{ id: CRATE, x: rest.x, z: rest.z }])
  // …and its process's own copy of the field, which the next ask's snapshot moves
  // (src/brain/index.ts), with the exe's 128 cube round it (0x4A8F2A).
  const far = new ObstacleField(objects)
  for (const box of one.engine.obstacles.changes().moved) far.moveTo(box.id, box)
  const { query } = one.engine
  expect(solidsOf({ objects, obstacles: far, query, water: createWaterMemo() })).toMatchObject([{ id: CRATE, x: rest.x, z: rest.z, halfX: 64, halfZ: 64 }])
})
