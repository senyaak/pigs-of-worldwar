// THE BARREL — the gun model hung on a building or a vehicle (lib/game/barrel.ts),
// the carrier that turns it (lib/game/gunTurn.ts), and the round that leaves
// from its tip. Pure, no Electron.
//
// Every number here is `objects/barrels.md`'s: the four carriers that build one,
// the rows at 0x4C2D60, the attach at 0x43E7B0 and the tip at 0x43EC90.

import { test, expect } from '@playwright/test'

import {
  CARRIER_CLEAR_FRAMES,
  barrelModels,
  barrelOf,
  barrelOfRecord,
  barrelTilt,
  barrelTip,
  carrierHeading,
  clearsCarrier,
  shotHeading
} from '../src/lib/game/barrel'
import type { BarrelRow } from '../src/lib/game/barrel'
import { createBullets } from '../src/lib/game/bullets'
import { createLobs } from '../src/lib/game/lobs'
import { GUN_TURN, GUN_TURN_SCALE, buildingTurns, gunTurnStep } from '../src/lib/game/gunTurn'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { readyAim } from '../src/lib/game/aim'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { provingGroundObjects } from '../src/lib/game/provingGround'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** A box at the origin, its centre 1000 up, turned `turn`. */
const box = (turn = 0): Obstacle => ({
  id: 1,
  x: 0,
  z: 0,
  top: -1200,
  bottom: -800,
  halfX: 448,
  halfZ: 448,
  turn,
  sloped: false,
  surface: null
})

/** The row, or the spec fails on the carrier having none. */
const rowOf = (row: BarrelRow | null): BarrelRow => {
  if (!row) throw new Error('no barrel where the note gives one')
  return row
}

/** One of the proving ground's copies of a shipped record (lib/game/provingSources.ts). */
const record = (name: string): MapObject => {
  const found = provingGroundObjects().find((one) => one.name === name)
  if (!found) throw new Error(`the proving ground places no ${name}`)
  return found
}

test.describe('who gets which', () => {
  test('four carriers, each its own model and row', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — the constructor's four callers (0x43F574,
    // 0x43F49F, 0x499BED, 0x499B6E) and the rows at 0x4C2D60 they index.
    expect(barrelOf('building', 1)).toEqual({ model: 'BIGBAR', forward: -256, up: -96, tip: 819 })
    expect(barrelOf('building', 4)).toEqual({ model: 'PILLBAR', forward: 320, up: 96, tip: 150 })
    expect(barrelOf('vehicle', 1)).toEqual({ model: 'AMPHGUN', forward: 96, up: 128, tip: 122 })
    expect(barrelOf('vehicle', 3)).toEqual({ model: 'TANBAR', forward: 216, up: 128, tip: 67 })
  })

  test('the tents, the shelter, the carriers and the boat have none', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — the building's test at 0x43F4AB, and the vehicle
    // constructor leaving `[veh+0xA0]` zero (0x499A5A).
    for (const kind of [2, 3, 5, 6]) expect(barrelOf('building', kind), `building ${kind}`).toBeNull()
    for (const kind of [0, 2, 4, 5, 6]) expect(barrelOf('vehicle', kind), `vehicle ${kind}`).toBeNull()
  })

  test('a record names its carrier, and the loader reads the barrel beside it', { tag: '@nodata' }, () => {
    expect(barrelOfRecord('PILLBOX')?.model).toBe('PILLBAR')
    expect(barrelOfRecord('tank')?.model).toBe('TANBAR')
    expect(barrelOfRecord('SHELTER')).toBeNull()
    expect(barrelOfRecord('CARRY')).toBeNull()
    expect(barrelOfRecord('CRATE1')).toBeNull()
    expect(barrelModels(['PILLBOX', 'PILLBOX', 'TANK', 'SHELTER', 'CRATE1']).sort()).toEqual(['PILLBAR', 'TANBAR'])
  })
})

