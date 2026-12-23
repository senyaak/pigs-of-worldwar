// PHASE 002 (domain) — A VEHICLE ON WATER: the amphibious kinds come to no harm,
// a TANK or a CARRY loses a point a frame until it is a wreck, and the wait
// after a blow holds while it does. Pure.
//
// `[exe]` `objects/vehicles.md` § Water in the disasm repo: 0x49C430, at the end
// of every frame of the drive wrapper (0x49DF16), asks the tile under the hull's
// centre for type 4 or 0xB (0x49C4B4..0x49C4C8) and `IsInWater` (0x49C50A); kinds
// 0..2 are spared (0x49C528); 3 and 4 take `TakeDamage(0x80, 1)`
// (0x49C531..0x49C543), quiet (0x49A21A), which raises `[0x537FC0]` (0x49A2B7),
// the wait's first test (`turns/aftermath.md`, 0x495288). Where a TANK meets such
// water is `objects/hull-water-reach.md`: a generated level's pools, which the
// remake does not build yet, so the hull here is set on a wet tile in a rig.
// lib/game/hullWater.ts.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { BEAT_QUIET_FRAMES, beginAftermath } from '../src/lib/game/aftermath'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { aftermathBeat } from '../src/lib/game/battle/aftermathBeat'
import type { BattleCore } from '../src/lib/game/battle/core'
import { driveHull } from '../src/lib/game/battle/hull'
import { leanHulls } from '../src/lib/game/battle/lean'
import { createState } from '../src/lib/game/battle/state'
import type { BlastWorld } from '../src/lib/game/blast'
import { hullTurn } from '../src/lib/game/drive'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createHulls } from '../src/lib/game/hullDamage'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { colliderBox } from '../src/lib/game/hullCollider'
import { WATER_DAMAGE, createHullWater, sinksInWater } from '../src/lib/game/hullWater'
import { wreckHulls } from '../src/lib/game/hullWreck'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { createWrecks } from '../src/lib/game/wreck'
import type { MapObject } from '../src/lib/formats/pog'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { terrain } from './fixture'

const AMLAUNCH = 0
const AM_TANK = 1
const BOAT = 2
const TANK = 3
const CARRY = 4

/** Type 4, water, under the water bit 0x20 (lib/game/terrain.ts). */
const WATER = 0x24
/** …type 0xB, the other type the test takes. */
const LAVA = 0x2b
/** The water bit over type 10, quagmire: neither 4 nor 0xB. */
const WET_QUAGMIRE = 0x2a

/** A record of this model at (x, z), field 12 "use the row" (255). */
const record = (id: number, name: string, x: number, z: number): MapObject => {
  const fields = new Array<number>(31).fill(0)
  fields[12] = 255
  return {
    id,
    name,
    type: 0,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields
  } as unknown as MapObject
}

interface Rig {
  game: Game
  query: TerrainQuery
  objects: MapObject[]
  indoors: ReturnType<typeof createIndoors>
  obstacles: ObstacleField
  hulls: ReturnType<typeof createHulls>
  water: ReturnType<typeof createHullWater>
  world: BlastWorld & { buildings: ReturnType<typeof createWrecks> }
  events: BattleEvent[]
  /** What the hull with this record id has left, in whole points. */
  points: (id: number) => number
  /** One exe frame of the engine's order: the sink, then the wreck's update. */
  frame: () => void
}

/** Ground of this `shape` (flat unless given) whose tiles are `tile`, a lone
 * pig far off, and these hulls on it. */
function rig(
  objects: MapObject[],
  tile: (x: number, z: number) => number | null,
  shape: (x: number, z: number) => number = () => 0
): Rig {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const query = terrain(
    shape,
    (x, z) => {
      const type = tile(x, z)
      return type === null ? {} : { type }
    }
  )
  const game = new Game({
    players: [{ name: 'A', pigNames: ['far'] }],
    spawns: [{ x: 9000, z: 9000, heading: 0, pigClass: 0 }]
  })
  const indoors = createIndoors(objects, emit, () => 0)
  const obstacles = new ObstacleField(objects)
  for (const one of indoors.all()) {
    indoors.driveTo(one, setDownInPlace(one, () => 0), [])
    obstacles.moveTo(one.id, colliderBox(one))
  }
  const hulls = createHulls({ objects, mounts: () => indoors.all() }, emit)
  const water = createHullWater({ hulls, mounts: () => indoors.all(), query })
  const pigs = (): Pig[] => game.players.flatMap((player) => player.pigs)
  const world = {
    pigs,
    targets: [],
    present: () => true,
    training: false,
    fling: () => {},
    buildings: createWrecks({
      objects,
      pigs,
      random: seeded(7),
      inside: (pig) => indoors.inside(pig) !== null,
      firing: () => false,
      mounts: () => indoors.all(),
      evict: (id) => indoors.remove(id),
      setDown: () => {},
      hulls,
      // No ambient airship in this sky (lib/game/ambientAirships.ts).
      ambient: { standing: () => [], blasted: () => {} },
      revive: () => {},
      patches: SHIPPED_PATCHES
    }, emit)
  } satisfies BlastWorld
  const points = (id: number): number => {
    const one = hulls.standing().find((each) => each.hull.id === id)
    if (one === undefined) throw new Error(`no hull ${id} on the map`)
    return one.hull.health / DAMAGE_UNIT
  }
  const frame = (): void => {
    water.update(FRAME_SECONDS)
    wreckHulls(world, emit)
  }
  return { game, query, objects, indoors, obstacles, hulls, water, world, events, points, frame }
}

