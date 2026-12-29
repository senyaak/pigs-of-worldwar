// THE BARREL — the gun model hung on a building or a vehicle (lib/game/barrel.ts),
// the carrier that turns it (lib/game/gunTurn.ts), and the round that leaves
// from its tip. Pure, no Electron.
//
// Every number here is `objects/barrels.md`'s: the four carriers that build one,
// the rows at 0x4C2D60, the attach at 0x43E7B0 and the tip at 0x43EC90.

import { test, expect } from '@playwright/test'

import {
  barrelBearing,
  barrelHinge,
  barrelModels,
  barrelOf,
  barrelOfRecord,
  barrelTilt,
  barrelTip,
  carrierHeading,
  shotAim,
  shotHeading
} from '../src/lib/game/barrel'
import type { BarrelRow } from '../src/lib/game/barrel'
import { createBullets } from '../src/lib/game/bullets'
import { createLobs } from '../src/lib/game/lobs'
import { GUN_TURN, GUN_TURN_SCALE, buildingTurns, gunTurnStep } from '../src/lib/game/gunTurn'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { AIM_UNITS, readyAim } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { HullTilt } from '../src/lib/game/hullFrame'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { mountCentre } from '../src/lib/game/mountCentre'
import type { Point } from '../src/lib/game/pose'
import { provingGroundObjects } from '../src/lib/game/provingGround'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'
import { heldRig } from './launchHoldFixture'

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
  sloped: false
})

/** `box()`'s middle, where a building is drawn from. */
const CENTRE = { x: 0, y: -1000, z: 0 }

/** Where a PILLBOX standing in this box is drawn from (lib/game/mountCentre.ts). */
const pillboxAt = (at: Obstacle): Point => mountCentre({ box: at, mount: 'building', kind: 4 })
/** …and a TANK set down in this box: its body. */
const tankAt = (at: Obstacle): Point => mountCentre({ box: at, mount: 'vehicle', kind: 3 })

