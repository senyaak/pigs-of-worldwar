// PHASE 002 (domain) — A PIG WALKING HOME THROWS A HULL, and stays up. Pure.
//
// `[exe]` `objects/hull-wake.md` in the disasm repo, every number below cited
// beside its assertion: the touch (0x4773AD..0x477539), the flight the world step
// gives it, and what the hull's own update does and does not do meanwhile. Its
// arithmetic is `objects/hull-chase.py`'s. lib/game/hullFlight.ts,
// lib/game/battle/toss.ts. The battle's own frame, on a shipped map, is
// e2e/002/hull-toss.spec.ts.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { expect, test } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { driveHull } from '../src/lib/game/battle/hull'
import { leanHulls } from '../src/lib/game/battle/lean'
import { flyHulls, hullsAloft, runIntoHull } from '../src/lib/game/battle/toss'
import { settling } from '../src/lib/game/battle/waits'
import { contactNormal } from '../src/lib/game/boxContact'
import { hullTurn } from '../src/lib/game/drive'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { colliderBox } from '../src/lib/game/hullCollider'
import { createHulls } from '../src/lib/game/hullDamage'
import { startHullFlight, stepHullFlight, toss } from '../src/lib/game/hullFlight'
import type { FlightBody } from '../src/lib/game/hullFlight'
import { setDownGround, setDownInPlace } from '../src/lib/game/hullSetDown'
import { createHullWater } from '../src/lib/game/hullWater'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { cellsOf } from '../src/lib/game/mapCells'
import { mountCentre } from '../src/lib/game/mountCentre'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Oriented } from '../src/lib/game/orientedBox'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { seeded } from '../src/lib/game/random'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { createWalkHome } from '../src/lib/game/walkHome'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

const TANK = 3
const NORTH = 0
const LEVEL = { pitch: 0, roll: 0 }
/** Type 4 under the water bit 0x20: water a TANK sinks in (lib/game/terrain.ts). */
const WATER = 0x24

const UPRIGHT = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
] as const