/** Water everywhere. */
const sea = (): number => WATER

/** The battle around the rig, as a hull's own frame asks it: the drive
 * (lib/game/battle/hull.ts) with these keys, and the settle
 * (lib/game/battle/lean.ts). */
const coreOf = (one: Rig, walk: number): BattleCore =>
  ({
    game: one.game,
    query: one.query,
    scenery: { obstacles: one.obstacles, remaining: (): never[] => [], pickupModel: () => null },
    woken: { drawn: (): never[] => [] },
    targets: [],
    airDrops: { live: (): never[] => [] },
    corpses: { playingOut: (): boolean => false, takeSpin: (): number => 0 },
    revival: { revive: () => {} },
    holds: createLaunchHolds(),
    ejects: { climbingIn: (): boolean => false },
    indoors: one.indoors,
    tumbles: { fling: () => {}, flight: () => undefined },
    walkHome: { walking: (): boolean => false },
    everyone: () => one.game.players.flatMap((player) => player.pigs),
    intent: { walk, turn: 0 },
    emit: () => {},
    training: false,
    state: { spent: false }
  }) as unknown as BattleCore

/** The rig's lone pig, seated at the wheel of this hull. */
const driverOf = (one: Rig, hull: Building): Pig => {
  const driver = one.game.players[0].pigs[0]
  one.indoors.seat(driver, hull, createLocomotion(one.query, driver.position.x, driver.position.z, driver.heading))
  return driver
}

/** The hull with this record id. */
const hullOf = (one: Rig, id: number): Building => {
  const hull = one.indoors.all().find((each) => each.id === id)
  if (hull === undefined) throw new Error(`no hull ${id} on the map`)
  return hull
}

test.describe('R1 Amphibious: an AMLAUNCH, AM_TANK or BOAT on water comes to no harm', () => {
  test('each spared kind rests 200 frames on water and keeps every point', { tag: '@nodata' }, () => {
    const one = rig(
      [record(1, 'AMLAUNCH', 0, 0), record(2, 'AM_TANK', 3000, 0), record(3, 'BOAT', -3000, 0)],
      sea
    )
    // The rig really is on water a hull would sink in.
    expect(one.query.isWater(0, 0)).toBe(true)
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: objects/vehicles.md, 0x49C528 — kinds 0..2 return before the TakeDamage.
    expect([one.points(1), one.points(2), one.points(3)]).toEqual([150, 150, 150])
    expect(one.water.holding()).toBe(false)
    expect(one.events.filter((event) => event.kind === 'wrecked')).toEqual([])
  })

  test('the spared kinds are the first three; TANK and CARRY sink', { tag: '@nodata' }, () => {
    // exe: 0x49C52A — `cmp eax, 2 ; jle`: one compare over the kind.
    expect([AMLAUNCH, AM_TANK, BOAT].map(sinksInWater)).toEqual([false, false, false])
    expect([TANK, CARRY].map(sinksInWater)).toEqual([true, true])
    // exe: 0x49A82C — the two flyers never reach 0x49C430.
    expect([5, 6].map(sinksInWater)).toEqual([false, false])
  })
})