test.describe('where it hangs, and where its tip is', () => {
  test('level, the tip is the hinge plus the tip down the carrier\'s +x', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — attach 0x43E7B0: the carrier's position plus its
    // matrix times (forward, up, 0); the tip 0x43EC90: plus (tip, 0, 0). An
    // unturned box's +x is game +x (lib/game/obstacles.ts).
    const pillbox = rowOf(barrelOf('building', 4))
    const at = barrelTip(box(), pillbox, 0)
    expect(at.x).toBeCloseTo(320 + 150)
    expect(at.z).toBeCloseTo(0)
    // Y counts DOWN: 96 up from a centre at −1000.
    expect(at.y).toBeCloseTo(-1000 - 96)
  })

  test('a tilt lifts the tip about the hinge, and the hinge stays', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — 0x43EA16..0x43EAF6, a positive angle lifts it,
    // and 0x200 is 45 degrees of the 4096-unit circle.
    const pillbox = rowOf(barrelOf('building', 4))
    const up = barrelTip(box(), pillbox, 0x200)
    expect(up.x).toBeCloseTo(320 + 150 * Math.SQRT1_2)
    expect(up.y).toBeCloseTo(-1000 - 96 - 150 * Math.SQRT1_2)
    const down = barrelTip(box(), pillbox, -0x200)
    expect(down.y).toBeCloseTo(-1000 - 96 + 150 * Math.SQRT1_2)
  })

  test('it has no yaw of its own: the carrier\'s turn takes it round', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — "It has no yaw of its own"; the box's +x runs
    // along (cos turn, −sin turn) (lib/game/obstacles.ts).
    const tank = rowOf(barrelOf('vehicle', 3))
    const turned = barrelTip(box(-Math.PI / 2), tank, 0)
    expect(turned.x).toBeCloseTo(0)
    expect(turned.z).toBeCloseTo(216 + 67)
  })

  test('a big gun hangs BEHIND and BELOW its centre and reaches past its carriage', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — BIGBAR's row: forward −256, up −96, tip 819, so
    // the tip reaches 563 from the centre, past a carriage of 550.
    const big = rowOf(barrelOf('building', 1))
    const at = barrelTip(box(), big, 0)
    expect(at.x).toBeCloseTo(563)
    expect(at.y).toBeCloseTo(-1000 + 96)
  })

  test('a pillbox\'s tip is past its own wall, and a tank\'s is inside its hull', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — "A pillbox's barrel reaches 470 from the centre,
    // past a wall at 450", and TANBAR's 67 "stops short", "the round is born
    // inside it". Held against the shipped records' own boxes.
    const pillbox = boxOf(record('PILLBOX'))
    const pillTip = barrelTip(pillbox, rowOf(barrelOf('building', 4)), 0)
    expect(Math.hypot(pillTip.x - pillbox.x, pillTip.z - pillbox.z)).toBeGreaterThan(pillbox.halfX)
    const tank = boxOf(record('TANK'))
    const tankTip = barrelTip(tank, rowOf(barrelOf('vehicle', 3)), 0)
    expect(Math.hypot(tankTip.x - tank.x, tankTip.z - tank.z)).toBeLessThan(tank.halfX)
  })
})

test.describe('what moves the tilt', () => {
  test('an emplaced gun\'s aim is the tilt; anything else levels it', { tag: '@nodata' }, () => {
    // exe: weapons/emplaced.md 0x440200 — a skill whose +0x15 byte is zero
    // levels it; objects/barrels.md 0x4692AE — putting the weapon away levels it.
    expect(barrelTilt(45, 300)).toBe(300)
    expect(barrelTilt(49, 1024)).toBe(1024)
    expect(barrelTilt(61, 300), 'BUILDING INOUT does not aim').toBe(0)
    expect(barrelTilt(null, 300), 'nothing in hand').toBe(0)
  })

  test('taking one up JUMPS it: level for the pillbox\'s two, 45° up for the tank\'s', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — `Pig::ReadyWeapon`, 0x46927C for 45 and 46 and
    // 0x46922E for a vehicle: no tween, straight to the angle.
    expect(barrelTilt(45, readyAim(45))).toBe(0)
    expect(barrelTilt(46, readyAim(46))).toBe(0)
    for (const skill of [47, 48, 49]) expect(barrelTilt(skill, readyAim(skill)), `${skill}`).toBe(0x200)
  })
})

