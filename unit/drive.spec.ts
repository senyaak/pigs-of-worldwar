// DRIVING, and running somebody over.
//
// The shape is the manual's, the numbers behind the ram are the exe's, and the
// SPEED is nobody's yet — `drive.ts` says so at length and this file does not
// pretend otherwise: nothing here asserts how fast a tank is, only that it is
// faster than a pig and that the frame is linear in the delta.

import { test, expect } from '@playwright/test'

import { DRIVE_SPEED, DRIVE_TURN, DRIVE_TURN_SCALE, driveStep, hullTurn } from '../src/lib/game/drive'
import { RAM_DAMAGE, RAM_SHOVE, ramOver, ramWasAttack, rammed } from '../src/lib/game/ram'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import { TURN_SPEED } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { HULL_SHAPES, hullBlocked, hullTouches } from '../src/lib/game/hullBody'
import { Game } from '../src/lib/game/game'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { terrain } from './fixture'
import type { Obstacle } from '../src/lib/game/obstacles'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import type { Pig } from '../src/lib/game/game'

/** The pig under test is a grunt: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)

const flat = (): ReturnType<typeof terrain> => terrain(() => 0)

/** A tank's own collider, which every TANK record on every map carries. */
const hull = (over: Partial<Obstacle> = {}): Obstacle => ({
  id: 7,
  x: 0,
  z: 0,
  top: -384,
  bottom: 0,
  halfX: 320,
  halfZ: 192,
  turn: 0,
  sloped: false,
  surface: null,
  ...over
})

const NORTH = 0
const nowhere = { query: flat(), blocked: (): boolean => false }

test.describe('one frame of driving', () => {
  test('the walk is a THROTTLE and forward is the heading', { tag: '@nodata' }, () => {
    const at = { x: 0, z: 0, heading: NORTH }
    const went = driveStep(at, nowhere, { walk: 1, turn: 0 }, 1)
    expect(went.moved).toBe(true)
    // Forward is (sin h, cos h), so heading 0 is +z and nothing sideways.
    expect(at.x).toBeCloseTo(0)
    expect(at.z).toBeCloseTo(DRIVE_SPEED)
  })

  test('…and it reverses', { tag: '@nodata' }, () => {
    const at = { x: 0, z: 0, heading: NORTH }
    driveStep(at, nowhere, { walk: -1, turn: 0 }, 1)
    expect(at.z).toBeCloseTo(-DRIVE_SPEED)
  })

  test('A VEHICLE IS FASTER THAN A PIG AND TURNS SLOWER', { tag: '@nodata' }, () => {
    // `[CHECK — remake]` — the exe states no speed at all, so what is pinned
    // here is the RELATION, which is the part play can judge.
    expect(DRIVE_SPEED).toBeGreaterThan(WALK_SPEED)
    const at = { x: 0, z: 0, heading: NORTH }
    driveStep(at, nowhere, { walk: 0, turn: 1 }, 1)
    expect(at.heading).toBeCloseTo(DRIVE_TURN)
  })

  test("a hull turns at HALF a pig's rate, every kind alike", { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md, 0x49B9E5 — the pig's turn request halved
    // toward zero, then yawed as 4096ths a frame (0x49BAB7).
    expect(DRIVE_TURN_SCALE).toBe(1 / 2)
    expect(DRIVE_TURN).toBeCloseTo(TURN_SPEED / 2)
  })

  test('the turn happens BEFORE the step, so it drives where it now points', { tag: '@nodata' }, () => {
    const at = { x: 0, z: 0, heading: NORTH }
    driveStep(at, nowhere, { walk: 1, turn: 1 }, 1)
    // Some of the travel is sideways, which it would not be if the step used
    // the heading the frame started with.
    expect(Math.abs(at.x)).toBeGreaterThan(0)
  })

  test('A CONTACT TAKES BACK THE WHOLE FRAME — the move and the turn', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Where it runs, 0x49E7CE / 0x49E82A —
    // a solid contact puts back the position and the rotation saved when the
    // motion routine began (0x49BA54, restored at 0x49BE25). No slide.
    const at = { x: 0, z: 0, heading: NORTH }
    const asked: number[] = []
    const went = driveStep(
      at,
      {
        query: flat(),
        blocked: (_x, _z, heading) => {
          asked.push(heading)
          return true
        }
      },
      { walk: 1, turn: 1 },
      1
    )
    expect(went.moved).toBe(false)
    expect(at).toEqual({ x: 0, z: 0, heading: NORTH })
    // The body was asked about the TURNED pose, not the old one.
    expect(asked).toEqual([DRIVE_TURN])
  })

  test('…and a turn alone is a move the body can refuse', { tag: '@nodata' }, () => {
    // exe: the same undo restores the rotation (0x49BE25..0x49BEAC), so a
    // hull wedged beside a wall cannot swing its nose into it either.
    const at = { x: 0, z: 0, heading: NORTH }
    const went = driveStep(at, { query: flat(), blocked: () => true }, { walk: 0, turn: 1 }, 1)
    expect(went.moved).toBe(false)
    expect(at.heading).toBe(NORTH)
  })

  test('a still frame is not a move, and still reports the water', { tag: '@nodata' }, () => {
    const at = { x: 0, z: 0, heading: NORTH }
    const went = driveStep(at, nowhere, { walk: 0, turn: 0 }, 1)
    expect(went.moved).toBe(false)
    expect(typeof went.wet).toBe('boolean')
  })

  test('the BOX yaw is a quarter turn off the heading', { tag: '@nodata' }, () => {
    // A model's +x runs along (cos turn, −sin turn) and forward is
    // (sin h, cos h); a hull longer than it is wide has to carry the
    // difference or its collider sits across the way it drives.
    const heading = 0.7
    const turn = hullTurn(heading)
    expect(Math.cos(turn)).toBeCloseTo(Math.sin(heading))
    expect(-Math.sin(turn)).toBeCloseTo(Math.cos(heading))
  })
})