test.describe('the flight, step by step', () => {
  /** A TANK set down on flat ground of this tile type and tossed along +z by a pig
   * behind it, stepped until the rest rule lays it down. */
  const flight = (type: number, bodies: readonly FlightBody[] = []) => {
    const query = terrain(() => 0, () => ({ type }))
    const ground = {
      height: setDownGround(cellsOf(query)),
      normal: (x: number, z: number) => query.normal(x, z),
      tileType: (x: number, z: number) => query.tileType(x, z)
    }
    // Set down, its centre stands half its depth, 96, over the ground (0x49E720).
    const hull = startHullFlight({ x: 0, y: -96, z: 0, turn: 0 })
    toss(hull, { x: 0, z: -500 })
    const heights: number[] = []
    const along: number[] = []
    let asleep = false
    while (!asleep && heights.length < 200) {
      asleep = stepHullFlight(hull, LEVEL, HULL_SHAPES[TANK], bodies, ground)
      heights.push(-hull.y)
      along.push(hull.z)
    }
    // The bottom of the box is 192 under the centre; a corner counts at a whole
    // height of 0 or less (0x40E80C).
    const landed = heights.findIndex((height, step) => step > 0 && Math.trunc(height - 192) <= 0)
    return { hull, heights, along, landed: landed + 1, asleep }
  }

  test('it pops out of the ground on its first step and lands nine steps on, 392 away', { tag: '@nodata' }, () => {
    const one = flight(0)
    // exe: hull-wake.md § The flight, step by step (0x40E875..0x40E8C2) — its
    // toss's 45 and some 50 more, about 95 in one frame.
    expect(one.heights[0] - 96).toBeGreaterThan(93)
    expect(one.heights[0] - 96).toBeLessThan(97)
    // exe: hull-chase.py — lands on step 9, 392 along.
    expect(one.landed).toBe(9)
    expect(Math.round(one.along[8])).toBe(392)
  })

  test('it slides to rest about 480 out on step 22, sitting on its box', { tag: '@nodata' }, () => {
    const one = flight(0)
    // exe: hull-wake.md § The rest (0x4154C4..0x4154D0): the thirteenth step
    // running that moves it 40 or less, on type 0 step 22 after the toss.
    expect(one.asleep).toBe(true)
    expect(one.heights.length).toBe(22)
    expect(one.along.at(-1)!).toBeGreaterThan(475)
    expect(one.along.at(-1)!).toBeLessThan(485)
    // exe: hull-wake.md § It sleeps at its box's height — 190.1 to 192.9 over it.
    expect(one.heights.at(-1)!).toBeGreaterThan(190)
    expect(one.heights.at(-1)!).toBeLessThan(193)
    // exe: 0x41554D — its velocities zeroed.
    expect(one.hull.velocity).toEqual({ x: 0, y: 0, z: 0 })
  })

  test('the tile under it says how far it slides: 392 on a sticky one, 782 on ice', { tag: '@nodata' }, () => {
    // exe: hull-wake.md § The flight on flat ground — the pair of the type's row
    // in 0x4C0088; types 4 and 11 the shortest, type 8 the longest.
    expect(Math.round(flight(11).along.at(-1)!)).toBe(392)
    expect(Math.round(flight(8).along.at(-1)!)).toBe(782)
  })

  test('a wall ahead sends it back at 0.16 of its closing speed', { tag: '@nodata' }, () => {
    // exe: hull-wake.md § The flight's table, a building: e 0.16, mu 0.6
    // (0x412070; 0x43F339..0x43F356).
    const wall: FlightBody = {
      box: { centre: { x: 0, y: -500, z: 420 }, axes: UPRIGHT, half: [2000, 500, 200] },
      building: true
    }
    const query = terrain(() => 0)
    const ground = { height: () => 0, normal: (x: number, z: number) => query.normal(x, z), tileType: () => 0 }
    const hull = startHullFlight({ x: 0, y: -2000 + 1400, z: 0, turn: 0 })
    hull.velocity = { x: 0, y: 0, z: 45 }
    // A TANK unturned is 192 across: its face at 237 is past the wall's at 220.
    stepHullFlight(hull, LEVEL, HULL_SHAPES[TANK], [wall], ground)
    const closing = 45 * (1 - 1 / 128)
    expect(hull.velocity.z).toBeCloseTo(-0.16 * closing, 9)
    // …and the slide, gravity's 10 down the wall, loses mu (1 + e) |vn| of itself,
    // never more than all of it.
    expect(hull.velocity.y).toBeCloseTo(0, 9)
  })
})

test.describe('the normal of a box on a box', () => {
  const box = (x: number, y: number, z: number, half: Oriented['half']): Oriented => ({
    centre: { x, y, z },
    axes: UPRIGHT,
    half
  })

  test('the hit box\'s face the moved one came through answers, out of the hit one', { tag: '@nodata' }, () => {
    // exe: movement/box-box.md § What the record says — B out toward A.
    const hit = box(0, 0, 0, [100, 100, 100])
    expect(contactNormal(box(190, 10, 5, [100, 100, 100]), hit)).toEqual({ x: 1, y: 0, z: 0 })
    expect(contactNormal(box(5, 10, -190, [100, 100, 100]), hit)!.z).toBe(-1)
    expect(contactNormal(box(5, -190, 10, [100, 100, 100]), hit)!.y).toBe(-1)
    expect(contactNormal(box(300, 0, 0, [100, 100, 100]), hit)).toBeNull()
  })

  test('a small box swallowed whole answers off the face nearest its centre', { tag: '@nodata' }, () => {
    // exe: movement/box-box.md, 0x402BE5 — B in A: A's face nearest B, negated.
    const n = contactNormal(box(0, 0, 0, [400, 400, 400]), box(0, 0, 300, [10, 10, 10]))!
    expect(n.z).toBe(-1)
  })
})