test.describe('R2 Sinking: a TANK or CARRY on water loses one point a frame, quietly, until it is a wreck', () => {
  test('a TANK at 150 on water has 140 after 10 frames, and no number showed', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    for (let frame = 0; frame < 10; frame++) one.frame()
    // exe: 0x49C531..0x49C543 — TakeDamage(0x80, 1), one point a frame.
    expect(WATER_DAMAGE).toBe(DAMAGE_UNIT)
    expect(one.points(1)).toBe(140)
    // exe: 0x49A21A — the second argument 1 silences the floating number.
    expect(one.events.filter((event) => event.kind === 'damaged')).toEqual([])
  })

  test('a CARRY on lava (type 0xB under the water bit) sinks the same', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'CARRY', 0, 0)], () => LAVA)
    for (let frame = 0; frame < 10; frame++) one.frame()
    // exe: 0x49C4C0 — type 4 or 0xB; 0x49C53A for kind 4 as for 3.
    expect(one.points(1)).toBe(140)
  })

  test('the 150th frame makes the wreck, in the same update', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    for (let frame = 0; frame < 149; frame++) one.frame()
    // exe: 0x4D94A0 — 150 points; 149 frames leave one.
    expect(one.points(1)).toBe(1)
    expect(one.events.filter((event) => event.kind === 'wrecked')).toEqual([])
    const before = one.hulls.standing()[0].at
    one.frame()
    // exe: 0x49A2D8..0x49A2E4 — the 150th call leaves 0: wrecked, and the
    // update's own test (0x49ABB9) makes the wreck in that frame
    // (objects/vehicle-wreck.md § The wreck): the bang, then its blast, id
    // 0x43, quiet (0x49ACC3), radius 0x800 and force 0x5DC
    // (lib/game/hullWreck.ts, `HULL_WRECK`).
    expect(one.events).toContainEqual({ kind: 'wrecked', building: 1, at: before })
    expect(one.events).toContainEqual({ kind: 'blasted', at: before, effect: 0x43, radius: 0x800, force: 0x5dc, quiet: true })
    expect(one.hulls.standing()).toEqual([])
    expect(one.indoors.all()).toEqual([])
  })

  test('driven off the water at 100, it keeps 100', { tag: '@nodata' }, () => {
    // Water on the tiles below z 512 (a tile keys off its low corner); the
    // TANK parked in it facing the shore, 12 short of it.
    const one = rig([record(1, 'TANK', 0, 500)], (_x, z) => (z < 512 ? WATER : null))
    const tank: Building = one.indoors.all()[0]
    one.indoors.driveTo(tank, { ...tank.box, turn: hullTurn(0) }, [])
    one.obstacles.moveTo(tank.id, colliderBox(tank))
    for (let frame = 0; frame < 50; frame++) one.frame()
    expect(one.points(1)).toBe(100)
    const driver = driverOf(one, tank)
    // One frame of the drive, then the sink at the end of the same update:
    // the TANK's 32 halved on water is 16 (0x49B97C), which puts it ashore.
    driveHull(coreOf(one, 1), driver, tank, FRAME_SECONDS)
    one.frame()
    expect(tank.box.z).toBeGreaterThanOrEqual(512)
    // exe: 0x49C4C0 — the tile under its centre is dry now: nothing taken.
    expect(one.points(1)).toBe(100)
    for (let frame = 0; frame < 200; frame++) one.frame()
    expect(one.points(1)).toBe(100)
    expect(one.water.holding()).toBe(false)
  })

  test('the water bit over a type that is neither 4 nor 0xB takes nothing', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], () => WET_QUAGMIRE)
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: 0x49C4B4..0x49C4C8 — the type, masked 0x1F, is 10: no TakeDamage.
    expect(one.points(1)).toBe(150)
    expect(one.water.holding()).toBe(false)
  })

  test('a point is lost per exe frame, not per engine step', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    // exe: scale/frame-rate.md, 0x48F02B — the frame is 40 ms; two half frames
    // are one frame of 0x49C430.
    one.water.update(FRAME_SECONDS / 2)
    expect(one.points(1)).toBe(150)
    one.water.update(FRAME_SECONDS / 2)
    expect(one.points(1)).toBe(149)
  })
})