test.describe('a box that moves', () => {
  const record = (name: string, x: number, z: number): MapObject =>
    ({
      id: 7,
      name,
      x,
      y: 0,
      z,
      yaw: 0,
      // A real TANK record's own: a plain box collider, 640 by 384.
      shape: 0,
      box: { x: 640, y: 384, z: 384 },
      contents: null
    }) as unknown as MapObject

  test('moveTo REBUCKETS it — the old tile is clear and the new one is not', { tag: '@nodata' }, () => {
    const field = new ObstacleField([record('TANK', 0, 0)])
    // Buckets are 512 across and a tank's box is wider than one, so a move of
    // four tiles is not a subtlety: it has to leave every cell it was in.
    expect(field.stopper(0, -100, 0)).toBe(7)
    field.moveTo(7, 4096, 0, 0)
    expect(field.stopper(0, -100, 0)).toBeNull()
    expect(field.stopper(4096, -100, 0)).toBe(7)
  })
})

test.describe('THE HULL IS A BODY — one ellipsoid against the world', () => {
  // exe: objects/vehicle-collision.md § The body and its ellipsoid — a TANK
  // (kind 3, 0x499D1F) has semi-axes 352 along its x, 192 up, 192 across.
  const TANK = 3
  const tank = HULL_SHAPES[TANK]
  /** An upright box: a wall, a prop, a building. */
  const wall = (over: Partial<Obstacle>): Obstacle => ({
    id: 99,
    x: 0,
    z: 0,
    top: -640,
    bottom: 0,
    halfX: 32,
    halfZ: 32,
    turn: 0,
    sloped: false,
    surface: null,
    ...over
  })
  /** A TANK level on the ground, its centre 192 up (Y-down), long axis on +x. */
  const level = { x: 0, y: -192, z: 0, turn: 0 }

  test("a TANK's ellipsoid is 352 long, 192 wide and 192 high", { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, 0x499D1F — semi-axes 352 / 192 / 192.
    expect(tank).toEqual({ along: 352, up: 192, across: 192 })
    // …and a CARRY's 384 / 192 / 256 (0x499D3D), the one other kind a
    // campaign map places a hull of that a player drives on SNAKE.
    expect(HULL_SHAPES[4]).toEqual({ along: 384, up: 192, across: 256 })
  })

  test('the NOSE reaches 352 ahead and the side 192 across', { tag: '@nodata' }, () => {
    // A thin wall standing across the hull's axis: just inside the nose's
    // reach it touches, just outside it does not.
    expect(hullTouches(level, tank, wall({ x: 352 + 32 - 1, halfZ: 600 })), 'nose inside').toBe(true)
    expect(hullTouches(level, tank, wall({ x: 352 + 32 + 1, halfZ: 600 })), 'nose clear').toBe(false)
    expect(hullTouches(level, tank, wall({ z: 192 + 32 - 1, halfX: 600 })), 'side inside').toBe(true)
    expect(hullTouches(level, tank, wall({ z: 192 + 32 + 1, halfX: 600 })), 'side clear').toBe(false)
    // The same spot, the hull turned a quarter: now it is the side that faces it.
    const turned = { ...level, turn: Math.PI / 2 }
    expect(hullTouches(turned, tank, wall({ x: 300, halfZ: 600 }))).toBe(false)
  })

  test('an ELLIPSOID, not a box: its corners are rounded off', { tag: '@nodata' }, () => {
    // A small post whose nearest corner is at (310, 160): inside the 352 × 192
    // rectangle, outside the ellipse — (310/352)² + (160/192)² is 1.47.
    expect(hullTouches(level, tank, wall({ x: 300 + 20, z: 150 + 20, halfX: 10, halfZ: 10 }))).toBe(false)
    expect(hullTouches(level, tank, wall({ x: 200, z: 0, halfX: 10, halfZ: 10 }))).toBe(true)
  })

  test('something above its top or below its bottom is not touched', { tag: '@nodata' }, () => {
    // exe: 192 up (0x499D1F). The centre is at −192, so the top is at −384.
    expect(hullTouches(level, tank, wall({ top: -900, bottom: -390 }))).toBe(false)
    expect(hullTouches(level, tank, wall({ top: -900, bottom: -370 }))).toBe(true)
  })

  test('a HULL DRIVEN AT A WALL STOPS WITH ITS NOSE AT IT', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § What the player sees — a TANK driven
    // straight at a flat face stops at its last clear position, its centre
    // one ellipsoid nose (352) short of the face, less at most one frame's move.
    const record = (id: number, name: string, x: number, z: number, box: MapObject['box']): MapObject =>
      ({ id, name, x, y: 0, z, yaw: 0, shape: 0, box, contents: null }) as unknown as MapObject
    // The TANK record at the origin, and a long wall across its way north
    // whose near face is at z = 2000. At yaw 0 a record's own x runs along
    // the world's z (`modelRotationY`), so the wall's 128 is its thickness.
    const FACE = 2000
    const field = new ObstacleField([
      record(7, 'TANK', 0, 0, { x: 640, y: 384, z: 384 }),
      record(8, 'WALL', 0, FACE + 64, { x: 128, y: 640, z: 2048 })
    ])
    const self = field.obstacles.find((box) => box.id === 7)!
    const at = { x: 0, z: 0, heading: NORTH }
    const world = {
      query: flat(),
      blocked: (x: number, z: number, heading: number): boolean =>
        hullBlocked(field, 7, tank, { x, y: (self.top + self.bottom) / 2, z, turn: hullTurn(heading) })
    }
    const frame = 1 / 25
    let stopped = false
    for (let i = 0; i < 2000 && !stopped; i++) {
      stopped = !driveStep(at, world, { walk: 1, turn: 0 }, frame).moved
    }
    expect(stopped).toBe(true)
    // The NOSE stopped it, not the centre: the old point test let the centre
    // run right up to the face.
    expect(at.z).toBeLessThanOrEqual(FACE - 352)
    expect(at.z).toBeGreaterThan(FACE - 352 - DRIVE_SPEED * frame)
    // …and it stays stopped: the next frame is taken back too.
    const before = { ...at }
    driveStep(at, world, { walk: 1, turn: 0 }, frame)
    expect(at).toEqual(before)
    // Backing away is free — only a contact undoes a frame.
    expect(driveStep(at, world, { walk: -1, turn: 0 }, frame).moved).toBe(true)
  })

  test('the hull does not stop at ITSELF, nor at a box far from its centre cell', { tag: '@nodata' }, () => {
    const record = (id: number, name: string, x: number, z: number): MapObject =>
      ({ id, name, x, y: 0, z, yaw: 0, shape: 0, box: { x: 640, y: 384, z: 384 }, contents: null }) as unknown as MapObject
    const field = new ObstacleField([record(7, 'TANK', 0, 0), record(8, 'TANK', 0, 1100)])
    // Its own box is everywhere under it and never counts.
    expect(hullBlocked(field, 7, tank, { ...level, turn: hullTurn(NORTH) })).toBe(false)
    // A box filed in cells the hull's centre is not in still meets its nose
    // (`around` gathers every cell the reach covers).
    expect(hullBlocked(field, 7, tank, { ...level, z: 450, turn: hullTurn(NORTH) })).toBe(true)
  })
})