/** A TANK's record at (x, z), field 12 "use the row" (255): 150 points. */
const record = (id: number, x: number, z: number): MapObject => {
  const fields = new Array<number>(31).fill(0)
  fields[12] = 255
  return {
    id,
    name: 'TANK',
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

interface Scene {
  core: BattleCore
  tank: Building
  driver: Pig
  /** The pig on its way home. */
  runner: Pig
  heard: BattleEvent[]
  flung: Pig['id'][]
  walking: Set<Pig['id']>
  points: () => number
  hulls: ReturnType<typeof createHulls>
  obstacles: ObstacleField
}

/** A TANK set down at (0, z) pointing north with its driver inside, and a pig of
 * the other side at (0, at). `walking` is who is on the way home. */
const scene = (z: number, at: number, tile: number = 0): Scene => {
  const query = terrain(() => 0, () => ({ type: tile }))
  const objects = [record(7, 0, z)]
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['driver'] },
      { name: 'B', pigNames: ['runner'] }
    ],
    spawns: [
      { x: 400, z, heading: 0, pigClass: 0 },
      { x: 0, z: at, heading: Math.PI, pigClass: 0 }
    ]
  })
  const driver = game.players[0].pigs[0]
  const runner = game.players[1].pigs[0]
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const indoors = createIndoors(objects, () => {}, () => 0)
  const obstacles = new ObstacleField(objects)
  const tank = indoors.all()[0]
  indoors.driveTo(tank, { ...tank.box, turn: hullTurn(NORTH) }, [])
  indoors.driveTo(tank, setDownInPlace(tank, setDownGround(cellsOf(query))), [])
  obstacles.moveTo(tank.id, colliderBox(tank))
  indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, 0))
  const hulls = createHulls({ objects, mounts: () => indoors.all() }, emit)
  const flung: Pig['id'][] = []
  const walking = new Set([runner.id])
  const core = {
    game,
    query,
    scenery: { obstacles, remaining: (): never[] => [], pickupModel: () => null, counting: () => false },
    woken: { drawn: (): never[] => [] },
    targets: [],
    airDrops: { live: (): never[] => [] },
    corpses: { playingOut: (): boolean => false, takeSpin: (): number => 0 },
    revival: { revive: () => {} },
    holds: createLaunchHolds(),
    ejects: { climbingIn: (): boolean => false },
    indoors,
    hulls,
    tumbles: { fling: (pig: Pig) => void flung.push(pig.id), has: () => false, flight: () => undefined },
    walkHome: { walking: (pig: Pig) => walking.has(pig.id) },
    everyone: () => game.players.flatMap((player) => player.pigs),
    intent: { walk: 1, turn: 0 },
    emit,
    random: seeded(3),
    training: false,
    state: { spent: false, walkAway: null, wade: null, settle: null }
  } as unknown as BattleCore
  const points = (): number => hulls.standing()[0].hull.health / DAMAGE_UNIT
  return { core, tank, driver, runner, heard, flung, walking, points, hulls, obstacles }
}

const fly = (one: Scene): void => flyHulls(one.core, FRAME_SECONDS)

/** Fly it until it rests; the frames that took. */
const flyOut = (one: Scene): number => {
  let frames = 0
  while (one.tank.flight !== null && frames < 200) {
    fly(one)
    frames++
  }
  return frames
}