test.describe('R3 The turn waits: while a hull loses points to water, the turn is not handed on after a blow', () => {
  /** Whatever part of the battle the wait does not need answers false. */
  const inert: unknown = new Proxy({}, { get: () => () => false })

  /** The beat after a blow, on the real wait, with this rig's hull sink in the
   * battle; the frame at which it ended, or null within `limit` frames. */
  const beatEnds = (one: Rig, limit: number, lost: (frame: number) => void): number | null => {
    const state = createState(one.game, one.query, () => false)
    state.aftermath = beginAftermath({ x: 0, y: 0, z: 0 })
    const real = { game: one.game, state, emit: () => {}, hullWater: one.water, indoors: one.indoors }
    const core = new Proxy(real, {
      get: (target, key) => (Reflect.has(target, key) ? Reflect.get(target, key) : inert)
    }) as unknown as BattleCore
    const pig = one.game.currentPig
    for (let frame = 1; frame <= limit; frame++) {
      const was = one.hulls.standing().map((each) => each.hull.health)
      one.water.update(FRAME_SECONDS)
      const now = one.hulls.standing().map((each) => each.hull.health)
      aftermathBeat(core, pig, FRAME_SECONDS)
      if (now.some((health, at) => health < was[at])) lost(frame)
      if (state.aftermath === null) return frame
    }
    return null
  }

  test('a TANK on water holds the wait every frame it loses a point', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    const held: number[] = []
    const ended = beatEnds(one, 400, (frame) => held.push(frame))
    // exe: 0x49A2B7 then 0x495288 — every frame of the 150 lost points raised
    // `[0x537FC0]`, and the wait stayed in each of them.
    expect(held.length).toBe(150)
    expect(ended).not.toBeNull()
    expect(held.every((frame) => frame < (ended as number))).toBe(true)
    // exe: turns/aftermath.md, 0x415420 — then the fifteen quiet frames (0x4952BC), counted from
    // the last point (the wreck raises nothing, 0x49A1F8).
    expect(ended).toBeGreaterThan(150)
    expect(ended).toBeLessThanOrEqual(150 + BEAT_QUIET_FRAMES + 1)
  })

  test('UNCHANGED: an AM_TANK on water does not hold it', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'AM_TANK', 0, 0)], sea)
    const ended = beatEnds(one, 400, () => {})
    // Only the beat's own fifteen quiet frames (turns/aftermath.md, 0x4952BC).
    expect(ended).toBeLessThanOrEqual(BEAT_QUIET_FRAMES + 1)
  })
})

// #562 — the sink's ground-contact gate. `[exe]` `objects/vehicle-water.md`,
// 0x49C4B7: the sink runs only while `[veh+0x105]` is 1, which the hull's
// contact gather 0x49E270 writes 0 (0x49E28D) and then 1 on a ground record,
// stopping at the first record that is not the ground (0x49E335 → 0x49E351):
// 1 when a corner is on the ground and the box touches no other body
// (`objects/hull-wake.md` § `[veh+0x105]` when it goes back to sleep). A parked
// hull keeps its last gather's value (0x49D5DA..0x49D602).

test.describe('#562 R1 Sink: a TANK whose last gather touched only the ground loses a point a frame', () => {
  test('driven a frame on water, touching nothing, it sinks from that frame on', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    const tank = hullOf(one, 1)
    driveHull(coreOf(one, 1), driverOf(one, tank), tank, FRAME_SECONDS)
    one.frame()
    // The frame stood: it moved (0x49E7A0 answered 0).
    expect(tank.box.z).not.toBe(0)
    // exe: 0x49E82A — the gather after the set-down met only the ground, so
    // 0x49C4B7 lets the sink through: TakeDamage(0x80, 1), 0x49C53A.
    expect(one.points(1)).toBe(149)
    for (let frame = 0; frame < 9; frame++) one.frame()
    expect(one.points(1)).toBe(140)
    // exe: 0x49A21A — still without a number.
    expect(one.events.filter((event) => event.kind === 'damaged')).toEqual([])
  })

  test('a settle that touches nothing leaves it sinking', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    const tank = hullOf(one, 1)
    tank.lean.settling = true
    leanHulls(coreOf(one, 0), FRAME_SECONDS)
    one.frame()
    // exe: 0x49D679 — the settle's gather, ground only: the flag 1 (0x49E337).
    expect(one.points(1)).toBe(149)
  })
})