/** A hull that does not lean: every building, and a hull on flat ground. */
const LEVEL: HullTilt = { pitch: 0, roll: 0 }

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
    const at = barrelTip(CENTRE, 0, pillbox, 0, LEVEL)
    expect(at.x).toBeCloseTo(320 + 150)
    expect(at.z).toBeCloseTo(0)
    // Y counts DOWN: 96 up from a centre at −1000.
    expect(at.y).toBeCloseTo(-1000 - 96)
  })

  test("the hinge is the row's forward and up through the carrier, and a tilt does not move it", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — attach 0x43E7B0 puts the barrel's body at the
    // carrier's position plus its matrix times (forward, up, 0); the tilt only
    // turns it (0x43EA16..0x43EAF6). PILLBAR, row 2: 320 forward, 96 up.
    const pillbox = rowOf(barrelOf('building', 4))
    const hinge = barrelHinge(CENTRE, 0, pillbox, LEVEL)
    expect(hinge.x).toBeCloseTo(320)
    expect(hinge.y).toBeCloseTo(-1000 - 96)
    expect(hinge.z).toBeCloseTo(0)
    // …and the tip is the tip's 150 down the barrel from it, whatever the tilt.
    for (const tilt of [0, 0x200, -0x200]) {
      const tip = barrelTip(CENTRE, 0.4, pillbox, tilt, LEVEL)
      const turned = barrelHinge(CENTRE, 0.4, pillbox, LEVEL)
      expect(Math.hypot(tip.x - turned.x, tip.y - turned.y, tip.z - turned.z)).toBeCloseTo(150)
    }
    // A TANK's on a hull pitched nose-up turns up with the hull (0x43E916).
    const tank = rowOf(barrelOf('vehicle', 3))
    const pitched = barrelHinge(CENTRE, 0, tank, { pitch: 0x100, roll: 0 })
    const level = barrelHinge(CENTRE, 0, tank, LEVEL)
    expect(Math.hypot(pitched.x - level.x, pitched.y - level.y)).toBeGreaterThan(10)
    expect(Math.hypot(pitched.x - CENTRE.x, pitched.y - CENTRE.y)).toBeCloseTo(Math.hypot(216, 128))
  })

  test('a tilt lifts the tip about the hinge, and the hinge stays', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — 0x43EA16..0x43EAF6, a positive angle lifts it,
    // and 0x200 is 45 degrees of the 4096-unit circle.
    const pillbox = rowOf(barrelOf('building', 4))
    const up = barrelTip(CENTRE, 0, pillbox, 0x200, LEVEL)
    expect(up.x).toBeCloseTo(320 + 150 * Math.SQRT1_2)
    expect(up.y).toBeCloseTo(-1000 - 96 - 150 * Math.SQRT1_2)
    const down = barrelTip(CENTRE, 0, pillbox, -0x200, LEVEL)
    expect(down.y).toBeCloseTo(-1000 - 96 + 150 * Math.SQRT1_2)
  })

  test('it has no yaw of its own: the carrier\'s turn takes it round', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — "It has no yaw of its own"; the box's +x runs
    // along (cos turn, −sin turn) (lib/game/obstacles.ts).
    const tank = rowOf(barrelOf('vehicle', 3))
    const turned = barrelTip(CENTRE, -Math.PI / 2, tank, 0, LEVEL)
    expect(turned.x).toBeCloseTo(0)
    expect(turned.z).toBeCloseTo(216 + 67)
  })

  test('a big gun hangs BEHIND and BELOW its centre and reaches past its carriage', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — BIGBAR's row: forward −256, up −96, tip 819, so
    // the tip reaches 563 from the centre, past a carriage of 550.
    const big = rowOf(barrelOf('building', 1))
    const at = barrelTip(CENTRE, 0, big, 0, LEVEL)
    expect(at.x).toBeCloseTo(563)
    expect(at.y).toBeCloseTo(-1000 + 96)
  })

  test('a pillbox\'s tip is past its own wall, and a tank\'s is inside its hull', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — "A pillbox's barrel reaches 470 from the centre,
    // past a wall at 450", and TANBAR's 67 "stops short", "the round is born
    // inside it". Held against the shipped records' own boxes.
    const pillbox = boxOf(record('PILLBOX'))
    const pillTip = barrelTip(pillboxAt(pillbox), pillbox.turn, rowOf(barrelOf('building', 4)), 0, LEVEL)
    expect(Math.hypot(pillTip.x - pillbox.x, pillTip.z - pillbox.z)).toBeGreaterThan(pillbox.halfX)
    const tank = boxOf(record('TANK'))
    const tankTip = barrelTip(tankAt(tank), tank.turn, rowOf(barrelOf('vehicle', 3)), 0, LEVEL)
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
  /** A pillbox's gun tilted 45° up, its tip inside its own walls, fired with
   * `carrier` as the box it passes out through. */
  const fireFromPillbox = (carrier: number): { live: number; events: BattleEvent[]; out: boolean } => {
    const pillbox = record('PILLBOX')
    const field = boxOf(pillbox)
    const from = barrelTip(pillboxAt(field), field.turn, rowOf(barrelOf('building', 4)), 0x200, LEVEL)
    const events: BattleEvent[] = []
    const gunner = {
      id: 99,
      position: { x: field.x, y: (field.top + field.bottom) / 2, z: field.z },
      body: NO_BODY,
      // The pig is seated at the building's own heading (lib/game/indoors.ts).
      heading: field.turn + Math.PI / 2,
      holding: 45,
      health: 100
    } as unknown as Pig
    const obstacles = new ObstacleField([pillbox])
    const held = heldRig(obstacles)
    const bullets = createBullets(
      {
        pigs: () => [],
        targets: [],
        present: () => true,
        training: false,
        query: terrain(() => 0),
        obstacles,
        mines: { tread: () => false },
        pose: { boneToWorld: () => null },
        holds: held.holds,
        random: () => 0.5
      },
      (event) => events.push(event)
    )
    // Sent back through the pillbox, level: a round that is out of a box by the end of
    // its first frame is not met by it whosever it is, and up the barrel it is out by then
    // (exe: weapons/fire/muzzle-in-box.md).
    const { heading } = barrelBearing('building', field, 0x200, LEVEL)
    expect(bullets.fire(gunner, 0x200, { from, heading: heading + Math.PI, aim: 0, carrier })).toBe(true)
    // 45 fires a burst whose first round leaves on frame 20, not at the press
    // (weapons/fire/burst.md, 0x479CC7): step to that round.
    const step = (): void => held.step(() => bullets.update(FRAME_SECONDS))
    for (let i = 0; i < 80 && !events.some((one) => one.kind === 'fired'); i++) step()
    const live = bullets.live().length
    for (let i = 0; i < 12 && bullets.live().length > 0; i++) step()
    const last = bullets.live()[0]
    const out = last !== undefined && Math.hypot(last.x - field.x, last.z - field.z) > field.halfX
    return { live, events, out }
  }

  test('a pillbox tilted up has its tip inside its own walls', { tag: '@nodata' }, () => {
    const field = boxOf(record('PILLBOX'))
    const from = barrelTip(pillboxAt(field), field.turn, rowOf(barrelOf('building', 4)), 0x200, LEVEL)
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
    // Born inside them, it is met where its first frame ends, still inside
    // (exe: movement/sweep-point-mover.md, 0x4063A2).
    expect(shot.out, 'it is out of the pillbox').toBe(false)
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
    const from = barrelTip(tankAt(field), field.turn, rowOf(barrelOf('vehicle', 3)), 0x200, LEVEL)
    expect(
      lobs.throwOne(pig, 0x200, 0xfff, { from, ...barrelBearing('vehicle', field, 0x200, LEVEL), carrier: tank.id })
    ).toBe(true)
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
    const from = barrelTip(pillboxAt(field), field.turn, rowOf(barrelOf('building', 4)), 0, LEVEL)
    const pig = seated(field, 45)
    expect(bullets.fire(pig, 0, { from, ...barrelBearing('building', field, 0, LEVEL), carrier: pillbox.id })).toBe(true)
    // 45's first round leaves on frame 20 of its burst (weapons/fire/burst.md,
    // 0x479CC7), not at the press: step to it.
    for (let step = 0; step < 200 && bullets.live().length === 0; step++) bullets.update(1 / 60)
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
    expect(shotHeading(pig, { from: { x: 0, y: 0, z: 0 }, heading: -2, aim: 300, carrier: 1 })).toBe(-2)
    expect(shotAim(0x100, undefined)).toBe(0x100)
    expect(shotAim(0x100, { from: { x: 0, y: 0, z: 0 }, heading: -2, aim: 300, carrier: 1 })).toBe(300)
  })
})