test.describe('R1 a hull driven into a pig walking home', () => {
  // A TANK's nose is 352 ahead of its centre and a pig's box 80 deep: 10 short of
  // touching, so the next frame's 32 does.
  const NEAR = 352 + 80 + 10

  test('the pig is not knocked over; the hull flies from it, turning, a point down', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + NEAR)
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    // exe: hull-wake.md, 0x477539 — the arm returns before the ram: no throw, no
    // twenty points, and no attack to spend the turn on.
    expect(one.flung).toEqual([])
    expect(one.heard.filter((event) => event.kind === 'damaged')).toEqual([
      // exe: 0x47752F, 0x49A20E — 0x80, one point, its number over the hull.
      expect.objectContaining({ amount: 1, structure: true })
    ])
    expect(one.points()).toBe(149)
    expect(one.core.state.spent).toBe(false)
    expect(one.walking.has(one.runner.id)).toBe(true)

    // exe: 0x47751F — 64 a frame, 45 degrees up, along the bearing from the pig.
    const { velocity } = one.tank.flight!
    expect(velocity.z).toBeCloseTo(-64 * Math.SQRT1_2, 9)
    expect(velocity.y).toBeCloseTo(-64 * Math.SQRT1_2, 9)
    expect(velocity.x).toBeCloseTo(0, 9)

    const turn = one.tank.box.turn
    fly(one)
    // exe: 0x49A87D..0x49A895 — one to twenty-five 4096ths a frame, the same
    // every frame.
    const { spin } = one.tank.flight!
    expect(Math.abs(spin)).toBeGreaterThanOrEqual(1)
    expect(Math.abs(spin)).toBeLessThanOrEqual(25)
    fly(one)
    expect(one.tank.flight!.spin).toBe(spin)
    expect(one.tank.flight!.turn - turn).toBeCloseTo((2 * spin * 2 * Math.PI) / 4096, 9)
    flyOut(one)
    // exe: hull-wake.md § The flight on flat ground — some 480 out, and one point
    // for the one touch.
    expect(11000 - one.tank.box.z).toBeGreaterThan(440)
    expect(11000 - one.tank.box.z).toBeLessThan(520)
    expect(one.points()).toBe(149)
  })

  test('a settling hull that meets one is thrown as well', { tag: '@nodata' }, () => {
    // exe: hull-wake.md § When a pig in state 2 meets a hull — the gather runs
    // while it settles after a stop too (0x49D5FA → 0x49D679).
    const one = scene(11000, 11000 + 352 + 75)
    one.tank.lean.settling = true
    leanHulls(one.core, FRAME_SECONDS)
    expect(one.tank.flight).not.toBeNull()
    expect(one.points()).toBe(149)
  })

  test('UNCHANGED: a pig that is not walking home is run over, and the hull stays down', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + NEAR)
    one.walking.clear()
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    // exe: objects/vehicle-ram.md, 0x4780BB — the ram: the throw, and a blow that
    // spends the turn.
    expect(one.flung).toEqual([one.runner.id])
    expect(one.core.state.spent).toBe(true)
    expect(one.tank.flight).toBeNull()
    expect(one.points()).toBe(150)
  })
})

test.describe('R2 the last point', () => {
  test('a hull with one point left is wrecked by the touch', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + 352 + 80 + 10)
    one.hulls.standing()[0].hull.health = DAMAGE_UNIT
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    // exe: 0x49A2D8..0x49A2E4 — under a point left: zeroed, the wreck state. What
    // the wreck does is unit/hullWreck.spec.ts's.
    expect(one.hulls.due().map(({ hull }) => [hull.id, hull.health, hull.wrecked])).toEqual([[7, 0, true]])
  })
})