test.describe('#562 R2 Touching another body: a TANK whose last gather touched one takes nothing from the water', () => {
  test('driven into another hull, the frame undone: it keeps every point, parked so', { tag: '@nodata' }, () => {
    // An AM_TANK astride the TANK's nose; the AM_TANK is spared on water itself
    // (0x49C528), so whatever is lost here is the TANK's.
    const one = rig([record(1, 'TANK', 0, 0), record(2, 'AM_TANK', 100, 100)], sea)
    const tank = hullOf(one, 1)
    driveHull(coreOf(one, 1), driverOf(one, tank), tank, FRAME_SECONDS)
    // exe: 0x49E7CE — the contact undid the frame.
    expect([tank.box.x, tank.box.z]).toEqual([0, 0])
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: 0x49E335 → 0x49E351 — the gather stopped at the other hull's record
    // with `[veh+0x105]` still 0 (0x49E28D), and 0x49C4B7 skips the sink.
    expect(one.points(1)).toBe(150)
    expect(one.water.holding()).toBe(false)
  })

  test('the flag is the last gather’s: the other hull gone, it still takes nothing until it is driven', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0), record(2, 'AM_TANK', 100, 100)], sea)
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    driveHull(coreOf(one, 1), driver, tank, FRAME_SECONDS)
    // The AM_TANK taken far off.
    const other = hullOf(one, 2)
    one.indoors.driveTo(other, { ...other.box, x: 4000, z: 4000 }, [])
    one.obstacles.moveTo(other.id, colliderBox(other))
    for (let frame = 0; frame < 100; frame++) one.frame()
    // exe: 0x49D5DA..0x49D602 — a parked hull gathers nothing: it keeps the 0.
    expect(one.points(1)).toBe(150)
    // Driven again with nothing in the way, the gather writes 1 (0x49E337).
    driveHull(coreOf(one, 1), driver, tank, FRAME_SECONDS)
    one.frame()
    expect(one.points(1)).toBe(149)
  })

  test('a settle whose box touches a pig: the TANK takes nothing', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)], sea)
    const tank = hullOf(one, 1)
    // The lone pig standing against the TANK's side, in its box.
    const pig = one.game.players[0].pigs[0]
    pig.position = { x: 0, y: 0, z: 150 }
    tank.lean.settling = true
    leanHulls(coreOf(one, 0), FRAME_SECONDS)
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: 0x49D679 — the settle's gather met the pig (0x49E31B): the flag 0,
    // and no sink (0x49C4B7).
    expect(one.points(1)).toBe(150)
  })
})

test.describe('#562 the gather’s ground half: a TANK whose box meets no ground takes nothing from the water', () => {
  // `[exe]` objects/vehicle-collision.md § The contact gather: the flag is 1
  // only on the landscape's record (0x49E337), which the heightfield's box test
  // 0x40E6D0 makes when a corner of the collider is at or under the ground
  // (0x40E80C); none counted, no record, and the flag stays 0 (0x49E28D).

  test('settled on a slope of water, touching nothing, it still sinks: a corner is in the ground', { tag: '@nodata' }, () => {
    // Ground rising 1 in 5 along x.
    const one = rig([record(1, 'TANK', 0, 0)], sea, (x) => x / 5)
    const tank = hullOf(one, 1)
    tank.lean.settling = true
    leanHulls(coreOf(one, 0), FRAME_SECONDS)
    one.frame()
    // exe: 0x40E80C — the collider reaches 192 under the body, the probes 96
    // (objects/vehicle-collision.md, the table): its uphill corners are in the
    // ground, so the gather 0x49D679 writes 1 and 0x49C4B7 lets the sink by.
    expect(tank.onGround).toBe(true)
    expect(one.points(1)).toBe(149)
  })

  test('settled on a peak of water that falls away under every corner, it keeps every point', { tag: '@nodata' }, () => {
    // One vertex 2000 up under the TANK's centre, flat 0 a tile round it.
    const one = rig([record(1, 'TANK', 0, 0)], sea, (x, z) => (x === 0 && z === 0 ? 2000 : 0))
    const tank = hullOf(one, 1)
    tank.lean.settling = true
    leanHulls(coreOf(one, 0), FRAME_SECONDS)
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: 0x40E86C — no corner counted, no landscape record: the flag stays
    // the 0 written at 0x49E28D, and 0x49C4B7 skips the sink.
    expect(tank.onGround).toBe(false)
    expect(one.points(1)).toBe(150)
    expect(one.water.holding()).toBe(false)
  })

  test('driven onto that peak, touching nothing, it keeps every point', { tag: '@nodata' }, () => {
    // The TANK parked just off the peak, facing it; one frame's drive (16 on
    // water, 0x49B97C) puts its centre 4 from the top.
    const one = rig([record(1, 'TANK', 0, 20)], sea, (x, z) => (x === 0 && z === 0 ? 2000 : 0))
    const tank = hullOf(one, 1)
    one.indoors.driveTo(tank, { ...tank.box, turn: hullTurn(Math.PI) }, [])
    one.obstacles.moveTo(tank.id, colliderBox(tank))
    driveHull(coreOf(one, 1), driverOf(one, tank), tank, FRAME_SECONDS)
    // The frame stood (0x49E7A0 answered 0): nothing solid was met.
    expect(tank.box.z).not.toBe(20)
    for (let frame = 0; frame < 200; frame++) one.frame()
    // exe: 0x49E81B — the gather after the set-down and lean counted no
    // corner (0x40E86C): the flag 0, no sink (0x49C4B7).
    expect(tank.onGround).toBe(false)
    expect(one.points(1)).toBe(150)
  })
})