test.describe('the RAM', () => {
  const squad = (): { game: Game; mine: Pig[]; theirs: Pig[] } => {
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver', 'chum'] },
        { name: 'B', pigNames: ['enemy'] }
      ],
      spawns: [
        { x: 0, z: 0, heading: 0, pigClass: 0 },
        { x: 0, z: 0, heading: 0, pigClass: 0 },
        { x: 0, z: 0, heading: 0, pigClass: 0 }
      ]
    })
    return { game, mine: game.players[0].pigs, theirs: game.players[1].pigs }
  }

  const put = (pig: Pig, x: number, z: number): void => {
    pig.position.x = x
    pig.position.z = z
  }

  test('the footprint is the box, in the box own frame', { tag: '@nodata' }, () => {
    const { mine } = squad()
    const pig = mine[1]
    put(pig, 0, 0)
    expect(rammed(hull(), pig)).toBe(true)
    // Well clear along the LONG axis, which is 320 either way plus a pig.
    put(pig, 2000, 0)
    expect(rammed(hull(), pig)).toBe(false)
    // …and the box's own turn is what decides which axis is which: 250 along
    // z is inside the narrow half (192) plus a pig's radius, and the SAME
    // point is well inside the long half once the hull is turned a quarter.
    put(pig, 0, 250)
    expect(rammed(hull(), pig), 'across the narrow side').toBe(true)
    expect(rammed(hull({ turn: Math.PI / 2 }), pig), 'turned a quarter').toBe(true)
    // …and just past the narrow half it is out, where along the long axis it
    // would still be in.
    put(pig, 0, 300)
    expect(rammed(hull(), pig), 'past the narrow side').toBe(false)
    expect(rammed(hull({ turn: Math.PI / 2 }), pig), 'but not the long one').toBe(true)
  })

  test('A TANK KNOCKS FRIEND OR FOE — twenty points and a hard throw', { tag: '@nodata' }, () => {
    const { mine, theirs } = squad()
    const [driver, chum] = mine
    const enemy = theirs[0]
    put(driver, 0, 0)
    put(chum, 100, 0)
    put(enemy, -100, 0)
    const thrown: { pig: number; velocity: Velocity }[] = []
    const events: BattleEvent[] = []
    const before = chum.health
    const out = ramOver(
      hull(),
      3, // TANK
      driver,
      {
        pigs: () => [driver, chum, enemy],
        training: false,
        fling: (pig, velocity) => thrown.push({ pig: pig.id, velocity }),
        friendly: (pig) => mine.includes(pig)
      },
      (event) => events.push(event)
    )
    // Both of them, which is the manual's own "friend or foe".
    expect(out.struck.sort()).toEqual([chum.id, enemy.id].sort())
    expect(out.boarded).toEqual([])
    expect(before - chum.health).toBe(RAM_DAMAGE / DAMAGE_UNIT)
    expect(RAM_DAMAGE / DAMAGE_UNIT).toBe(20)
    // Thrown AWAY from the hull and upwards — y counts down.
    const push = thrown.find((one) => one.pig === chum.id)!
    expect(push.velocity.vx).toBeGreaterThan(0)
    expect(push.velocity.vy).toBeLessThan(0)
    expect(Math.hypot(push.velocity.vx, push.velocity.vy, push.velocity.vz)).toBeCloseTo(
      RAM_SHOVE,
      0
    )
  })

  test('…and it never runs over its own DRIVER', { tag: '@nodata' }, () => {
    const { mine } = squad()
    const driver = mine[0]
    put(driver, 0, 0)
    const out = ramOver(
      hull(),
      3,
      driver,
      { pigs: () => [driver], training: false },
      () => {}
    )
    expect(out.struck).toEqual([])
  })

  test('A CARRIER PICKS UP CHUMS AND IGNORES THE ENEMY', { tag: '@nodata' }, () => {
    const { mine, theirs } = squad()
    const [driver, chum] = mine
    const enemy = theirs[0]
    put(driver, 0, 0)
    put(chum, 100, 0)
    put(enemy, -100, 0)
    const aboard: number[] = []
    const before = chum.health
    const out = ramOver(
      hull(),
      4, // CARRY
      driver,
      {
        pigs: () => [driver, chum, enemy],
        training: false,
        friendly: (pig) => mine.includes(pig),
        board: (pig) => {
          aboard.push(pig.id)
          return true
        }
      },
      () => {}
    )
    expect(out.boarded).toEqual([chum.id])
    expect(aboard).toEqual([chum.id])
    // Nobody is knocked, and the chum is not hurt by being picked up.
    expect(out.struck).toEqual([])
    expect(chum.health).toBe(before)
  })

  test('a FULL carrier simply does not take him', { tag: '@nodata' }, () => {
    const { mine } = squad()
    const [driver, chum] = mine
    put(driver, 0, 0)
    put(chum, 100, 0)
    const out = ramOver(
      hull(),
      4,
      driver,
      {
        pigs: () => [driver, chum],
        training: false,
        friendly: () => true,
        board: () => false
      },
      () => {}
    )
    expect(out.boarded).toEqual([])
    expect(out.struck).toEqual([])
  })
})