test.describe('R3 in the air', () => {
  const touched = (tile?: number): Scene => {
    const one = scene(11000, 11000 + 352 + 80 + 10, tile)
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    return one
  }

  test('it does not sink, and nothing charges it for the landing', { tag: '@nodata' }, () => {
    // exe: hull-wake.md § No water while awake (0x49A86D, 0x49DF16): a TANK over
    // water a resting one loses a point a frame in (0x49C53A).
    const one = touched(WATER)
    const water = createHullWater({ hulls: one.hulls, mounts: () => one.core.indoors.all(), query: one.core.query })
    let frames = 0
    while (one.tank.flight !== null && frames < 200) {
      fly(one)
      frames++
      if (one.tank.flight === null) break
      water.update(FRAME_SECONDS)
      expect(water.holding(), `frame ${frames}`).toBe(false)
    }
    expect(frames).toBeGreaterThan(12)
    // The touch's one point and nothing for the fall.
    expect(one.points()).toBe(149)
  })

  test('it neither settles nor is set down until it rests, the driver carried with it', { tag: '@nodata' }, () => {
    const one = touched()
    fly(one)
    fly(one)
    const at = { ...one.tank.box }
    leanHulls(one.core, FRAME_SECONDS)
    // exe: 0x49A86D → 0x49A873 — the airborne arm instead of the drive wrapper,
    // whose the settle is.
    expect({ ...one.tank.box }).toEqual(at)
    expect(one.driver.position.x).toBe(one.tank.box.x)
    expect(one.driver.position.z).toBe(one.tank.box.z)
    // A round and a pig meet it where it is.
    const body = one.obstacles.obstacles.find((box) => box.id === 7)!
    expect((body.top + body.bottom) / 2).toBeCloseTo(mountCentre(one.tank).y, 9)
    expect(mountCentre(one.tank).y).toBeLessThan(-96)
  })

  test('landed, it settles and drives again where it landed', { tag: '@nodata' }, () => {
    const one = touched()
    flyOut(one)
    expect(one.tank.flight).toBeNull()
    const rested = { x: one.tank.box.x, z: one.tank.box.z }
    // The settle the drive had raised (`[veh+0x1A4]`, 0x49D5EB) goes on once the
    // body is asleep (0x49D5FA), so a hull that was driven is set down: 96 over
    // the ground (0x49E720).
    for (let frame = 0; frame < 50; frame++) leanHulls(one.core, FRAME_SECONDS)
    expect(mountCentre(one.tank).y).toBeCloseTo(-96, 0)
    expect({ x: one.tank.box.x, z: one.tank.box.z }).toEqual(rested)
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    expect(Math.hypot(one.tank.box.x - rested.x, one.tank.box.z - rested.z)).toBeGreaterThan(28)
  })

  test('every wait for things to stop moving waits for it', { tag: '@nodata' }, () => {
    // exe: turns/aftermath.md, 0x415420 — a frame is quiet only with the awake
    // list empty.
    const one = touched()
    expect(hullsAloft(one.core.indoors)).toBe(true)
    const idle = {
      ...one.core,
      guided: { live: () => false },
      homing: { live: () => false },
      airships: { holding: () => false },
      hullWater: { holding: () => false },
      buildings: { holding: () => false },
      walkHome: { waiting: () => 0 },
      madRun: { holding: () => false },
      corpses: { playing: () => 0 },
      wokenCrates: { awake: () => 0, sinking: () => false },
      pickupDamage: { counting: () => false },
      woken: { awake: () => 0, counting: () => false }
    } as unknown as BattleCore
    expect(settling(idle)).toBe(true)
    flyOut(one)
    expect(hullsAloft(one.core.indoors)).toBe(false)
  })
})

