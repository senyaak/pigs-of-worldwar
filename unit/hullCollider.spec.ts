// R1 R2 (#496) — A HULL'S COLLIDER IS CENTRED ON ITS BODY, 96 over flat
// ground, not on its record box's middle; and the doorway is the body's.
//
// exe: objects/vehicle-collision.md § The body and its box — ONE collider, the
// box class 0x4BC070 resized per kind (0x499CB7..0x499D88: half-extents up 192
// on every ground kind), centred on the body; § Setting the hull down — 0x49E720
// puts the body `[+0x194]/2` = 96 over the highest ground under its probes. So
// on flat ground the box reaches 96 under the ground and 288 over it
// (objects/vehicle-art.md, the table's "box bottom 96 under").
//
// exe: objects/getting-inside.md — the door IN steps to the object's position
// vector `[[obj+0x18]+4]`, its body's (vehicle 0x46A031, 0x46A08B, 0x46A0E3);
// OUT stands the pig at the hull's height `[body+8]` (0x469C7B); the start-inside
// scan measures to the same body position (0x47D652, `[[v+0x18]+4]`).

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { hullOthers } from '../src/lib/game/battle/bodies'
import type { BattleCore } from '../src/lib/game/battle/core'
import { driveHull } from '../src/lib/game/battle/hull'
import { leanHulls } from '../src/lib/game/battle/lean'
import { DOOR_FRAMES, DOOR_STEPS, carryIn, doorwayStart } from '../src/lib/game/doorway'
import { hullTurn } from '../src/lib/game/drive'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { hullContacts } from '../src/lib/game/hullBody'
import type { HullOthers } from '../src/lib/game/hullBody'
import { colliderBox, colliderPose } from '../src/lib/game/hullCollider'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { startingMount } from '../src/lib/game/startInside'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** Every shipped vehicle record's box is 384 high
 * (docs/facts/vehicles/hull-and-world.md, measured over the 61 POGs); a
 * TANK's is 640 long and 384 wide. */
const RECORD_BOX = { x: 640, y: 384, z: 384 }

/** A record standing at (x, z), its box's own middle `y` up (up-positive). On
 * flat ground at 0 a vehicle record stands with its box's bottom on it: y 192. */
const record = (id: number, name: string, x: number, y: number, z: number, box: MapObject['box']): MapObject =>
  ({ id, name, x, y, z, yaw: 0, pitch: 0, roll: 0, shape: 0, box, flags: 0x13f, contents: null }) as unknown as MapObject

const vehicle = (id: number, name: string, x = 0, z = 0): MapObject => record(id, name, x, RECORD_BOX.y / 2, z, RECORD_BOX)

const NORTH = 0
const flat = (): ReturnType<typeof terrain> => terrain(() => 0)
const NONE: HullOthers = { hulls: [], crates: [], pigs: [] }

interface Scene {
  core: BattleCore
  tank: Building
  driver: Pig
  field: ObstacleField
}

/** A TANK at the origin on flat ground, pointing north (+z), set down and its
 * body in the collision world as the engine builds it (lib/game/engine.ts),
 * its driver in it and the walk key down; `more` beside it. */
const scene = (more: MapObject[] = []): Scene => {
  const query = flat()
  const ground = (x: number, z: number): number => query.height(x, z)
  const objects = [vehicle(7, 'TANK'), ...more]
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['driver'] },
      { name: 'B', pigNames: ['far'] }
    ],
    spawns: [
      { x: 300, z: -600, heading: 0, pigClass: 0 },
      { x: 9000, z: 9000, heading: 0, pigClass: 0 }
    ]
  })
  const driver = game.players[0].pigs[0]
  const indoors = createIndoors(objects, () => {}, () => 0)
  const field = new ObstacleField(objects)
  for (const one of indoors.all()) {
    indoors.driveTo(one, { ...one.box, turn: hullTurn(NORTH) }, [])
    indoors.driveTo(one, setDownInPlace(one, ground), [])
    field.moveTo(one.id, colliderBox(one))
  }
  const tank = indoors.all()[0]
  indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
  const core = {
    game,
    query,
    scenery: { obstacles: field, remaining: (): never[] => [], pickupModel: () => null },
    woken: { drawn: (): never[] => [] },
    targets: [],
    airDrops: { live: (): never[] => [] },
    corpses: { playingOut: (): boolean => false, takeSpin: (): number => 0 },
    revival: { revive: () => {} },
    holds: createLaunchHolds(),
    ejects: { climbingIn: (): boolean => false },
    indoors,
    tumbles: { fling: () => {}, flight: () => undefined },
    everyone: () => game.players.flatMap((player) => player.pigs),
    intent: { walk: 1, turn: 0 },
    emit: () => {},
    training: false,
    state: { spent: false }
  } as unknown as BattleCore
  return { core, tank, driver, field }
}