test.describe("a leaning hull's round leaves along its leaning barrel", () => {
  /** 4096ths of a circle to radians. */
  const rad = (units: number): number => (units / AIM_UNITS) * 2 * Math.PI
  /** The same angle back in 4096ths. */
  const units = (radians: number): number => (radians / (2 * Math.PI)) * AIM_UNITS
  /** How far apart two headings are, the long way round folded away. */
  const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

  test('a hull pitched nose-up adds its pitch to the elevation, along the same heading', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md § The round, 0x47B7D2 — a vehicle's arms take
    // the elevation and the heading from 0x43EB70: the barrel's matrix times
    // (4096, 0, 0), cut back into a yaw and an elevation. The barrel's matrix
    // is the hull's 3×3 times its tilt (attach 0x43E7B0, 0x43EAF6), and the
    // hull's 3×3 carries its lean (objects/vehicle-collision.md § The box
    // turns with the hull, 0x4A83EE, 0x4A850E). A pitch about the hull's own sideways axis is a turn
    // in the barrel's own plane, so a nose-up pitch p on a barrel at e is e + p,
    // along the hull. Two leans: 26, the most a parked OASIS tank keeps
    // (docs/facts/vehicles/set-down-and-lean.md, measured), and 300.
    for (const p of [26, 300]) {
      for (const e of [0, 0x100, 0x200]) {
        for (const turn of [0, 1, -2.5]) {
          // A NEGATIVE pitch lifts the nose (lib/game/hullFrame.ts).
          const shot = barrelBearing('vehicle', box(turn), e, { pitch: -p, roll: 0 })
          const what = `p ${p}, e ${e}, turn ${turn}`
          expect(shot.aim, what).toBeCloseTo(e + p, 9)
          expect(apart(shot.heading, carrierHeading(box(turn))), what).toBeCloseTo(0, 9)
        }
      }
    }
  })

  test('past straight up, the round leaves back over the hull', { tag: '@nodata' }, () => {
    // exe: 0x43EB70 — the elevation is the arctangent of the vector's height
    // over the length of its level part, so it never passes 90°, and the yaw
    // is read off that level part, which now points back over the hull. A
    // tank's barrel at 90° (its clamp, lib/game/vehicles.ts `turretRange`) on
    // a hull 100 nose-up points 100 past the vertical.
    const shot = barrelBearing('vehicle', box(1), 0x400, { pitch: -100, roll: 0 })
    expect(shot.aim).toBeCloseTo(0x400 - 100, 9)
    expect(apart(shot.heading, carrierHeading(box(1)) + Math.PI)).toBeCloseTo(0, 9)
  })

  test('a rolled hull turns the barrel both sideways and down', { tag: '@nodata' }, () => {
    // exe: 0x43EB70 against the barrel's matrix, the hull's roll in it
    // (0x4A850E). The barrel lies along the hull's length at e up; a roll r
    // about that length that lifts the hull's +z side (lib/game/hullFrame.ts)
    // carries its rise of sin e over: sin e·cos r stays up and sin e·sin r
    // swings to the −z side, while cos e stays along the hull. Cut back into
    // a yaw and an elevation, the elevation is atan2(sin e·cos r, the level
    // part's length) and the heading turns by atan2(sin e·sin r, cos e),
    // toward the side the roll put down.
    const e = 0x200
    for (const r of [26, 200]) {
      for (const turn of [0, 0.7, -2.5]) {
        const shot = barrelBearing('vehicle', box(turn), e, { pitch: 0, roll: r })
        const level = barrelBearing('vehicle', box(turn), e, LEVEL)
        const rise = Math.sin(rad(e)) * Math.cos(rad(r))
        const aside = Math.sin(rad(e)) * Math.sin(rad(r))
        const ahead = Math.cos(rad(e))
        const what = `r ${r}, turn ${turn}`
        expect(shot.aim, what).toBeCloseTo(units(Math.atan2(rise, Math.hypot(ahead, aside))), 9)
        expect(Math.sin(shot.heading - carrierHeading(box(turn))), what).toBeCloseTo(
          Math.sin(Math.atan2(aside, ahead)),
          9
        )
        expect(Math.cos(shot.heading - carrierHeading(box(turn))), what).toBeCloseTo(
          Math.cos(Math.atan2(aside, ahead)),
          9
        )
        // …so both differ from the level hull's.
        expect(level.aim - shot.aim, what).toBeGreaterThan(0)
        expect(apart(shot.heading, level.heading), what).toBeGreaterThan(0.01)
      }
    }
  })

  test("a TANK's 48 off a hull pitched nose-up flies at the barrel's elevation plus the pitch", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md § The round, 0x47B7D2 — the round takes 0x43EB70's
    // elevation and heading, not the sights'; e + p on a hull pitched p.
    const tank = record('TANK')
    const field = boxOf(tank)
    const pig = {
      id: 99,
      position: { x: field.x, y: (field.top + field.bottom) / 2, z: field.z },
      body: NO_BODY,
      heading: carrierHeading(field) + Math.PI / 2,
      holding: 48,
      health: 100
    } as unknown as Pig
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
    const e = 0x200
    const p = 120
    const lean = { pitch: -p, roll: 0 }
    const from = barrelTip(tankAt(field), field.turn, rowOf(barrelOf('vehicle', 3)), e, lean)
    const mounted = { from, ...barrelBearing('vehicle', field, e, lean), carrier: tank.id }
    // The sights' own angle is `e`: the round does not take it.
    expect(lobs.throwOne(pig, e, 0xfff, mounted)).toBe(true)
    const round = lobs.all()[0]
    expect(units(Math.atan2(-round.vy, Math.hypot(round.vx, round.vz)))).toBeCloseTo(e + p, 6)
    expect(apart(Math.atan2(round.vx, round.vz), carrierHeading(field))).toBeCloseTo(0, 6)
  })

  test("a level hull's round and a building's are as they were", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md § The round — a level hull's barrel matrix is
    // its yaw times its tilt, which 0x43EB70 cuts back into that yaw, negated
    // (0x43EC39), and that tilt; a building takes its own yaw, negated
    // (0x47A156..0x47A16F), and its own angle (0x46A960), and never leans.
    for (const turn of [0, 1, -Math.PI / 2, 2.5]) {
      for (const e of [-0x200, 0, 0x200, 0x3ff]) {
        const hull = barrelBearing('vehicle', box(turn), e, LEVEL)
        expect(hull.aim, `hull, turn ${turn}, e ${e}`).toBeCloseTo(e, 9)
        expect(apart(hull.heading, carrierHeading(box(turn))), `hull, turn ${turn}, e ${e}`).toBeCloseTo(0, 9)
        expect(barrelBearing('building', box(turn), e, LEVEL)).toEqual({ heading: carrierHeading(box(turn)), aim: e })
      }
    }
  })
})