test.describe('RUNNING SOMEBODY OVER IS AN ATTACK', () => {
  // Play: "если наехать на когото — будет урон и конец хода — считается
  // атакой." Nothing about a ram goes through the fire ladder — no skill in
  // hand, no `used` answer — so the rule lives in `ramWasAttack` and the
  // battle spends the turn on it.
  const squad2 = (): { mine: Pig[]; theirs: Pig[] } => {
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver', 'chum'] },
        { name: 'B', pigNames: ['enemy'] }
      ],
      spawns: [
        { x: 0, z: 0, heading: 0, pigClass: 0 },
        { x: 0, z: 0, heading: 0, pigClass: 0 },
        { x: 0, z: 0, heading: 0, pigClass: 0 }
      ]
    })
    return { mine: game.players[0].pigs, theirs: game.players[1].pigs }
  }

  test('a TANK that knocks somebody has used the turn', { tag: '@nodata' }, () => {
    const { mine, theirs } = squad2()
    const [driver] = mine
    const enemy = theirs[0]
    driver.position.x = 0
    driver.position.z = 0
    enemy.position.x = 100
    enemy.position.z = 0
    const out = ramOver(
      hull(),
      3,
      driver,
      { pigs: () => [driver, enemy], training: false, friendly: (pig) => mine.includes(pig) },
      () => {}
    )
    expect(out.struck).toEqual([enemy.id])
    expect(ramWasAttack(out)).toBe(true)
  })

  test('…and one that touched nobody has not', { tag: '@nodata' }, () => {
    const { mine } = squad2()
    const [driver] = mine
    driver.position.x = 0
    driver.position.z = 0
    const out = ramOver(hull(), 3, driver, { pigs: () => [driver], training: false }, () => {})
    expect(ramWasAttack(out)).toBe(false)
  })

  test('PICKING A CHUM UP IS NOT A BLOW — a carrier fills up in one turn', { tag: '@nodata' }, () => {
    // The manual: "picking up a group of your chums and driving them all
    // across the map in one go." A group, in one go — so the first pickup
    // cannot end the turn, or a carrier could never hold more than one.
    const { mine } = squad2()
    const [driver, chum] = mine
    driver.position.x = 0
    driver.position.z = 0
    chum.position.x = 100
    chum.position.z = 0
    const out = ramOver(
      hull(),
      4,
      driver,
      {
        pigs: () => [driver, chum],
        training: false,
        friendly: () => true,
        board: () => true
      },
      () => {}
    )
    expect(out.boarded).toEqual([chum.id])
    expect(ramWasAttack(out)).toBe(false)
  })
})