test.describe('left and right turn the whole carrier', () => {
  test('only the big gun and the pillbox turn', { tag: '@nodata' }, () => {
    // exe: objects/buildings.md, 0x4402CC — kind less one of 0 or 3, or return.
    expect(buildingTurns(1)).toBe(true)
    expect(buildingTurns(4)).toBe(true)
    for (const kind of [2, 3, 5, 6]) expect(buildingTurns(kind), `kind ${kind}`).toBe(false)
  })

  test('at a quarter of a pig\'s turn', { tag: '@nodata' }, () => {
    // exe: objects/buildings.md, 0x4402DD — the request over four.
    expect(GUN_TURN_SCALE).toBe(1 / 4)
    expect(GUN_TURN).toBeCloseTo(TURN_SPEED / 4)
    expect(gunTurnStep(1, 1, 2)).toBeCloseTo(1 + (TURN_SPEED / 4) * 2)
    expect(gunTurnStep(1, -1, 2)).toBeCloseTo(1 - (TURN_SPEED / 4) * 2)
    expect(gunTurnStep(1, 0, 2)).toBe(1)
  })
})

test.describe('the round leaves through its own carrier', () => {
  test('its own carrier is passed for ten frames, and nothing else is', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — the carrier's body is out of the physics for
    // the ten frames of `[pig+0x1A2]` (0x476D0F, 0x46D19A).
    expect(CARRIER_CLEAR_FRAMES).toBe(10)
    expect(clearsCarrier(7, 7, 0)).toBe(true)
    expect(clearsCarrier(7, 7, 9.9)).toBe(true)
    expect(clearsCarrier(7, 7, 10)).toBe(false)
    expect(clearsCarrier(7, 8, 0), 'another box').toBe(false)
    expect(clearsCarrier(undefined, 7, 0), 'a round out of a hand').toBe(false)
  })

  /** A pillbox's gun tilted 45° up, its tip inside its own walls, fired with
   * `carrier` as the box it passes out through. */
  const fireFromPillbox = (carrier: number): { live: number; events: BattleEvent[]; out: boolean } => {
    const pillbox = record('PILLBOX')
    const field = boxOf(pillbox)
    const from = barrelTip(field, rowOf(barrelOf('building', 4)), 0x200)
    const events: BattleEvent[] = []
    const gunner = {
      id: 99,
      position: { x: field.x, y: (field.top + field.bottom) / 2, z: field.z },
      body: NO_BODY,
      // The pig is seated at the building's own heading (lib/game/battle/gun.ts).
      heading: field.turn + Math.PI / 2,
      holding: 45,
      health: 100
    } as unknown as Pig
    const bullets = createBullets(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([pillbox]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => null },
        random: () => 0.5
      },
      (event) => events.push(event)
    )
    expect(bullets.fire(gunner, 0x200, { from, heading: carrierHeading(field), carrier })).toBe(true)
    const live = bullets.live().length
    for (let step = 0; step < 30 && bullets.live().length > 0; step++) bullets.update(1 / 60)
    const last = bullets.live()[0]
    const out = last !== undefined && Math.hypot(last.x - field.x, last.z - field.z) > field.halfX
    return { live, events, out }
  }

  test('a pillbox tilted up has its tip inside its own walls', { tag: '@nodata' }, () => {
    const field = boxOf(record('PILLBOX'))
    const from = barrelTip(field, rowOf(barrelOf('building', 4)), 0x200)
    expect(Math.hypot(from.x - field.x, from.z - field.z)).toBeLessThan(field.halfX)
    expect(from.y).toBeGreaterThan(field.top)
  })

  test('…so its round flies out through them', { tag: '@nodata' }, () => {
    const pillbox = record('PILLBOX')
    const shot = fireFromPillbox(pillbox.id)
    expect(shot.live, 'the round stopped where it was born').toBe(1)
    expect(shot.events.some((one) => one.kind === 'shotLanded'), 'it landed on its own carrier').toBe(false)
    expect(shot.out, 'it is out of the pillbox').toBe(true)
  })

  test('…where the same round from anywhere else stops in the wall', { tag: '@nodata' }, () => {
    const shot = fireFromPillbox(-1)
    expect(shot.live).toBe(0)
    expect(shot.events.find((one) => one.kind === 'shotLanded')).toMatchObject({ hit: 'hard' })
  })
})