const bodyIn = (field: ObstacleField, id: number): Obstacle => {
  const found = field.obstacles.find((one) => one.id === id)
  if (!found) throw new Error(`no body ${id} in the field`)
  return found
}

test.describe('R1 a hull\'s collider is centred on its body', () => {
  for (const name of ['AMLAUNCH', 'AM_TANK', 'TANK', 'CARRY']) {
    test(`WHEN a set-down ${name} stands on flat ground THEN its collider spans 96 under to 288 over it`, { tag: '@nodata' }, () => {
      const field = new ObstacleField([vehicle(7, name)])
      // exe: objects/vehicle-collision.md, 0x49E720 — the body 96 over the
      // ground; 0x499CB7..0x499D3D — up 192 each way about it on every ground
      // kind. Y-down: 288 over is −288, 96 under is +96. (Was −384 to 0.)
      expect(bodyIn(field, 7).top).toBe(-288)
      expect(bodyIn(field, 7).bottom).toBe(96)
    })
  }

  test('…as the battle builds it, drives it and settles it', { tag: '@nodata' }, () => {
    const one = scene()
    // exe: 0x49E241 — set down as it is built.
    expect(colliderPose(one.tank).y).toBe(-96)
    expect(bodyIn(one.field, 7).top).toBe(-288)
    expect(bodyIn(one.field, 7).bottom).toBe(96)
    // exe: 0x49E7FC — set down on every frame it is driven.
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    expect(one.tank.box.z).toBeGreaterThan(0)
    expect(bodyIn(one.field, 7).top).toBe(-288)
    expect(bodyIn(one.field, 7).bottom).toBe(96)
    // exe: 0x49D649 — and on every frame of the settle.
    one.tank.lean.settling = true
    one.tank.lean.drove = false
    leanHulls(one.core, FRAME_SECONDS)
    expect(bodyIn(one.field, 7).top).toBe(-288)
    expect(bodyIn(one.field, 7).bottom).toBe(96)
  })

  test('…and another hull meets it there', { tag: '@nodata' }, () => {
    const one = scene([vehicle(8, 'AM_TANK', 2000, 0)])
    // exe: objects/vehicle-collision.md § The body and its box — the other
    // vehicle's one collider, centred on its body 96 over the ground.
    const other = hullOthers(one.core).hulls.find((hull) => hull.id === 8)
    expect(other?.pose.y).toBe(-96)
  })
})