test.describe('a pig that runs into a hull', () => {
  test('a PARKED hull hops out of its stand and rests on its box, not set down', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + 352 + 80 + 10)
    runIntoHull(one.core, one.runner, { x: 0, y: 0, z: one.runner.position.z - 52 })
    // exe: hull-wake.md, 0x46B753 — the pump runs before the step's answer.
    expect(one.points()).toBe(149)
    const before = mountCentre(one.tank).y
    fly(one)
    // exe: § The flight — about 95 on its first step (0x40E875..0x40E8C2).
    expect(before - one.tank.flight!.y).toBeGreaterThan(93)
    expect(before - one.tank.flight!.y).toBeLessThan(97)
    flyOut(one)
    for (let frame = 0; frame < 10; frame++) leanHulls(one.core, FRAME_SECONDS)
    // exe: § It sleeps at its box's height — about 190 over flat ground, until it
    // is driven (0x49D5DA..0x49D602).
    expect(-mountCentre(one.tank).y).toBeGreaterThan(185)
    expect(-mountCentre(one.tank).y).toBeLessThan(200)
  })

  test('a step short of it, and a pig on no walk home, touch nothing', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + 352 + 80 + 10)
    runIntoHull(one.core, one.runner, { x: 0, y: 0, z: one.runner.position.z - 5 })
    expect(one.tank.flight).toBeNull()
    expect(one.points()).toBe(150)
  })

  test('one touch a frame, and another point for each touch after', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + 352 + 80 + 10)
    const step = (): void => runIntoHull(one.core, one.runner, { x: 0, y: 0, z: one.tank.flight?.z ?? 11000 })
    step()
    // The remake's smaller steps inside one exe frame are one touch.
    step()
    expect(one.points()).toBe(149)
    fly(one)
    step()
    // exe: hull-wake.md § A second touch (0x47751F, 0x47752F) — no count is kept.
    expect(one.points()).toBe(148)
  })

  test('a frame the world step finds it costs two', { tag: '@nodata' }, () => {
    const one = scene(11000, 11000 + 352 + 80 + 10)
    runIntoHull(one.core, one.runner, { x: 0, y: 0, z: one.runner.position.z - 52 })
    // Under the hull's nose where its first step leaves it.
    one.runner.position.z = 11000 + 250
    fly(one)
    // exe: hull-wake.md § A second touch — the step's sweep (0x416896) and the
    // airborne gather of the same frame (0x49E86B).
    expect(one.points()).toBe(149 - 2)
    // …and the flight starts over from where it is.
    expect(one.tank.flight!.velocity.y).toBeCloseTo(-64 * Math.SQRT1_2, 9)
  })

  test('the walk home itself tells of the step that meets it', { tag: '@nodata' }, () => {
    // The pig stands past the line its fifty frames and sets off for the tile
    // centre ahead (`terrain/boundary.md`); the hull is driven up into its way
    // once it has, since the search passes over a tile a hull stands on.
    const one = scene(5000, 12800)
    one.runner.position.x = 256
    const home = createWalkHome({
      pigs: () => [one.runner],
      query: one.core.query,
      obstacles: one.obstacles,
      training: false,
      riding: () => false,
      outOfPhysics: (pig) => pig.gone,
      tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
      wear: () => {},
      worn: () => null,
      soaked: () => 0,
      mad: () => false,
      asks: () => null,
      emit: () => {}
    })
    const core = { ...one.core, walkHome: home } as unknown as BattleCore
    const frame = (): void =>
      home.update(FRAME_SECONDS, {
        acting: null,
        walkAway: false,
        loco: createLocomotion(core.query, 0, 0, 0),
        fall: () => {},
        stepsTo: (pig, at) => runIntoHull(core, pig, at)
      })
    let frames = 0
    while (!home.walking(one.runner) && frames++ < 100) frame()
    // Its back face ends 100 past the pig's front; the centre is inside ±12287,
    // where the drive holds it (0x49BC3D).
    const pose = { ...one.tank.box, x: 256, z: one.runner.position.z - 80 - 352 - 100 }
    one.core.indoors.driveTo(one.tank, pose, [])
    one.obstacles.moveTo(one.tank.id, colliderBox(one.tank))
    while (one.tank.flight === null && frames++ < 400) frame()
    expect(one.tank.flight, 'the pig never met the hull').not.toBeNull()
    expect(home.walking(one.runner)).toBe(true)
    expect(one.runner.health).toBeGreaterThan(0)
    expect(one.points()).toBe(149)
    // Inward, away from a pig outside the line.
    expect(one.tank.flight!.velocity.z).toBeLessThan(-40)
  })
})

test('a hull carried past ±15871 is put back and wrecked', { tag: '@nodata' }, () => {
  const one = scene(15860, 15860 - 440)
  runIntoHull(one.core, one.runner, { x: 0, y: 0, z: 15860 - 400 })
  fly(one)
  // exe: 0x49A8C3..0x49A98C, 0x49A9BA, 0x49E1B7 — back where it was, the wreck
  // state; and the acting pig in it loses its turn (0x49E1A2).
  expect(one.tank.flight!.z).toBe(15860)
  expect(one.hulls.standing()[0].hull.wrecked).toBe(true)
  expect(one.core.state.spent).toBe(true)
})