test.describe('the round leaves the way the CARRIER points, not the pig', () => {
  /** The (x, z) direction a heading walks along (lib/game/projectile.ts, `fireShot`). */
  const along = (heading: number): { x: number; z: number } => ({ x: Math.sin(heading), z: Math.cos(heading) })
  /** The unit (x, z) direction of a velocity. */
  const flat = (vx: number, vz: number): { x: number; z: number } => {
    const length = Math.hypot(vx, vz)
    return { x: vx / length, z: vz / length }
  }
  /** A pig seated in `field`, facing a quarter turn away from it. */
  const seated = (field: Obstacle, holding: number): Pig =>
    ({
      id: 99,
      position: { x: field.x, y: (field.top + field.bottom) / 2, z: field.z },
      body: NO_BODY,
      heading: carrierHeading(field) + Math.PI / 2,
      holding,
      health: 100
    }) as unknown as Pig

  test("the carrier's heading runs along its box's +x, the way its barrel hangs", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — the barrel has no yaw of its own and hangs
    // along the carrier's +x, which is (cos turn, −sin turn) in game (x, z)
    // (lib/game/obstacles.ts); 0x43EB70 at 0x43EC39 turns the matrix's yaw
    // back into the bearing the round is fired along.
    for (const turn of [0, 1, -Math.PI / 2, 2.5]) {
      const way = along(carrierHeading(box(turn)))
      expect(way.x, `turn ${turn}`).toBeCloseTo(Math.cos(turn))
      expect(way.z, `turn ${turn}`).toBeCloseTo(-Math.sin(turn))
    }
  })

  test("a TANK's round leaves along its hull and barrel, with the pig facing elsewhere", { tag: '@nodata' }, () => {
    // exe: weapons/emplaced.md and objects/barrels.md § The round, 0x47B7D2 —
    // the tank's arms take the bearing off the barrel object,
    // `0x43EB70` against `[[pig+0x170]+0xA0]`; objects/vehicles.md § The
    // turret, 0x49B6E0 — the barrel does not swing on the hull. The pig's own
    // facing is read by none of it.
    const tank = record('TANK')
    const field = boxOf(tank)
    const pig = seated(field, 47)
    const lobs = createLobs(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([tank]),
        mines: { tread: () => false } as never,
        pose: { boneToWorld: () => null },
        random: () => 0
      },
      () => {}
    )
    const from = barrelTip(field, rowOf(barrelOf('vehicle', 3)), 0x200)
    expect(lobs.throwOne(pig, 0x200, 0xfff, { from, heading: carrierHeading(field), carrier: tank.id })).toBe(true)
    const round = lobs.all()[0]
    const went = flat(round.vx, round.vz)
    const hull = along(carrierHeading(field))
    expect(went.x).toBeCloseTo(hull.x)
    expect(went.z).toBeCloseTo(hull.z)
    const facing = along(pig.heading)
    expect(went.x * facing.x + went.z * facing.z, 'not where the pig faces').toBeCloseTo(0)
  })

  test("a PILLBOX's does not change: it leaves along the building's heading", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md § The round and weapons/emplaced.md — the pillbox's
    // two take the building's own yaw, negated (0x47A156..0x47A16F); the pig is
    // seated at that heading (objects/buildings.md, 0x4400B0), so the round
    // left along it before and still does.
    const pillbox = record('PILLBOX')
    const field = boxOf(pillbox)
    const bullets = createBullets(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles: new ObstacleField([pillbox]),
        mines: { tread: () => false },
        pose: { boneToWorld: () => null },
        random: () => 0.5
      },
      () => {}
    )
    const from = barrelTip(field, rowOf(barrelOf('building', 4)), 0)
    const pig = seated(field, 45)
    expect(bullets.fire(pig, 0, { from, heading: carrierHeading(field), carrier: pillbox.id })).toBe(true)
    const round = bullets.live()[0]
    const went = flat(round.vx, round.vz)
    const building = along(carrierHeading(field))
    expect(went.x).toBeCloseTo(building.x)
    expect(went.z).toBeCloseTo(building.z)
  })

  test('a pig on its feet still shoots where it faces', { tag: '@nodata' }, () => {
    // Every other weapon comes out of the pig's own hand (weapons/emplaced.md:
    // only the five emplaced records carry model 0 and attack clip -1).
    const pig = { heading: 1.25 } as unknown as Pig
    expect(shotHeading(pig, undefined)).toBe(1.25)
    expect(shotHeading(pig, { from: { x: 0, y: 0, z: 0 }, heading: -2, carrier: 1 })).toBe(-2)
  })
})