test.describe('R1 it touches things at the exe\'s heights', () => {
  /** A deck — a bridge piece — over the hull's way north, its near face 4 past
   * the TANK's nose (352, 0x499D1F), its bottom `over` above the ground. */
  const deck = (over: number): MapObject =>
    record(9, 'DECK', 0, over + 50, 356 + 512, { x: 1024, y: 100, z: 2048 })
  /** A low wall across the same way, 50 high, standing on the ground. */
  const lowWall = (): MapObject => record(9, 'WALL', 0, 25, 356 + 512, { x: 1024, y: 50, z: 2048 })

  /** Whether one frame driven north was taken back. */
  const undone = (more: MapObject): boolean => {
    const one = scene([more])
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    return one.tank.box.z === 0
  }

  test('WHEN it drives under a bridge piece 300 over the ground THEN nothing touches it', { tag: '@nodata' }, () => {
    // exe: 0x49E720, 0x499D1F — its top is 288 over flat ground, so a deck
    // above that is clear (the record box's 384 would have met it).
    expect(undone(deck(300))).toBe(false)
  })

  test('…and one 280 over the ground, under its top, stops it', { tag: '@nodata' }, () => {
    // exe: 0x49E7CE — a solid contact takes the frame back.
    expect(undone(deck(280))).toBe(true)
  })

  test('WHEN it drives at a low wall THEN it is stopped', { tag: '@nodata' }, () => {
    expect(undone(lowWall())).toBe(true)
  })

  test('WHEN a pig or a crate is in its way THEN it touches them up to 288 and not over', { tag: '@nodata' }, () => {
    const one = scene()
    // The TANK as it stands, its nose 352 north of its body (0x499D1F).
    const ahead = colliderPose(one.tank)
    const shape = HULL_SHAPES[one.tank.kind]
    // A pig's box, 160 under its middle (movement/collision-box.md, 0x466F19,
    // 0x479860), just ahead of the nose: on the ground it is touched…
    const pigAt = (bottom: number): HullOthers => ({
      ...NONE,
      pigs: [{ id: 1, x: 0, y: bottom - 160, z: 352 + PIG_SIDE - 8 }]
    })
    expect(hullContacts(one.field, pigAt(0), 7, shape, ahead).pigs).toEqual([1])
    // …with its box's bottom 280 over the ground, under the collider's top…
    expect(hullContacts(one.field, pigAt(-280), 7, shape, ahead).pigs).toEqual([1])
    // …and at 290 over it, past that top, it is not (exe: 0x49E720, 0x499D1F).
    expect(hullContacts(one.field, pigAt(-290), 7, shape, ahead).pigs).toEqual([])
    // A crate (its record's box): on the ground touched, 290 up not.
    const crate = (bottom: number): Obstacle => ({
      id: 2, x: 0, z: 352 + 40, top: bottom - 64, bottom, halfX: 64, halfZ: 64, turn: 0, sloped: false
    })
    expect(hullContacts(one.field, { ...NONE, crates: [crate(0)] }, 7, shape, ahead).touched).toBe(true)
    expect(hullContacts(one.field, { ...NONE, crates: [crate(-290)] }, 7, shape, ahead).touched).toBe(false)
  })
})

test.describe('R2 the doorway is the body\'s', () => {
  const tankOnFlat = (): Building => scene().tank

  test('WHEN a pig gets in THEN it is carried to the body, 96 over the ground', { tag: '@nodata' }, () => {
    const tank = tankOnFlat()
    const from = { x: 1700, y: 0, z: 0 }
    const one = carryIn(tank, from, 54 / 25, false)
    // exe: objects/getting-inside.md, 0x46A031, 0x46A08B, 0x46A0E3 — to the
    // object's position, its body (0x49E720: 96 over the ground). Each step a
    // seventeenth, eighteen of them (0x469FD3, 0x46E148).
    expect(one.vy * one.left).toBeCloseTo(((-96 - from.y) * DOOR_FRAMES) / DOOR_STEPS, 6)
  })

  test('WHEN a pig gets out THEN it starts at the body\'s height', { tag: '@nodata' }, () => {
    const tank = tankOnFlat()
    const footing = createLocomotion(flat(), 0, 0, 0)
    // exe: objects/getting-inside.md, 0x469C7B — the hull's height `[body+8]`.
    expect(doorwayStart(tank, footing).y).toBe(-96)
  })

  test('WHEN a pig starts inside THEN the distance is measured to the body', { tag: '@nodata' }, () => {
    const query = flat()
    const indoors = createIndoors([vehicle(7, 'TANK', 4095, 0)], () => {}, () => 0)
    const tank = indoors.all()[0]
    indoors.driveTo(tank, setDownInPlace(tank, (x, z) => query.height(x, z)), [])
    // exe: objects/getting-inside.md, 0x47D652 — the body's position; nearer
    // than 4096, strictly (0x47D584, 0x47D702). From level with the body it is
    // 4095 away, and boarded (the record box's middle, 96 higher, would be
    // 4096.1 away and out of reach); from 96 over the body it is out.
    expect(startingMount({ x: 0, y: -96, z: 0 }, indoors.all())?.id).toBe(7)
    expect(startingMount({ x: 0, y: -192, z: 0 }, indoors.all())).toBeNull()
  })
})