test.describe("a leaning hull's round is born at its leaning tip", () => {
  /** 4096ths of a circle to radians. */
  const rad = (units: number): number => (units / AIM_UNITS) * 2 * Math.PI

  /** The tank's row, TANBAR (row 5 at 0x4C2D60). */
  const tank = (): BarrelRow => rowOf(barrelOf('vehicle', 3))

  // The two leans: 26, the most a parked OASIS tank keeps
  // (docs/facts/vehicles/set-down-and-lean.md, measured), and 300; tilts
  // level, 45° and the tank's 90° clamp
  // (lib/game/vehicles.ts `turretRange`); turns of every quarter.
  const LEANS = [26, 300]
  const TILTS = [0, 0x200, 0x400]
  const TURNS = [0, 1, -Math.PI / 2, 2.5]

  test('pitched nose-up, the hinge and the tip both turn up about the hull\'s centre', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — attach 0x43E7B0 hangs the barrel at the hull's
    // 3×3 times its row (0x43E8C8..0x43E916), and the tip 0x43EC90 is down the
    // barrel's own matrix, the hull's 3×3 times its tilt (0x43EAF6), times
    // (tip, 0, 0) (0x43ED2C); the hull's 3×3 carries its lean
    // (objects/vehicle-collision.md § The box turns with the hull, 0x4A83EE).
    // A pitch is a turn in
    // the barrel's own forward-up plane, so the hinge-and-tip point at
    // (forward + tip·cos e, up + tip·sin e) turns by p about the hull's centre
    // in that plane, and the heading stays the hull's.
    const row = tank()
    for (const p of LEANS) {
      for (const e of TILTS) {
        for (const turn of TURNS) {
          // A NEGATIVE pitch lifts the nose (lib/game/hullFrame.ts).
          const at = barrelTip(CENTRE, turn, row, e, { pitch: -p, roll: 0 })
          const along = row.forward + row.tip * Math.cos(rad(e))
          const rise = row.up + row.tip * Math.sin(rad(e))
          const ahead = along * Math.cos(rad(p)) - rise * Math.sin(rad(p))
          const up = along * Math.sin(rad(p)) + rise * Math.cos(rad(p))
          const what = `p ${p}, e ${e}, turn ${turn}`
          // The box's +x runs along (cos turn, −sin turn) (lib/game/obstacles.ts);
          // Y counts DOWN from a centre at −1000.
          expect(at.x, what).toBeCloseTo(Math.cos(turn) * ahead, 9)
          expect(at.z, what).toBeCloseTo(-Math.sin(turn) * ahead, 9)
          expect(at.y, what).toBeCloseTo(-1000 - up, 9)
        }
      }
    }
  })

  test('rolled, the raised part of the barrel swings to the low side', { tag: '@nodata' }, () => {
    // exe: the same tip through the hull's 3×3, its roll in it (0x4A850E). A
    // roll r about the hull's length that lifts its +z side
    // (lib/game/hullFrame.ts) leaves the length along the hull and carries the
    // rise over: rise·cos r stays up and rise·sin r swings to the hull's −z,
    // which is (−sin turn, −cos turn) in game (x, z), a quarter turn from the
    // box's +x (lib/game/obstacles.ts).
    const row = tank()
    for (const r of LEANS) {
      for (const e of TILTS) {
        for (const turn of TURNS) {
          const at = barrelTip(CENTRE, turn, row, e, { pitch: 0, roll: r })
          const along = row.forward + row.tip * Math.cos(rad(e))
          const rise = row.up + row.tip * Math.sin(rad(e))
          const aside = rise * Math.sin(rad(r))
          const what = `r ${r}, e ${e}, turn ${turn}`
          expect(at.x, what).toBeCloseTo(Math.cos(turn) * along - Math.sin(turn) * aside, 9)
          expect(at.z, what).toBeCloseTo(-Math.sin(turn) * along - Math.cos(turn) * aside, 9)
          expect(at.y, what).toBeCloseTo(-1000 - rise * Math.cos(rad(r)), 9)
        }
      }
    }
  })

  test('the tip lies on the line the round leaves along', { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — the tip (0x43EC90) and the bearing (0x43EB70)
    // both go down the barrel's one matrix, so from the hinge (attach
    // 0x43E7B0, the hull's 3×3 times the row) the tip is `tip` units along the
    // way the round leaves (`barrelBearing`, lib/game/projectile.ts: a heading
    // walks along (sin h, cos h)).
    const row = tank()
    for (const lean of [
      { pitch: -300, roll: 0 },
      { pitch: 0, roll: 300 },
      { pitch: 120, roll: -200 }
    ]) {
      for (const e of TILTS) {
        for (const turn of TURNS) {
          const at = barrelTip(CENTRE, turn, row, e, lean)
          const hinge = barrelTip(CENTRE, turn, { ...row, tip: 0 }, e, lean)
          const way = barrelBearing('vehicle', box(turn), e, lean)
          const level = Math.cos(rad(way.aim)) * row.tip
          const what = `lean ${lean.pitch}/${lean.roll}, e ${e}, turn ${turn}`
          expect(at.x - hinge.x, what).toBeCloseTo(Math.sin(way.heading) * level, 6)
          expect(at.z - hinge.z, what).toBeCloseTo(Math.cos(way.heading) * level, 6)
          // Y counts DOWN, so an elevation up is a smaller y.
          expect(at.y - hinge.y, what).toBeCloseTo(-Math.sin(rad(way.aim)) * row.tip, 6)
        }
      }
    }
  })

  test("a level hull's tip and a building's are as they were", { tag: '@nodata' }, () => {
    // exe: objects/barrels.md — a level hull's 3×3 and a building's are their
    // yaw alone (0x40EE30 sends (1, 0, 0) to (cos a, 0, −sin a)), so the tip is
    // the centre plus the hinge and the tilted tip down the box's +x, the yaw
    // alone (attach 0x43E7B0, the tip 0x43EC90). A building never leans
    // (lib/game/indoors.ts).
    for (const [mount, kind] of [
      ['vehicle', 3],
      ['vehicle', 1],
      ['building', 4],
      ['building', 1]
    ] as const) {
      const row = rowOf(barrelOf(mount, kind))
      for (const turn of TURNS) {
        for (const e of [-0x200, 0, 0x200, 0x400]) {
          const at = barrelTip(CENTRE, turn, row, e, LEVEL)
          const along = row.forward + row.tip * Math.cos(rad(e))
          const what = `${mount} ${kind}, turn ${turn}, e ${e}`
          expect(at.x, what).toBeCloseTo(Math.cos(turn) * along, 9)
          expect(at.z, what).toBeCloseTo(-Math.sin(turn) * along, 9)
          expect(at.y, what).toBeCloseTo(-1000 - (row.up + row.tip * Math.sin(rad(e))), 9)
        }
      }
    }
  })
})
