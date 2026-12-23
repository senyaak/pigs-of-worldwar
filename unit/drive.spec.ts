// DRIVING, and running somebody over.
//
// The drive, its speeds and the ram are the exe's (`objects/vehicles.md`,
// `objects/vehicle-collision.md`). A speed is asserted in world units a frame,
// a frame being `FRAME_SECONDS` (docs/facts/time.md).

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import {
  DRIVE_TURN,
  DRIVE_TURN_SCALE,
  driveAxis,
  driveRequest,
  driveStep,
  drivesWet,
  hullTurn,
  wholeStep
} from '../src/lib/game/drive'
import { RAM_DAMAGE, ramOver, ramWasAttack } from '../src/lib/game/ram'
import { TURN_SPEED, createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { driveHull } from '../src/lib/game/battle/hull'
import { hullOthers } from '../src/lib/game/battle/bodies'
import { leanHulls } from '../src/lib/game/battle/lean'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import type { BattleCore } from '../src/lib/game/battle/core'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipTiming } from '../src/lib/game/clips'
import { createEjects } from '../src/lib/game/ejectPig'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { bodyOf, boxHeight, probesBody, setDownBody, setDownBox, setDownGround, setDownInPlace } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { mountCentre } from '../src/lib/game/mountCentre'
import { colliderBox } from '../src/lib/game/hullCollider'
import { hullBlocked, hullContacts, hullReach, hullTouches } from '../src/lib/game/hullBody'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import type { HullOthers } from '../src/lib/game/hullBody'
import { Game } from '../src/lib/game/game'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { terrain } from './fixture'
import type { Obstacle } from '../src/lib/game/obstacles'
import type { Velocity } from '../src/lib/game/tumble'
import type { BattleEvent } from '../src/lib/game/events'
import type { MapObject } from '../src/lib/formats/pog'
import type { Pig } from '../src/lib/game/game'
import type { HullTilt } from '../src/lib/game/hullFrame'

/** The vehicle kinds, by their place in the exe's name table 0x4D9680
 * (lib/game/vehicles.ts). */
const AMLAUNCH = 0
const AM_TANK = 1
const BOAT = 2
const TANK = 3
const CARRY = 4

const flat = (): ReturnType<typeof terrain> => terrain(() => 0)

/** Nothing but the map's boxes: no other hull, no crate, no pig. */
const NONE: HullOthers = { hulls: [], crates: [], pigs: [] }

/** Where the hull stood when it touched whoever it rams: the bearing's start. */
const HULL_AT = { x: 0, z: 0 }

/** What a battle core needs for the bodies a hull meets besides the map's
 * boxes (lib/game/battle/bodies.ts): none of them here but the pigs. */
const noCrates = { remaining: (): never[] => [], pickupModel: () => null }
const bodyParts = {
  woken: { drawn: (): never[] => [] },
  airDrops: { live: (): never[] => [] },
  corpses: { playingOut: (): boolean => false, takeSpin: (): number => 0 },
  revival: { revive: () => {} },
  holds: createLaunchHolds(),
  ejects: { climbingIn: (): boolean => false },
  walkHome: { walking: (): boolean => false }
}

const NORTH = 0
/** A hull that does not lean (lib/game/hullFrame.ts, `HullTilt`). */
const LEVEL = { pitch: 0, roll: 0 }
/** A world whose ground never turns the hull: the lean it has is the lean it
 * keeps (`DriveWorld.lean`). */
const keepLean = (_x: number, _z: number, _heading: number, from: HullTilt): HullTilt => from
const nowhere = { query: flat(), blocked: (): boolean => false, setDown: (): number => 0, lean: keepLean }

test.describe('one frame of driving', () => {
  test('the walk is a THROTTLE and forward is the heading', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    const went = driveStep(at, nowhere, { walk: 1, turn: 0 }, 1)
    expect(went.moved).toBe(true)
    // Forward is (sin h, cos h), so heading 0 is +z and nothing sideways.
    expect(at.x).toBeCloseTo(0)
    expect(at.z).toBeGreaterThan(0)
  })

  test('…and it reverses', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    driveStep(at, nowhere, { walk: -1, turn: 0 }, 1)
    expect(at.z).toBeLessThan(0)
  })

  test('a turn alone turns it at DRIVE_TURN', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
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
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    driveStep(at, nowhere, { walk: 1, turn: 1 }, 1)
    // Some of the travel is sideways, which it would not be if the step used
    // the heading the frame started with.
    expect(Math.abs(at.x)).toBeGreaterThan(0)
  })

  test('A CONTACT TAKES BACK THE WHOLE FRAME — the move and the turn', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Where it runs, 0x49E7CE / 0x49E82A —
    // a solid contact puts back the position and the rotation saved when the
    // motion routine began (0x49BA54, restored at 0x49BE25). No slide.
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    const asked: number[] = []
    const went = driveStep(
      at,
      {
        query: flat(),
        blocked: (_x, _y, _z, heading) => {
          asked.push(heading)
          return true
        },
        setDown: () => 0,
        lean: keepLean
      },
      { walk: 1, turn: 1 },
      1
    )
    expect(went.moved).toBe(false)
    expect(at).toEqual({ kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL })
    // The body was asked about the TURNED pose, not the old one.
    expect(asked).toEqual([DRIVE_TURN])
  })

  test('…and a turn alone is a move the body can refuse', { tag: '@nodata' }, () => {
    // exe: the same undo restores the rotation (0x49BE25..0x49BEAC), so a
    // hull wedged beside a wall cannot swing its nose into it either.
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    const went = driveStep(at, { query: flat(), blocked: () => true, setDown: () => 0, lean: keepLean }, { walk: 0, turn: 1 }, 1)
    expect(went.moved).toBe(false)
    expect(at.heading).toBe(NORTH)
  })

  test('a still frame is not a move', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    const went = driveStep(at, nowhere, { walk: 0, turn: 0 }, 1)
    expect(went.moved).toBe(false)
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

test.describe('THE SPEEDS — world units a frame, by kind', () => {
  // exe: objects/vehicles.md § Slot +0x04 and § The speeds. The walk keys ask
  // for +64 / −64 (0x492BCC / 0x492BDF), `Pig::Walk` caps it at −32 before
  // handing a driver's on (0x46AA1A, 0x46AA48), the drive slot halves it for
  // AM_TANK and TANK (0x49B7C5) and again on water (0x49B97C..0x49B991), and
  // the motion routine moves the hull exactly that far along its heading
  // (0x49BB04..0x49BC0C).
  const frame = FRAME_SECONDS
  const dry = { query: flat(), blocked: (): boolean => false, setDown: (): number => 0, lean: keepLean }
  /** Water everywhere: type 4 under the water bit (0x20), no art to say otherwise. */
  const sea = { query: terrain(() => 0, () => ({ type: 0x24 })), blocked: (): boolean => false, setDown: (): number => 0, lean: keepLean }
  const travel = (kind: number, walk: number, world: typeof dry): number => {
    const at = { kind, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    driveStep(at, world, { walk, turn: 0 }, frame)
    expect(at.x).toBeCloseTo(0, 9)
    return at.z
  }

  test('R1: a TANK or an AM_TANK drives 32 forward and 16 back', { tag: '@nodata' }, () => {
    for (const kind of [TANK, AM_TANK]) {
      // exe: objects/vehicles.md, 0x49B7C5 — 64 halved; § The speeds.
      expect(travel(kind, 1, dry)).toBeCloseTo(32, 9)
      // exe: 0x46AA1A — the −32 cap, then 0x49B7C5 halves it.
      expect(travel(kind, -1, dry)).toBeCloseTo(-16, 9)
    }
  })

  test('R2: an AMLAUNCH, CARRY or BOAT drives 64 forward and 32 back', { tag: '@nodata' }, () => {
    for (const kind of [AMLAUNCH, CARRY, BOAT]) {
      // exe: 0x492BCC — the walk key's 64, whole; 0x49B9A4 parks it as is.
      expect(travel(kind, 1, dry)).toBeCloseTo(64, 9)
      // exe: 0x46AA1A — the −32 cap, whole; 0x49B9BD.
      expect(travel(kind, -1, dry)).toBeCloseTo(-32, 9)
    }
  })

  test('R3: on water any hull is asked for half again', { tag: '@nodata' }, () => {
    // exe: 0x49B97C..0x49B991 — type 4 or 0xB and `IsInWater`: request /= 2.
    expect(travel(AM_TANK, 1, sea)).toBeCloseTo(16, 9)
    expect(travel(TANK, 1, sea)).toBeCloseTo(16, 9)
    expect(travel(TANK, -1, sea)).toBeCloseTo(-8, 9)
    expect(travel(CARRY, 1, sea)).toBeCloseTo(32, 9)
    expect(travel(CARRY, -1, sea)).toBeCloseTo(-16, 9)
  })

  test('R1 (#549): the water asked about is the tile under the hull\'s centre — 0.5 short, facing 45° into it, it is dry', { tag: '@nodata' }, () => {
    // exe: objects/hull-step.md § The probe, 0x49B7DE..0x49B8E5 — the nose,
    // 1.0 long, each part cut toward zero (0x4AE390) and added to the
    // position cut toward zero: at 45° both parts are 0.71 and cut to 0, so
    // the probe is the hull's own tile.
    // Water on the tiles from z 512 on (a tile keys off its low corner).
    const query = terrain(() => 0, (_x, z) => (z >= 512 ? { type: 0x24 } : {}))
    const world = { query, blocked: () => false, setDown: () => 0, lean: keepLean }
    for (const heading of [Math.PI / 4, -Math.PI / 4]) {
      expect(drivesWet({ kind: TANK, x: 0, y: 0, z: 511.5, heading, lean: LEVEL }, query)).toBe(false)
    }
    const at = { kind: TANK, x: 0, y: 0, z: 511.5, heading: Math.PI / 4, lean: LEVEL }
    driveStep(at, world, { walk: 1, turn: 0 }, frame)
    // The TANK's dry 32 (exe: 0x49B7C5), not the wet 16: (22.63, 22.63) cut
    // toward zero (0x49BC0C), added to the position cut whole.
    expect([at.x, at.z]).toEqual([22, 511 + 22])
    // A pitched hull on the axis is no longer exactly 1.0 along it: its nose
    // is cos p long across the flat (objects/hull-step.md § The probe), so it
    // too asks of the centre's tile.
    expect(drivesWet({ kind: TANK, x: 0, y: 0, z: 511.5, heading: NORTH, lean: { pitch: -100, roll: 0 } }, query)).toBe(false)
  })

  test('R1 (#549): facing exactly along +x, unleaning, 0.5 short, the probe is one unit ahead and the request halved', { tag: '@nodata' }, () => {
    // exe: objects/hull-step.md § The probe, 0x49B7DE..0x49B8E5 — on an axis
    // the nose's part along it is exactly 1.0 and cuts to 1: one unit off
    // the hull's own whole position.
    // Water on the tiles from x 512 on.
    const query = terrain(() => 0, (x) => (x >= 512 ? { type: 0x24 } : {}))
    const EAST = Math.PI / 2
    expect(drivesWet({ kind: TANK, x: 511.5, y: 0, z: 0, heading: EAST, lean: LEVEL }, query)).toBe(true)
    const at = { kind: TANK, x: 511.5, y: 0, z: 0, heading: EAST, lean: LEVEL }
    driveStep(at, { query, blocked: () => false, setDown: () => 0, lean: keepLean }, { walk: 1, turn: 0 }, frame)
    // exe: 0x49B97C..0x49B991 — the TANK's 32 halved on water: 16.
    expect([at.x, at.z]).toEqual([511 + 16, 0])
  })

  test('…and along z the same: the probe is where the hull stood before the turn', { tag: '@nodata' }, () => {
    // exe: objects/hull-step.md § The probe, 0x49B7DE..0x49B8E5 — on the z
    // axis the nose's z is exactly ±1.0; the tile there is what 0x49B949 reads.
    // Water on the tiles from z 512 on (a tile keys off its low corner).
    const query = terrain(() => 0, (_x, z) => (z >= 512 ? { type: 0x24 } : {}))
    // Half a unit short of the shore, facing it: dry underfoot, wet one unit on.
    expect(drivesWet({ kind: TANK, x: 0, y: 0, z: 511.5, heading: NORTH, lean: LEVEL }, query)).toBe(true)
    // Half a unit into the water, facing out: wet underfoot, dry one unit on.
    expect(drivesWet({ kind: TANK, x: 0, y: 0, z: 512.5, heading: Math.PI, lean: LEVEL }, query)).toBe(false)
    const at = { kind: CARRY, x: 0, y: 0, z: 511.5, heading: NORTH, lean: LEVEL }
    driveStep(at, { query, blocked: () => false, setDown: () => 0, lean: keepLean }, { walk: 1, turn: 0 }, frame)
    // Half of a CARRY's 64, added to the position cut whole (0x49BC0C).
    expect(at.z).toBe(511 + 32)
  })

  test('…and the turn does not change what is asked that frame', { tag: '@nodata' }, () => {
    // exe: the request is made by the input (0x492BEC) before the motion
    // routine yaws the hull (0x49BAB7), so the probe faces the old heading.
    const query = terrain(() => 0, (_x, z) => (z >= 512 ? { type: 0x24 } : {}))
    const at = { kind: CARRY, x: 0, y: 0, z: 511.5, heading: NORTH, lean: LEVEL }
    driveStep(at, { query, blocked: () => false, setDown: () => 0, lean: keepLean }, { walk: 1, turn: 1 }, frame)
    // The wet 32 (a dry 64 would reach z 511 + 63), turned by 16 4096ths
    // (0x49B9E5), is (0.79, 31.99), each cut toward zero: (0, 31).
    // exe: objects/vehicles.md, 0x49BC0C — x' = int(x) + int(d.x).
    expect(at.x).toBe(0)
    expect(at.z).toBe(511 + 31)
  })

  test('driveRequest, the table: forward, back, and on water', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md § The speeds.
    const rows: [number, number, number, number, number][] = [
      // kind, forward, back, forward on water, back on water
      [AMLAUNCH, 64, -32, 32, -16],
      [AM_TANK, 32, -16, 16, -8],
      [BOAT, 64, -32, 32, -16],
      [TANK, 32, -16, 16, -8],
      [CARRY, 64, -32, 32, -16]
    ]
    for (const [kind, forward, back, wetForward, wetBack] of rows) {
      expect([
        driveRequest(kind, 1, false),
        driveRequest(kind, -1, false),
        driveRequest(kind, 1, true),
        driveRequest(kind, -1, true)
      ]).toEqual([forward, back, wetForward, wetBack])
      expect(driveRequest(kind, 0, false)).toBe(0)
    }
  })

  test('R4: let go of the key and the hull stops dead', { tag: '@nodata' }, () => {
    // exe: 0x49DF1B..0x49DF47 — the motion register and its magnitudes are
    // cleared at the end of every frame; a request lasts one frame.
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading: NORTH, lean: LEVEL }
    expect(driveStep(at, dry, { walk: 1, turn: 0 }, frame).moved).toBe(true)
    const held = at.z
    const went = driveStep(at, dry, { walk: 0, turn: 0 }, frame)
    expect(went.moved).toBe(false)
    expect(at.z).toBe(held)
  })
})

test.describe("R1 A LEANING HULL'S STEP goes through its lean", () => {
  // exe: objects/vehicles.md § The motion routine, 0x49BB04..0x49BBBC — the
  // step is (v, 0, 0) through the hull's rotation, copied from the body
  // (0x49BB31..0x49BB40), which the leans write too
  // (objects/vehicle-collision.md § The box turns with the hull, 0x4A83EE,
  // 0x4A850E); x and z are kept, z subtracted (0x49BC0C..0x49BC3B). Handed
  // over transposed (0x404E80 at 0x49BB76, 0x4182A0 at 0x49BBBC), it is the
  // rotation's first ROW (objects/getting-inside.md reads the same pair).
  const frame = FRAME_SECONDS
  const dry = { query: flat(), blocked: (): boolean => false, setDown: (): number => 0, lean: keepLean }
  /** Ten degrees, in the 4096ths a lean is counted in (lib/game/hullFrame.ts). */
  const TEN = (4096 * 10) / 360
  const cos10 = Math.cos((10 * Math.PI) / 180)
  /** Heading along the world's x: the box's own yaw is 0 (`hullTurn`). */
  const EAST = Math.PI / 2
  // exe: objects/vehicles.md § The speeds — a TANK's forward, 32 a frame.
  const TANK_STEP = 32

  const step = (heading: number, lean: { pitch: number; roll: number }): { x: number; z: number } => {
    const at = { kind: TANK, x: 0, y: 0, z: 0, heading, lean }
    driveStep(at, dry, { walk: 1, turn: 0 }, frame)
    return { x: at.x, z: at.z }
  }

  test('a TANK pitched 10° covers 32·cos 10° a frame, not 32', { tag: '@nodata' }, () => {
    for (const pitch of [-TEN, TEN]) {
      const went = step(EAST, { pitch, roll: 0 })
      // exe: objects/vehicles.md, 0x49BB04..0x49BBBC — (32, 0, 0) through a
      // hull pitched by φ keeps 32·cos φ on the ground: ≈ 31.51, which the
      // write-back cuts toward zero to 31 (0x49BC0C).
      expect(driveAxis(EAST, { pitch, roll: 0 }).x * TANK_STEP).toBeCloseTo(31.51, 2)
      expect(went.x).toBe(Math.trunc(TANK_STEP * cos10))
      expect(went.x).toBe(31)
      expect(went.z).toBe(0)
    }
  })

  test('UNCHANGED: a level hull steps its whole request along its heading', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md § The speeds and 0x49BB04..0x49BBBC — with no
    // lean the rotation is a turn about the vertical alone, and the step is
    // the heading at full length (objects/vehicle-collision.md § The box
    // turns with the hull: `Mᵀ·x̂` with z negated is `M·x̂`).
    // Written back cut toward zero (0x49BC0C).
    for (const heading of [NORTH, EAST, Math.PI / 4, 2]) {
      const went = step(heading, LEVEL)
      expect(went.x).toBe(Math.trunc(Math.sin(heading) * TANK_STEP))
      expect(went.z).toBe(Math.trunc(Math.cos(heading) * TANK_STEP))
      expect(driveAxis(heading, LEVEL).x).toBeCloseTo(Math.sin(heading), 12)
      expect(driveAxis(heading, LEVEL).z).toBeCloseTo(Math.cos(heading), 12)
    }
  })

  test("it is the rotation's first ROW: heading along z, the ROLL shortens it and the pitch does not", { tag: '@nodata' }, () => {
    // exe: 0x404E80 at 0x49BB76 hands 0x4182A0 the rotation transposed, so
    // (v, 0, 0) comes out as its first row (objects/getting-inside.md, the
    // same pair at 0x49A50E / 0x49A551) — not the hull's own x axis, which
    // the pitch would shorten whatever the heading.
    // Each written back cut toward zero (0x49BC0C).
    const pitched = step(NORTH, { pitch: TEN, roll: 0 })
    expect(pitched.z).toBe(TANK_STEP)
    expect(pitched.x).toBe(0)
    const rolled = step(NORTH, { pitch: 0, roll: TEN })
    expect(rolled.z).toBe(Math.trunc(TANK_STEP * cos10))
    expect(rolled.x).toBe(0)
    expect(driveAxis(NORTH, { pitch: 0, roll: TEN }).z).toBeCloseTo(cos10, 12)
    // driveAxis is that row, read off the remake's composed rotation.
    expect(driveAxis(EAST, { pitch: TEN, roll: 0 }).x).toBeCloseTo(cos10, 12)
  })

  test('driven in the battle, the hull steps through the lean it has so far', { tag: '@nodata' }, () => {
    // The wiring: lib/game/battle/hull.ts hands the drive the hull's own lean,
    // the one the frame starts with — the exe leans after the step (0x49E808,
    // objects/vehicle-collision.md § Where it runs).
    const objects = [
      {
        id: 7,
        name: 'TANK',
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        shape: 0,
        box: { x: 640, y: 384, z: 384 },
        contents: null
      } as unknown as MapObject
    ]
    const query = flat()
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver'] },
        { name: 'B', pigNames: ['far'] }
      ],
      spawns: [
        { x: 0, z: -600, heading: 0, pigClass: 0 },
        { x: 9000, z: 9000, heading: 0, pigClass: 0 }
      ]
    })
    const driver = game.players[0].pigs[0]
    const indoors = createIndoors(objects, () => {}, () => 0)
    const obstacles = new ObstacleField(objects)
    const tank = indoors.all()[0]
    indoors.driveTo(tank, { ...tank.box, turn: hullTurn(EAST) }, [])
    obstacles.moveTo(tank.id, colliderBox(tank))
    indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    tank.lean.pitch = TEN
    const core = {
      game,
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      tumbles: { fling: () => {}, flight: () => undefined },
      everyone: () => game.players.flatMap((player) => player.pigs),
      intent: { walk: 1, turn: 0 },
      emit: () => {},
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    driveHull(core, driver, tank, frame)
    // exe: objects/vehicles.md, 0x49BB04..0x49BBBC — 32·cos 10° along x,
    // cut toward zero as it is written back (0x49BC0C): 31.
    expect(tank.box.x).toBe(Math.trunc(TANK_STEP * cos10))
    expect(tank.box.z).toBe(0)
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
    expect(field.stopper(0, 0, 0)).toBe(7)
    const box = field.obstacles.find((one) => one.id === 7)!
    field.moveTo(7, { x: 4096, z: 0, turn: 0, top: box.top, bottom: box.bottom })
    expect(field.stopper(0, 0, 0)).toBeNull()
    expect(field.stopper(4096, 0, 0)).toBe(7)
  })
})

test.describe('THE HULL IS A BODY — one box against the world', () => {
  // exe: objects/vehicle-collision.md § The body and its box — a TANK (kind 3,
  // 0x499D1F) has half-extents 352 along its x, 192 up, 192 across, and the
  // box class 0x4BC070 meets the world with faces, edges and corners
  // (movement/collision-box.md, 0x401227..0x401291).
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
    ...over
  })
  /** A TANK level on the ground, its centre 192 up (Y-down), long axis on +x. */
  const level = { x: 0, y: -192, z: 0, turn: 0, pitch: 0, roll: 0 }
  /** 10° in the lean's 4096ths of a circle; a negative pitch lifts the nose
   * (lib/game/hullFrame.ts). */
  const NOSE_UP_10 = -(10 / 360) * 4096
  const degrees = (angle: number): number => (angle / 180) * Math.PI

  test("a TANK's box is 352 long, 192 wide and 192 high", { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md, 0x499D1F — half-extents 352 / 192 / 192.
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

  test('R1: a BOX, not an ellipsoid — its corners are square', { tag: '@nodata' }, () => {
    // exe: movement/collision-box.md, 0x401227..0x401291 — a face test, not a
    // quadric. A small post whose nearest corner is at (310, 160): inside the
    // 352 × 192 footprint, so it is touched (an ellipse of those semi-axes
    // would miss it: (310/352)² + (160/192)² is 1.47).
    expect(hullTouches(level, tank, wall({ x: 300 + 20, z: 150 + 20, halfX: 10, halfZ: 10 }))).toBe(true)
    // …and one just past the corner, at (353, 193), is not.
    expect(hullTouches(level, tank, wall({ x: 353 + 10, z: 193 + 10, halfX: 10, halfZ: 10 }))).toBe(false)
  })

  test('R1: driven at a wall on a slant, the FRONT CORNER meets it', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § What the player sees, 0x402610 — on
    // a slant ψ the front corner leads, 352·cos ψ + 192·sin ψ ahead of the
    // centre; the corner itself is sqrt(352² + 192²) = 401 from it.
    expect(Math.hypot(352, 192)).toBeCloseTo(401, 0)
    for (const slant of [degrees(45), Math.atan2(192, 352)]) {
      const reach = 352 * Math.cos(slant) + 192 * Math.sin(slant)
      // The box's yaw turns +x to (cos, −sin): −ψ swings the nose to +x, +z.
      const turned = { ...level, turn: -slant }
      expect(hullTouches(turned, tank, wall({ x: reach + 32 - 1, halfZ: 600 })), `${slant} inside`).toBe(true)
      expect(hullTouches(turned, tank, wall({ x: reach + 32 + 1, halfZ: 600 })), `${slant} clear`).toBe(false)
    }
    // At 45° that is 385 ahead, where an ellipsoid's surface is 284: the box
    // is what is met.
    expect(352 * Math.cos(degrees(45)) + 192 * Math.sin(degrees(45))).toBeCloseTo(384.67, 2)
    // …and at the corner's own slant, the corner's whole 401.
    const atCorner = Math.atan2(192, 352)
    expect(352 * Math.cos(atCorner) + 192 * Math.sin(atCorner)).toBeCloseTo(Math.hypot(352, 192), 9)
  })

  test('R2: nosed up 10°, the LOWER FRONT EDGE reaches 380 ahead', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § The box turns with the hull — the
    // lean writes the box's 3×3 (0x4A83EE, 0x4A850E) and the sweep tests the
    // box through it (0x40275E; the ground's corners, 0x40E786): pitched by
    // φ, the lower front edge comes to 352·cos φ + 192·sin φ ahead, 380 at 10°.
    const reach = 352 * Math.cos(degrees(10)) + 192 * Math.sin(degrees(10))
    expect(reach).toBeCloseTo(380, 0)
    const nosedUp = { ...level, pitch: NOSE_UP_10 }
    expect(hullTouches(nosedUp, tank, wall({ x: reach + 32 - 1, halfZ: 600 })), 'edge inside').toBe(true)
    expect(hullTouches(nosedUp, tank, wall({ x: reach + 32 + 1, halfZ: 600 })), 'edge clear').toBe(false)
    // A level one is clear of the same wall: the leaning hull meets it SOONER.
    expect(hullTouches(level, tank, wall({ x: reach + 32 - 1, halfZ: 600 })), 'level clear').toBe(false)
    // It is the LOWER edge: a face that does not come down to it is not met
    // there. The edge stands 192·cos 10° − 352·sin 10° — 128 — under the
    // centre, at y = −64; a wall whose bottom is at −200 stops above it.
    expect(hullTouches(nosedUp, tank, wall({ x: reach + 32 - 1, halfZ: 600, bottom: -200 }))).toBe(false)
    // Rolled, the same happens across it: 192·cos ψ + 192·sin ψ to a side.
    const side = 192 * Math.cos(degrees(10)) + 192 * Math.sin(degrees(10))
    const rolled = { ...level, roll: (10 / 360) * 4096 }
    expect(hullTouches(rolled, tank, wall({ z: side + 32 - 1, halfX: 600 })), 'side inside').toBe(true)
    expect(hullTouches(rolled, tank, wall({ z: side + 32 + 1, halfX: 600 })), 'side clear').toBe(false)
  })

  test("the broad phase asks as far round as the box's CORNER RADIUS", { tag: '@nodata' }, () => {
    // exe: movement/collision-box.md, [shape+0x0C] = sqrt(a² + b² + c²)
    // (0x4056E2), the sweep's pre-test (0x4073AF..0x4074B7) — a TANK's about 445.
    expect(hullReach(tank)).toBeCloseTo(Math.sqrt(352 ** 2 + 192 ** 2 + 192 ** 2), 9)
    expect(hullReach(tank)).toBeCloseTo(445, 0)
    const asked: number[] = []
    const world = {
      around: (_x: number, _z: number, reach: number): Obstacle[] => {
        asked.push(reach)
        return []
      }
    }
    hullBlocked(world, NONE, 7, tank, level)
    expect(asked).toEqual([hullReach(tank)])
  })

  test('something above its top or below its bottom is not touched', { tag: '@nodata' }, () => {
    // exe: 192 up (0x499D1F). The centre is at −192, so the top is at −384.
    expect(hullTouches(level, tank, wall({ top: -900, bottom: -390 }))).toBe(false)
    expect(hullTouches(level, tank, wall({ top: -900, bottom: -370 }))).toBe(true)
  })

  /** Drives a TANK north at a long wall whose near face is at `FACE`, the
   * hull leaned by `pitch` the whole way, and answers where it stopped. */
  const driveAtWall = (FACE: number, pitch: number): number => {
    const record = (id: number, name: string, x: number, z: number, box: MapObject['box']): MapObject =>
      ({ id, name, x, y: 0, z, yaw: 0, shape: 0, box, contents: null }) as unknown as MapObject
    const field = new ObstacleField([
      record(7, 'TANK', 0, 0, { x: 640, y: 384, z: 384 }),
      record(8, 'WALL', 0, FACE + 64, { x: 128, y: 640, z: 2048 })
    ])
    const self = field.obstacles.find((box) => box.id === 7)!
    const at = { kind: TANK, x: 0, y: (self.top + self.bottom) / 2, z: 0, heading: NORTH, lean: LEVEL }
    const world = {
      query: flat(),
      blocked: (x: number, y: number, z: number, heading: number): boolean =>
        hullBlocked(field, NONE, 7, tank, { x, y, z, turn: hullTurn(heading), pitch, roll: 0 }),
      setDown: (): number => at.y,
      lean: keepLean
    }
    let stopped = false
    for (let i = 0; i < 2000 && !stopped; i++) {
      stopped = !driveStep(at, world, { walk: 1, turn: 0 }, 1 / 25).moved
    }
    expect(stopped).toBe(true)
    return at.z
  }

  test('R2: a TANK NOSED UP 10° stops with its lower front edge 380 short of a wall', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § What the player sees — "a tank
    // nosing up a slope meets a wall ahead SOONER than a level one": its
    // centre stops about 380 short of the face (0x4A83EE, 0x40E786), less at
    // most one frame's move (32, 0x49BB04).
    const FACE = 2000
    const step = fromExeSpeed(32) / 25
    const edge = 352 * Math.cos(degrees(10)) + 192 * Math.sin(degrees(10))
    const leaned = driveAtWall(FACE, NOSE_UP_10)
    expect(leaned).toBeLessThanOrEqual(FACE - edge)
    expect(leaned).toBeGreaterThan(FACE - edge - step)
    // A level one goes on to its face's 352.
    expect(driveAtWall(FACE, 0)).toBeGreaterThan(FACE - 352 - step)
  })

  test('a HULL DRIVEN AT A WALL STOPS WITH ITS NOSE AT IT', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § What the player sees — a TANK driven
    // straight at a flat face stops at its last clear position, its centre
    // its front face's 352 short of the face, less at most one frame's move.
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
    const at = { kind: TANK, x: 0, y: (self.top + self.bottom) / 2, z: 0, heading: NORTH, lean: LEVEL }
    const world = {
      query: flat(),
      blocked: (x: number, y: number, z: number, heading: number): boolean =>
        hullBlocked(field, NONE, 7, tank, { x, y, z, turn: hullTurn(heading), pitch: 0, roll: 0 }),
      setDown: (): number => at.y,
      lean: keepLean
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
    expect(at.z).toBeGreaterThan(FACE - 352 - fromExeSpeed(32) * frame)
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
    expect(hullBlocked(field, NONE, 7, tank, { ...level, turn: hullTurn(NORTH) })).toBe(false)
    // A box filed in cells the hull's centre is not in still meets its nose
    // (`around` gathers every cell the reach covers).
    expect(hullBlocked(field, NONE, 7, tank, { ...level, z: 450, turn: hullTurn(NORTH) })).toBe(true)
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
      HULL_AT,
      3, // TANK
      driver,
      [driver, chum, enemy],
      {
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
      // exe: 0x4781C9 — 120 a battle step of 40 ms (scale/frame-rate.md), as every
      // speed given to 0x4A9100 is (movement/physics.md).
      120 * 25,
      0
    )
  })

  test('…and it never runs over its own DRIVER', { tag: '@nodata' }, () => {
    const { mine } = squad()
    const driver = mine[0]
    put(driver, 0, 0)
    const out = ramOver(
      HULL_AT,
      3,
      driver,
      [driver],
      { training: false },
      () => {}
    )
    expect(out.struck).toEqual([])
  })

  test('#1704 R1: A CARRIER PICKS UP CHUMS AND KNOCKS THE ENEMY', { tag: '@nodata' }, () => {
    const { mine, theirs } = squad()
    const [driver, chum] = mine
    const enemy = theirs[0]
    put(driver, 0, 0)
    put(chum, 100, 0)
    put(enemy, -100, 0)
    const aboard: number[] = []
    const before = chum.health
    const out = ramOver(
      HULL_AT,
      4, // CARRY
      driver,
      [driver, chum, enemy],
      {
        training: false,
        friendly: (pig) => mine.includes(pig),
        board: (pig) => {
          aboard.push(pig.id)
        }
      },
      () => {}
    )
    expect(out.boarded).toEqual([chum.id])
    expect(aboard).toEqual([chum.id])
    // The chum is not hurt by being picked up…
    expect(chum.health).toBe(before)
    // …and the enemy takes the tank's own knock (exe: 0x478201 → 0x4782ED).
    expect(out.struck).toEqual([enemy.id])
    expect(ramWasAttack(out)).toBe(true)
  })

  test('#1704 R2: a chum with under a point left is knocked, not taken aboard', { tag: '@nodata' }, () => {
    // exe: 0x478214..0x478222 — the health less the damage since the last wound
    // pass, which the health has lost already, at 0x7F or under goes to the knock.
    const run = (health: number, taken: number): ReturnType<typeof ramOver> => {
      const { mine } = squad()
      const [driver, chum] = mine
      put(driver, 0, 0)
      put(chum, 100, 0)
      chum.health = health
      return ramOver(
        HULL_AT,
        4,
        driver,
        [driver, chum],
        { training: false, friendly: () => true, board: () => {}, taken: () => taken },
        () => {}
      )
    }
    const chum = squad().mine[1].id
    expect(run(0.5, 0)).toEqual({ struck: [chum], boarded: [] })
    // 0x80 is a whole point, and he is taken aboard.
    expect(run(1, 0)).toEqual({ struck: [], boarded: [chum] })
    expect(run(20, 20)).toEqual({ struck: [chum], boarded: [] })
    expect(run(20, 19)).toEqual({ struck: [], boarded: [chum] })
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
      HULL_AT,
      3,
      driver,
      [driver, enemy],
      { training: false, friendly: (pig) => mine.includes(pig) },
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
    const out = ramOver(HULL_AT, 3, driver, [], { training: false }, () => {})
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
      HULL_AT,
      4,
      driver,
      [driver, chum],
      {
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

test.describe('R1 OFF A DROP — the hull is set down, it never falls', () => {
  // exe: objects/vehicle-collision.md § Does a hull fall? — not while it
  // drives: the drive moves x and z (0x49BC3D..0x49BC8C) and 0x49E720 sets the
  // hull on its five probes' highest ground in the same frame, however far
  // below; no velocity, no fall damage, nothing refused.
  const shape = HULL_SHAPES[TANK]
  /** A ledge across the map: high ground up to z = 0, low ground from the next
   * row of vertices on (z = 512) — `rise` high, up-positive. */
  const ledge = (rise: number): ReturnType<typeof terrain> => terrain((_x, z) => (z <= 0 ? rise : 0))

  interface Scene {
    core: BattleCore
    tank: Building
    driver: Pig
    heard: BattleEvent[]
    flung: Pig['id'][]
  }

  /** A TANK on the high ground 1500 short of the ledge, pointing at it, set
   * down as it is built (0x49E241), with its driver inside. */
  const scene = (rise: number): Scene => {
    const query = ledge(rise)
    const ground = (x: number, z: number): number => query.height(x, z)
    const objects = [
      {
        id: 7,
        name: 'TANK',
        x: 0,
        y: 0,
        z: -1500,
        yaw: 0,
        shape: 0,
        box: { x: 640, y: 384, z: 384 },
        contents: null
      } as unknown as MapObject
    ]
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver'] },
        { name: 'B', pigNames: ['far'] }
      ],
      spawns: [
        { x: 300, z: -1500, heading: 0, pigClass: 0 },
        { x: 9000, z: 9000, heading: 0, pigClass: 0 }
      ]
    })
    const driver = game.players[0].pigs[0]
    const indoors = createIndoors(objects, () => {}, () => 0)
    const obstacles = new ObstacleField(objects)
    const tank = indoors.all()[0]
    // Pointing north, at the ledge, then set down where it stands, as the
    // engine builds it (lib/game/engine.ts).
    indoors.driveTo(tank, { ...tank.box, turn: hullTurn(NORTH) }, [])
    indoors.driveTo(tank, setDownInPlace(tank, setDownGround(cellsOf(query))), [])
    obstacles.moveTo(tank.id, colliderBox(tank))
    // The driver stood on the high ground beside it, and climbed in.
    driver.position.y = ground(driver.position.x, driver.position.z)
    indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    const heard: BattleEvent[] = []
    const flung: Pig['id'][] = []
    const core = {
      game,
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      tumbles: { fling: (pig: Pig) => void flung.push(pig.id), flight: () => undefined },
      everyone: () => game.players.flatMap((player) => player.pigs),
      intent: { walk: 1, turn: 0 },
      emit: (event: BattleEvent) => void heard.push(event),
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    return { core, tank, driver, heard, flung }
  }

  /** Drive it forward a frame at a time until it is `past` beyond the ledge's
   * foot, checking every frame that it stands exactly where its probes set it. */
  const driveOff = (one: Scene, past: number): { bottoms: number[]; lean: { pitch: number; roll: number } } => {
    const { core, tank, driver } = one
    // The set-down's probes stand on the exe's whole ground (0x49E529,
    // 0x49E52E; lib/game/hullSetDown.ts, `setDownGround`).
    const ground = setDownGround(cellsOf(core.query))
    const height = boxHeight(tank.box)
    const bottoms: number[] = [tank.box.bottom]
    let last = { pitch: tank.lean.pitch, roll: tank.lean.roll }
    for (let frame = 0; frame < 400 && tank.box.z < 512 + past; frame++) {
      // The set-down comes BEFORE the frame's lean (0x49E7FC, then 0x49E808),
      // so it is the lean the frame starts with that turns the probes.
      const lean = { pitch: tank.lean.pitch, roll: tank.lean.roll }
      last = lean
      const riderBefore = driver.position.y
      const bottomBefore = tank.box.bottom
      // …and from the height it stood at (0x49E720 reads the body's own).
      const was = bodyOf(tank.box, shape)
      driveHull(core, driver, tank, FRAME_SECONDS)
      // exe: objects/vehicle-collision.md, 0x49E720 — every frame it moves,
      // the hull stands on its probes' highest ground, in that same frame:
      // never above it on the way down, which is what a fall would be.
      const set = setDownBox(tank.box, lean, shape, height, ground, was)
      expect(tank.box.bottom, `frame ${frame}`).toBeCloseTo(set.bottom, 9)
      expect(tank.box.top, `frame ${frame}`).toBeCloseTo(set.top, 9)
      // exe: objects/vehicle-art.md — its art is drawn at that body on the
      // same frame (0x45E122 reads the body 0x49E720 wrote).
      expect(mountCentre(tank).y, `frame ${frame} drawn`).toBeCloseTo(setDownBody(tank.box, lean, shape, ground, was), 9)
      // …and its body in the collision world went with it: its kind's box
      // about the body, 192 under it, 96 under the box's bottom (exe:
      // objects/vehicle-collision.md § The body and its box, 0x499D1F).
      const solid = core.scenery.obstacles.obstacles.find((box) => box.id === tank.id)
      expect(solid?.bottom).toBe(tank.box.bottom + 96)
      // exe: objects/getting-inside.md, 0x49A5F2..0x49A64D — the pig inside is
      // seated at the hull's position, every axis: carried down with it.
      expect(driver.position.y - riderBefore).toBeCloseTo(tank.box.bottom - bottomBefore, 9)
      expect(driver.position.z).toBe(tank.box.z)
      bottoms.push(tank.box.bottom)
    }
    return { bottoms, lean: last }
  }

  for (const rise of [600, 1200]) {
    test(`a TANK driven off a ledge ${rise} high stands on the ground below, with the pig inside`, { tag: '@nodata' }, () => {
      const one = scene(rise)
      const { tank, driver, heard, flung, core } = one
      // Built on the high ground: its box's bottom on it (the remake's stand,
      // lib/game/hullSetDown.ts), the driver inside.
      expect(tank.box.bottom).toBeCloseTo(-rise, 9)
      expect(core.indoors.inside(driver)).toBe(tank)
      const health = driver.health
      const startY = driver.position.y
      const { bottoms, lean } = driveOff(one, 1000)
      // It went: nothing refused the drop (no caller of Map::IsBlocked in the
      // vehicle class — objects/vehicle-collision.md § Does a hull fall?).
      expect(tank.box.z).toBeGreaterThan(512 + 1000)
      // At the bottom: every probe over the low ground, and the hull on it.
      // It came down nose first and is still shedding that lean — a part of
      // what is left each frame (0x49E610) — and the probes it is turned by
      // lift it a little; but it stands on the LOW ground, exactly where the
      // same lean stands it on flat ground at height 0.
      const ground = (x: number, z: number): number => core.query.height(x, z)
      expect(ground(tank.box.x, tank.box.z - 400)).toBeCloseTo(0, 9)
      const onLow = setDownBox(tank.box, lean, shape, boxHeight(tank.box), () => 0, bodyOf(tank.box, shape))
      expect(tank.box.bottom).toBeCloseTo(onLow.bottom, 9)
      expect(tank.box.bottom).toBeLessThanOrEqual(0)
      // No BOUNCE: no velocity is involved, so nothing ever carries it past
      // the low ground to come back up off it — on no frame is its bottom
      // below that ground (Y-down, so never over 0). Every frame it stood on
      // its probes was checked above; the lean alone moves it up or down a
      // little as it follows the ground.
      for (let i = 0; i < bottoms.length; i++) {
        expect(bottoms[i], `frame ${i}`).toBeLessThanOrEqual(1e-9)
      }
      // …and it went DOWN the drop: at no frame higher than where it began.
      expect(Math.min(...bottoms)).toBeCloseTo(-rise, 9)
      // No DAMAGE and nobody thrown: the exe deals no fall damage to a hull or
      // to the pig in it. The pig rode down the whole drop, still inside.
      expect(driver.health).toBe(health)
      expect(heard.filter((event) => event.kind === 'damaged')).toEqual([])
      expect(flung).toEqual([])
      expect(core.indoors.inside(driver)).toBe(tank)
      expect(driver.position.y - startY).toBeCloseTo(tank.box.bottom + rise, 9)
    })
  }

  test('the second contact test is at the SET-DOWN height, and it undoes the height too', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Where it runs, 0x49E7A0 — gather
    // (a contact undoes, 0x49E7CE), set down, lean, gather again (a contact
    // undoes, 0x49E82A); the undo puts back x, z, the height and the
    // rotation (0x49BE25..0x49BEAC).
    const at = { kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL }
    const asked: number[] = []
    const went = driveStep(
      at,
      {
        query: flat(),
        // Something solid down there: clear where the hull is, in the way
        // where it would be set down.
        blocked: (_x, y) => {
          asked.push(y)
          return y > 0
        },
        setDown: () => 400,
        lean: keepLean
      },
      { walk: 1, turn: 1 },
      1
    )
    expect(asked).toEqual([-192, 400])
    expect(went.undone).toBe(true)
    expect(at).toEqual({ kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL })
  })

  test('…and with nothing in the way the frame stands at the new height', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL }
    const went = driveStep(at, { query: flat(), blocked: () => false, setDown: () => 400, lean: keepLean }, { walk: 1, turn: 0 }, 1)
    expect(went.moved).toBe(true)
    expect(at.y).toBe(400)
  })
})

test.describe('R1 THE SECOND TEST IS OF THE LEANED BOX', () => {
  // exe: objects/vehicle-collision.md § Where it runs, 0x49E7A0 — gather (a
  // solid contact undoes, 0x49E7CE), set the hull down (0x49E7FC), LEAN it
  // (0x49E808), and only then gather again (a solid contact undoes,
  // 0x49E82A). The undo puts back x and z, the height and the rotation the
  // frame began with (0x49BE25..0x49BEAC), and the lean is that rotation
  // (§ The box turns with the hull, 0x4A83EE, 0x4A850E).
  const shape = HULL_SHAPES[TANK]
  /** Ground rising to +z, half a unit for each one along (up-positive): it
   * lifts the nose of a hull pointing north up it, 32 4096ths a frame
   * (lib/game/hullLean.ts — a slope of 1/2 times 64). */
  const hill = (): ReturnType<typeof terrain> => terrain((_x, z) => z / 2)
  const record = (id: number, name: string, y: number, z: number, box: MapObject['box']): MapObject =>
    ({ id, name, x: 0, y, z, yaw: 0, shape: 0, box, contents: null }) as unknown as MapObject

  interface Scene {
    core: BattleCore
    tank: Building
    driver: Pig
    obstacles: ObstacleField
  }

  /** A level TANK at the origin pointing north up the hill, set down where it
   * stands, its driver inside and the walk key down; with `roof`, that box
   * too. */
  const scene = (roof: MapObject | null): Scene => {
    const query = hill()
    const ground = (x: number, z: number): number => query.height(x, z)
    const tankRecord = record(7, 'TANK', 0, 0, { x: 640, y: 384, z: 384 })
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver'] },
        { name: 'B', pigNames: ['far'] }
      ],
      spawns: [
        { x: 300, z: 0, heading: 0, pigClass: 0 },
        { x: 9000, z: 9000, heading: 0, pigClass: 0 }
      ]
    })
    const driver = game.players[0].pigs[0]
    const indoors = createIndoors([tankRecord], () => {}, () => 0)
    const obstacles = new ObstacleField(roof ? [tankRecord, roof] : [tankRecord])
    const tank = indoors.all()[0]
    indoors.driveTo(tank, { ...tank.box, turn: hullTurn(NORTH) }, [])
    indoors.driveTo(tank, setDownInPlace(tank, ground), [])
    obstacles.moveTo(tank.id, colliderBox(tank))
    driver.position.y = ground(driver.position.x, driver.position.z)
    indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    const core = {
      game,
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      tumbles: { fling: () => {}, flight: () => undefined },
      everyone: () => game.players.flatMap((player) => player.pigs),
      intent: { walk: 1, turn: 0 },
      emit: () => {},
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    return { core, tank, driver, obstacles }
  }

  /** A lean a frame's turn could leave: the nose up (lib/game/hullFrame.ts). */
  const NOSE_UP = { pitch: -32, roll: 0 }

  test('the second test is asked of the box SET DOWN AND LEANED, and its undo puts the lean back', { tag: '@nodata' }, () => {
    // exe: 0x49E7CE tests the box at the lean the frame began with; 0x49E808
    // leans it where it was set down (0x49E7FC); 0x49E82A tests THAT box, and
    // its contact puts back x, z, the height and the rotation.
    const at = { kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL }
    const asked: { y: number; lean: HullTilt }[] = []
    const leanedAt: { x: number; z: number; from: HullTilt }[] = []
    const went = driveStep(
      at,
      {
        query: flat(),
        // Solid only for a box leaned nose up.
        blocked: (_x, y, _z, _heading, lean) => {
          asked.push({ y, lean })
          return lean.pitch !== 0
        },
        setDown: () => -200,
        lean: (x, z, _heading, from) => {
          leanedAt.push({ x, z, from })
          return NOSE_UP
        }
      },
      { walk: 1, turn: 0 },
      FRAME_SECONDS
    )
    expect(asked).toEqual([
      { y: -192, lean: LEVEL },
      { y: -200, lean: NOSE_UP }
    ])
    // Leaned from the lean it had, where the step took it (32 north, a
    // TANK's forward: objects/vehicles.md § The speeds).
    expect(leanedAt).toHaveLength(1)
    expect(leanedAt[0].from).toEqual(LEVEL)
    expect(leanedAt[0].z).toBeCloseTo(fromExeSpeed(32) * FRAME_SECONDS, 9)
    expect(went.undone).toBe(true)
    expect(went.moved).toBe(false)
    expect(at).toEqual({ kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL })
  })

  test('…and with nothing in the way the frame stands, LEANED', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL }
    const went = driveStep(
      at,
      { query: flat(), blocked: () => false, setDown: () => -200, lean: () => NOSE_UP },
      { walk: 1, turn: 0 },
      FRAME_SECONDS
    )
    expect(went.moved).toBe(true)
    expect(at.y).toBe(-200)
    expect(at.lean).toEqual(NOSE_UP)
  })

  test('UNCHANGED: a contact in the FIRST test undoes the frame before it is set down or leaned', { tag: '@nodata' }, () => {
    // exe: 0x49E7CE returns before the set-down (0x49E7FC) and the lean (0x49E808).
    const at = { kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL }
    const calls: string[] = []
    const went = driveStep(
      at,
      {
        query: flat(),
        blocked: () => {
          calls.push('blocked')
          return true
        },
        setDown: () => {
          calls.push('setDown')
          return -200
        },
        lean: (_x, _z, _heading, from) => {
          calls.push('lean')
          return from
        }
      },
      { walk: 1, turn: 0 },
      FRAME_SECONDS
    )
    expect(calls).toEqual(['blocked'])
    expect(went.undone).toBe(true)
    expect(at).toEqual({ kind: TANK, x: 0, y: -192, z: 0, heading: NORTH, lean: LEVEL })
  })

  /** One frame driven north up the hill with nothing in the way: where the box
   * stands, and how it leans. */
  const clearFrame = (): { start: Building['box']; box: Building['box']; lean: { pitch: number; roll: number } } => {
    const { core, tank, driver } = scene(null)
    const start = { ...tank.box }
    driveHull(core, driver, tank, FRAME_SECONDS)
    return { start, box: { ...tank.box }, lean: { pitch: tank.lean.pitch, roll: tank.lean.roll } }
  }

  test('WHEN the leaned box touches nothing THEN the frame stands, moved and leaned', { tag: '@nodata' }, () => {
    const { start, box, lean } = clearFrame()
    expect(box.z).toBeGreaterThan(start.z)
    // exe: 0x49E808 — leaned where it now stands: the nose up, a negative
    // pitch, 32 4096ths for a slope of 1/2 (0x4BD588, 64 per unit).
    expect(lean.pitch).toBeCloseTo(-32, 9)
    expect(lean.roll).toBe(0)
  })

  test('WHEN its set-down and lean put the box into a solid box THEN the hull stays, at its old height and lean', { tag: '@nodata' }, () => {
    const { start, box, lean } = clearFrame()
    // A ROOF over the front half of where the frame would leave the hull,
    // GAP above the top of its collider as it is set down level — `up` over
    // the body (lib/game/hullCollider.ts): the nose the lean lifts goes into
    // it, the level box does not.
    const GAP = 4
    const roofBox = { x: 400, y: 100, z: 1024 }
    const top = bodyOf(box, shape) - shape.up
    const roof = record(8, 'ROOF', -top + GAP + roofBox.y / 2, box.z + 160 + roofBox.x / 2, roofBox)
    const one = scene(roof)
    const others = NONE
    const pose = { x: box.x, z: box.z, turn: box.turn }
    // The three tests, asked of the roof alone. The first, where it moved to
    // at the height it began at (0x49E7CE): clear.
    expect(hullBlocked(one.obstacles, others, 7, shape, { ...pose, y: bodyOf(start, shape), ...LEVEL })).toBe(false)
    // Set down, at the lean it began with: clear — the test the remake made.
    expect(hullBlocked(one.obstacles, others, 7, shape, { ...pose, y: bodyOf(box, shape), ...LEVEL })).toBe(false)
    // Set down AND leaned — the exe's second test (0x49E82A): in the roof.
    expect(hullBlocked(one.obstacles, others, 7, shape, { ...pose, y: bodyOf(box, shape), ...lean })).toBe(true)
    const riderBefore = { ...one.driver.position }
    driveHull(one.core, one.driver, one.tank, FRAME_SECONDS)
    // exe: 0x49E82A, undone at 0x49BE25..0x49BEAC — x, z, the height and the
    // rotation put back: where it stood, level as it was.
    expect({ ...one.tank.box }).toEqual(start)
    expect(one.tank.lean.pitch).toBe(0)
    expect(one.tank.lean.roll).toBe(0)
    const solid = one.obstacles.obstacles.find((it) => it.id === 7)
    expect(solid).toBeDefined()
    if (!solid) return
    expect(solid.z).toBe(start.z)
    expect(solid.bottom).toBe(start.bottom + 96)
    // …and the pig inside where it was.
    expect(one.driver.position.x).toBeCloseTo(riderBefore.x, 9)
    expect(one.driver.position.y).toBeCloseTo(riderBefore.y, 9)
    expect(one.driver.position.z).toBeCloseTo(riderBefore.z, 9)
  })
})

test.describe("THE WORLD'S EDGE holds each coordinate on its own", () => {
  // exe: objects/vehicles.md § The motion routine, 0x49BC3D..0x49BC8C — the
  // new x and the new z are each written back only while inside (−0x3000,
  // 0x3000); the turn was taken before (0x49BAB7) whatever the step does.
  const EDGE = 0x3000
  const frame = 1 / 25
  // exe: objects/vehicles.md § The speeds — a TANK's forward, 32 a frame.
  const reach = fromExeSpeed(32) * frame

  test('the edge is the line a pig stops at, 0x3000', { tag: '@nodata' }, () => {
    expect(WORLD_LIMIT).toBe(EDGE)
  })

  test('driven slantwise into the edge, the hull runs along it', { tag: '@nodata' }, () => {
    // Just inside +x, heading north-east: the new x would be past the edge,
    // the new z is not.
    const at = { kind: TANK, x: EDGE - reach / 4, y: 0, z: 0, heading: Math.PI / 4, lean: LEVEL }
    const went = driveStep(at, nowhere, { walk: 1, turn: 0 }, frame)
    expect(at.x).toBe(EDGE - reach / 4)
    // exe: 0x49BC0C — the step's z cut toward zero, 22.6 to 22.
    expect(at.z).toBe(Math.trunc(Math.cos(Math.PI / 4) * reach))
    expect(went.moved).toBe(true)
    // …and the same on the −z side, heading south-east.
    const south = { kind: TANK, x: 0, y: 0, z: -(EDGE - reach / 4), heading: (3 * Math.PI) / 4, lean: LEVEL }
    driveStep(south, nowhere, { walk: 1, turn: 0 }, frame)
    expect(south.z).toBe(-(EDGE - reach / 4))
    expect(south.x).toBe(Math.trunc(Math.sin((3 * Math.PI) / 4) * reach))
  })

  test('driven straight at it, it stays and the turn still goes ahead', { tag: '@nodata' }, () => {
    const at = { kind: TANK, x: EDGE - reach / 4, y: 0, z: 0, heading: Math.PI / 2, lean: LEVEL }
    driveStep(at, nowhere, { walk: 1, turn: 1 }, frame)
    expect(at.x).toBe(EDGE - reach / 4)
    expect(at.heading).toBeCloseTo(Math.PI / 2 + DRIVE_TURN * frame, 12)
    // Inside it, every step is written back: backing away is free, at a
    // TANK's back speed, half its forward (16 a frame, § The speeds).
    const back = { kind: TANK, x: EDGE - reach / 4, y: 0, z: 0, heading: Math.PI / 2, lean: LEVEL }
    driveStep(back, nowhere, { walk: -1, turn: 0 }, frame)
    expect(back.x).toBe(EDGE - reach / 4 - reach / 2)
  })
})

test.describe("R1 R2 A HULL'S x, z AND HEIGHT ARE WHOLE NUMBERS", () => {
  // exe: objects/vehicles.md § The motion routine, 0x49BC0C — x' = int(x) +
  // int(d.x), z' = int(z) − int(d.z), every int by 0x4AE390 (0x49BBF9,
  // 0x49BC05, 0x49BC2A, 0x49BC36), which sets the FPU to truncate: toward
  // zero, not floor.
  const frame = FRAME_SECONDS
  // exe: objects/vehicles.md § The speeds — a TANK's forward, 32 a frame.
  const TANK_STEP = 32
  /** The heading whose level step has `dx` along x: (sin h, cos h) · 32. */
  const headingFor = (dx: number): number => Math.asin(dx / TANK_STEP)

  test('R1 WHEN a hull at x = 100.0 steps by d.x = 2.9 THEN its x is 102', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md, 0x49BC0C — int(100) + int(2.9) = 102.
    expect(wholeStep(100, 2.9)).toBe(102)
    const at = { kind: TANK, x: 100, y: 0, z: 0, heading: headingFor(2.9), lean: LEVEL }
    driveStep(at, nowhere, { walk: 1, turn: 0 }, frame)
    expect(at.x).toBe(102)
    // …and its z, 31.87 along, is 31.
    expect(at.z).toBe(31)
  })

  test('R1 WHEN it steps by d.x = −2.9 THEN its x is 98 (toward zero, not floor)', { tag: '@nodata' }, () => {
    // exe: 0x4AE390 truncates: int(−2.9) = −2, so 100 − 2 = 98, not 97.
    expect(wholeStep(100, -2.9)).toBe(98)
    const at = { kind: TANK, x: 100, y: 0, z: 0, heading: headingFor(-2.9), lean: LEVEL }
    driveStep(at, nowhere, { walk: 1, turn: 0 }, frame)
    expect(at.x).toBe(98)
  })

  test('R1 the position is cut too: from x = 100.7 a step of 2.9 lands on 102', { tag: '@nodata' }, () => {
    // exe: 0x49BBF9 cuts the old x before 0x49BC0C adds the cut step.
    expect(wholeStep(100.7, 2.9)).toBe(102)
    expect(wholeStep(-100.7, -2.9)).toBe(-102)
  })

  test('R1 a slow slant loses its fractions: a step under 1 sideways never moves it', { tag: '@nodata' }, () => {
    // exe: 0x49BC0C — int(d.x) of 0.9 is 0, every frame.
    const at = { kind: TANK, x: 100, y: 0, z: 0, heading: headingFor(0.9), lean: LEVEL }
    for (let i = 0; i < 10; i++) driveStep(at, nowhere, { walk: 1, turn: 0 }, frame)
    expect(at.x).toBe(100)
    // …and z, 31.99 a frame, goes 31 a frame.
    expect(at.z).toBe(310)
  })

  test('UNCHANGED: a turn alone keeps the fraction it has', { tag: '@nodata' }, () => {
    // exe: objects/vehicles.md § The motion routine — the step and its
    // write-back run only on bit 1 or 2 (0x49BACA); a turn is bit 4 or 8.
    const at = { kind: TANK, x: 100.5, y: 0, z: 7.25, heading: NORTH, lean: LEVEL }
    driveStep(at, nowhere, { walk: 0, turn: 1 }, frame)
    expect(at.x).toBe(100.5)
    expect(at.z).toBe(7.25)
  })

  test('R2 driven over ground with a fraction, the hull is set down at a whole height', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § Setting the hull down,
    // 0x49E767..0x49E788 — the height written back whole: the body's old
    // height cut toward zero, less the least clearance cut toward zero.
    const shape = HULL_SHAPES[TANK]
    // Ground 100 up at x = 0 and 102 from the next vertex on (x = 512),
    // rising evenly between: under the TANK's probes, 176 to each side of
    // x = 256, it is 101.6875 up at the highest (Y-down −101.6875).
    const query = terrain((x) => (x >= 512 ? 102 : 100))
    const objects = [
      {
        id: 7,
        name: 'TANK',
        x: 256,
        y: 0,
        z: 0,
        yaw: 0,
        shape: 0,
        box: { x: 640, y: 384, z: 384 },
        contents: null
      } as unknown as MapObject
    ]
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver'] },
        { name: 'B', pigNames: ['far'] }
      ],
      spawns: [
        { x: 0, z: -600, heading: 0, pigClass: 0 },
        { x: 9000, z: 9000, heading: 0, pigClass: 0 }
      ]
    })
    const driver = game.players[0].pigs[0]
    const indoors = createIndoors(objects, () => {}, () => 0)
    const obstacles = new ObstacleField(objects)
    const tank = indoors.all()[0]
    indoors.driveTo(tank, { ...tank.box, turn: hullTurn(NORTH) }, [])
    obstacles.moveTo(tank.id, colliderBox(tank))
    indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    const core = {
      game,
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      tumbles: { fling: () => {}, flight: () => undefined },
      everyone: () => game.players.flatMap((player) => player.pigs),
      intent: { walk: 1, turn: 0 },
      emit: () => {},
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    const was = bodyOf(tank.box, shape)
    // The record's box is centred on 0, 384 high: the body 96 over its bottom.
    expect(was).toBe(96)
    const plane = (x: number, z: number): number => query.height(x, z)
    // Where the plane would ask for the body, a frame's step on: −197.6875…
    const at = { x: 256, z: 32, turn: hullTurn(NORTH) }
    expect(probesBody(at, LEVEL, shape, plane)).toBeCloseTo(-197.6875, 9)
    // …but the probes stand on the exe's whole ground (0x49E529, 0x49E52E),
    // the sampler, whose cells are the file's 100 and 102 halved and whose
    // products are each shifted down before the sum is doubled
    // (terrain/height.md, 0x4A51E9, 0x4A51EC; 0x4A5227, 0x4A523E): under the
    // probes at x = 432 it is 2·(50 + (1·432 >> 9)) = 100 on the near
    // triangle and 2·(51 + (−1·80 >> 9)) = 100 on the far one. So the probes
    // ask for −196, whole already.
    expect(probesBody(at, LEVEL, shape, setDownGround(cellsOf(query)))).toBe(-196)
    driveHull(core, driver, tank, frame)
    // From 96, below it (Y-down), w − asked = 292, so the body is −196 —
    // where the probes asked, not the −197 the plane's −197.6875 would be cut
    // to.
    expect(tank.box.z).toBe(32)
    expect(bodyOf(tank.box, shape)).toBe(-196)
    expect(mountCentre(tank).y).toBe(-196)
    // …and it stays there, frame after frame: the asked height is where it
    // stands (0x49E767 takes off a clearance of 0).
    driveHull(core, driver, tank, frame)
    expect(bodyOf(tank.box, shape)).toBe(-196)
  })
})

test.describe('THE SETTLE FRAME — set down, leaned, and undone by a solid contact', () => {
  // exe: objects/vehicle-collision.md § Where it runs, 0x49D5FA..0x49D716 — a
  // frame of the settle after a stop keeps the rotation (0x49D608) and the
  // height (0x49D62E), sets the hull down (0x49D649), leans it (0x49D655),
  // gathers again (0x49D679), and a solid contact (`[+0x19C]`, 0x49D67E) puts
  // back x and z, the height and the rotation (0x49D68C..0x49D711).
  const shape = HULL_SHAPES[TANK]
  /** Ground rising to +z, a quarter of a unit for each one along (up-positive):
   * it lifts the nose of a hull pointing north. */
  const slope = (): ReturnType<typeof terrain> => terrain((_x, z) => z / 4)
  const record = (id: number, name: string, y: number, box: MapObject['box']): MapObject =>
    ({ id, name, x: 0, y, z: 0, yaw: 0, shape: 0, box, contents: null }) as unknown as MapObject
  /** The box a TANK stopped in, 1000 above the ground and pointing north up it. */
  const stopped = { x: 0, z: 0, turn: hullTurn(NORTH), top: -1384, bottom: -1000 }

  /** A TANK a frame after its drive, with its driver in it; with `slab`, a low
   * solid block under it, 150 high, standing on the ground. */
  const scene = (slab: boolean): { core: BattleCore; tank: Building; driver: Pig; obstacles: ObstacleField; far: Pig } => {
    const query = slope()
    const tankRecord = record(7, 'TANK', 0, { x: 640, y: 384, z: 384 })
    const solids = slab ? [tankRecord, record(8, 'WALL', 75, { x: 2048, y: 150, z: 2048 })] : [tankRecord]
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver'] },
        { name: 'B', pigNames: ['far'] }
      ],
      spawns: [
        { x: 300, z: 0, heading: 0, pigClass: 0 },
        { x: 9000, z: 9000, heading: 0, pigClass: 0 }
      ]
    })
    const driver = game.players[0].pigs[0]
    const indoors = createIndoors([tankRecord], () => {}, () => 0)
    const obstacles = new ObstacleField(solids)
    const tank = indoors.all()[0]
    indoors.driveTo(tank, stopped, [])
    obstacles.moveTo(tank.id, colliderBox(tank))
    indoors.seat(driver, tank, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    // The frame after one the drive ran: the settle holds and the motion
    // register is down (lib/game/hullLean.ts, `settlesNow`).
    tank.lean.settling = true
    tank.lean.drove = false
    const core = {
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      state: { climbing: null, climbThrown: false },
      everyone: () => game.players.flatMap((player) => player.pigs)
    } as unknown as BattleCore
    return { core, tank, driver, obstacles, far: game.players[1].pigs[0] }
  }

  test('with nothing in the way it stands where it was set down, leaned', { tag: '@nodata' }, () => {
    const { core, tank, driver } = scene(false)
    const riderBefore = driver.position.y
    leanHulls(core, FRAME_SECONDS)
    // exe: 0x49D649 — set down on its probes' highest ground, the lean it
    // started the frame with: the nose probes at z = 96, ground 24 up there,
    // so the box's bottom is at −24.
    const ground = (x: number, z: number): number => core.query.height(x, z)
    const set = setDownBox(stopped, { pitch: 0, roll: 0 }, shape, boxHeight(stopped), ground, bodyOf(stopped, shape))
    expect(set.bottom).toBeCloseTo(-24, 9)
    expect(tank.box.bottom).toBeCloseTo(set.bottom, 9)
    expect(tank.box.top).toBeCloseTo(set.top, 9)
    // …the pig inside with it…
    expect(driver.position.y - riderBefore).toBeCloseTo(set.bottom - stopped.bottom, 9)
    // …and leaned (0x49D655): the nose up, a negative pitch.
    expect(tank.lean.pitch).toBeLessThan(0)
  })

  test('a solid where it is set down puts back its height, its lean and the pig', { tag: '@nodata' }, () => {
    const { core, tank, driver, obstacles } = scene(true)
    const riderBefore = driver.position.y
    // Clear where it stopped; in the way where it would be set down.
    const slab = obstacles.obstacles.find((box) => box.id === 8)
    expect(slab).toBeDefined()
    if (!slab) return
    const pose = { x: 0, z: 0, turn: stopped.turn, pitch: 0, roll: 0 }
    // The body is 96 over the box's bottom (lib/game/hullCollider.ts).
    expect(hullBlocked(obstacles, NONE, tank.id, shape, { ...pose, y: -1000 - 96 })).toBe(false)
    expect(hullBlocked(obstacles, NONE, tank.id, shape, { ...pose, y: -24 - 96 })).toBe(true)
    leanHulls(core, FRAME_SECONDS)
    // exe: 0x49D68C..0x49D711 — x, z, the height and the rotation put back.
    expect({ ...tank.box }).toEqual({ ...tank.box, ...stopped })
    // Its body in the collision world too: its kind's box about the body put
    // back, 96 under the box's bottom and 288 over it (exe: 0x49E720, 0x499D1F).
    const solid = obstacles.obstacles.find((box) => box.id === tank.id)
    expect(solid?.bottom).toBe(stopped.bottom + 96)
    expect(solid?.top).toBe(stopped.bottom - 288)
    expect(tank.lean.pitch).toBe(0)
    expect(tank.lean.roll).toBe(0)
    expect(driver.position.y).toBeCloseTo(riderBefore, 9)
    // The settle's own flag is the lean's answer, cleared before the test
    // (0x49D661) and not put back: this lean measured 16² < 1000.
    expect(tank.lean.settling).toBe(false)
  })

  test('R1: a PIG in the way undoes the settle too, and is not run over', { tag: '@nodata' }, () => {
    // exe: 0x49D679 — the settle's gather meets a pig like any body, and its
    // contact (0x49D67E) puts the frame back; the ram refuses it, the motion
    // register being clear on a settle frame (0x49D5DA; 0x478092).
    const { core, tank, far } = scene(false)
    // Where the box comes to once it is set down: its middle, −216.
    far.position.x = 0
    far.position.y = -216
    far.position.z = 0
    const health = far.health
    leanHulls(core, FRAME_SECONDS)
    expect({ ...tank.box }).toEqual({ ...tank.box, ...stopped })
    expect(tank.lean.pitch).toBe(0)
    expect(far.health).toBe(health)
  })
})

test.describe('R1..R3 — A HULL MEETS PIGS, CRATES AND OTHER HULLS AS BODIES', () => {
  // exe: objects/vehicle-collision.md § The contact gather — a hull's box
  // touching ANY body but the ground ("a prop, a bridge piece, a building, a
  // pig, a crate, another vehicle", 0x49E31B) takes the whole frame back
  // (0x49E7CE), and the same sweep's pump hands a pig the touch (0x49E913).
  const tank = HULL_SHAPES[TANK]
  const level = { x: 0, y: -192, z: 0, turn: 0, pitch: 0, roll: 0 }
  const pigAt = (x: number, y: number, z: number): HullOthers => ({ hulls: [], crates: [], pigs: [{ id: 1, x, y, z }] })

  test("R1: a pig is its box of 160 × 320 × 160 to the hull, never turned", { tag: '@nodata' }, () => {
    // exe: movement/collision-box.md § A pig's box, 0x466F19 — half-extents
    // 80, 160, 80; § A pig's box is not turned — the body's 3×3 stays the
    // identity (0x4065FA) and the facing is kept apart at [pig+0x174]
    // (0x478B70).
    // Ahead of the nose (352): touched just inside 352 + 80, clear just past it.
    expect(hullContacts(new ObstacleField([]), pigAt(352 + 80 - 1, -192, 0), 7, tank, level).pigs).toEqual([1])
    expect(hullContacts(new ObstacleField([]), pigAt(352 + 80 + 1, -192, 0), 7, tank, level).pigs).toEqual([])
    // Over the hull's middle, its top 192 up: 160 of the pig's box under its
    // own middle.
    expect(hullContacts(new ObstacleField([]), pigAt(0, -192 - 192 - 160 + 1, 0), 7, tank, level).pigs).toEqual([1])
    expect(hullContacts(new ObstacleField([]), pigAt(0, -192 - 192 - 160 - 1, 0), 7, tank, level).pigs).toEqual([])
    // Off the hull's corner on the diagonal: 68 past it on both axes is 96
    // from the corner — out of reach of a round pig of 80, inside the box's
    // own corner, which lies along the world's axes.
    const corner = hullContacts(new ObstacleField([]), pigAt(352 + 68, -192, 192 + 68), 7, tank, level)
    expect(corner).toEqual({ touched: true, pigs: [1], solids: [] })
  })

  /** A hull of `name` on flat ground, pointing north at a pig of `side` 1500
   * ahead, its driver inside — the battle as `driveHull` sees it. */
  const scene = (
    name: 'TANK' | 'CARRY',
    side: 'mine' | 'theirs',
    seated: 'standing' | 'inTent' = 'standing'
  ): { core: BattleCore; hull: Building; driver: Pig; victim: Pig; heard: BattleEvent[]; flung: Pig['id'][]; shed: Pig['id'][] } => {
    const query = flat()
    const box = name === 'TANK' ? { x: 640, y: 384, z: 384 } : { x: 768, y: 384, z: 512 }
    const objects = [{ id: 7, name, x: 0, y: 0, z: 0, yaw: 0, shape: 0, box, contents: null } as unknown as MapObject]
    // A TENT_S where the pig stands, for a pig that sits in it.
    if (seated === 'inTent') {
      objects.push({ id: 8, name: 'TENT_S', x: 0, y: 0, z: 1500, yaw: 0, shape: 0, box: { x: 400, y: 300, z: 400 }, contents: null } as unknown as MapObject)
    }
    const game = new Game({
      players: [
        { name: 'A', pigNames: ['driver', 'chum'] },
        { name: 'B', pigNames: ['enemy'] }
      ],
      spawns: [
        { x: 300, z: 0, heading: 0, pigClass: 0 },
        { x: side === 'mine' ? 0 : 9000, z: side === 'mine' ? 1500 : 9000, heading: 0, pigClass: 0 },
        { x: side === 'theirs' ? 0 : 9000, z: side === 'theirs' ? 1500 : 9000, heading: 0, pigClass: 0 }
      ]
    })
    const [driver, chum] = game.players[0].pigs
    const victim = side === 'mine' ? chum : game.players[1].pigs[0]
    const indoors = createIndoors(objects, () => {}, () => 0)
    const obstacles = new ObstacleField(objects)
    const hull = indoors.all()[0]
    indoors.driveTo(hull, { ...hull.box, turn: hullTurn(NORTH) }, [])
    indoors.driveTo(hull, setDownInPlace(hull, () => 0), [])
    obstacles.moveTo(hull.id, colliderBox(hull))
    indoors.seat(driver, hull, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    if (seated === 'inTent') {
      const tent = indoors.all()[1]
      indoors.seat(victim, tent, createLocomotion(query, victim.position.x, victim.position.z, victim.heading))
    }
    const heard: BattleEvent[] = []
    const flung: Pig['id'][] = []
    const shed: Pig['id'][] = []
    const everyone = (): Pig[] => game.players.flatMap((player) => player.pigs)
    const tumbles = {
      fling: (pig: Pig) => void flung.push(pig.id),
      adopt: () => {},
      aloft: () => false,
      has: () => false,
      flight: () => undefined,
      drop: () => {}
    }
    const clips: ClipTiming[] = []
    clips[INOUT_CLIP] = { frameCount: 54 }
    const core = {
      game,
      query,
      scenery: { obstacles, ...noCrates },
      targets: [],
      ...bodyParts,
      indoors,
      // The damage since the last wound pass (lib/game/reaction.ts).
      reaction: { taken: () => 0 },
      tumbles,
      hides: { reveal: (id: Pig['id']) => void shed.push(id) },
      ejects: createEjects(
        {
          indoors,
          pigs: everyone,
          query,
          way: () => obstacles,
          anim: { playOnce: () => {}, animating: () => true },
          clips,
          tumbles
        },
        () => {}
      ),
      everyone,
      intent: { walk: 1, turn: 0 },
      emit: (event: BattleEvent) => void heard.push(event),
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    return { core, hull, driver, victim, heard, flung, shed }
  }

  /** Drive until the frame something stops it, and answer where it was. */
  const driveToTouch = (core: BattleCore, hull: Building, driver: Pig): { z: number; undone: boolean } => {
    for (let frame = 0; frame < 400; frame++) {
      const z = hull.box.z
      driveHull(core, driver, hull, FRAME_SECONDS)
      if (hull.box.z === z) return { z, undone: true }
    }
    return { z: hull.box.z, undone: false }
  }

  test('R1: a TANK driven at a pig stops where it was, and the pig takes the ram', { tag: '@nodata' }, () => {
    // exe: 0x49E7CE — the frame is taken back at the first touch of the box;
    // 0x478061 → 0x4780BB — the pig touched takes twenty points and is thrown.
    const { core, hull, driver, victim, heard, flung } = scene('TANK', 'theirs')
    const health = victim.health
    const stop = driveToTouch(core, hull, driver)
    expect(stop.undone).toBe(true)
    // Its nose (352, 0x499D1F) short of the pig's near face (1500 − 80), less
    // at most one frame's move (32, objects/vehicles.md § The speeds).
    const face = 1500 - 80
    const step = fromExeSpeed(driveRequest(TANK, 1, false)) * FRAME_SECONDS
    expect(stop.z + 352).toBeLessThanOrEqual(face)
    expect(stop.z + 352).toBeGreaterThan(face - step)
    // …and the pig was run over on that same frame: twenty points, thrown,
    // the turn ended (exe: 0x4781A5 push 0xA00; ram.ts).
    expect(health - victim.health).toBe(RAM_DAMAGE / DAMAGE_UNIT)
    expect(flung).toEqual([victim.id])
    expect(heard.filter((event) => event.kind === 'damaged')).toHaveLength(1)
    expect(core.state.spent).toBe(true)
  })

  test('R1: a CARRIER driven at a chum stops where it was, and he starts his climb aboard', { tag: '@nodata' }, () => {
    // exe: 0x478061 → 0x4781F3 — same side: the candidate slot, out of the
    // physics; the frame is taken back all the same (0x49E7CE).
    const { core, hull, driver, victim, flung, shed } = scene('CARRY', 'mine')
    const health = victim.health
    const stop = driveToTouch(core, hull, driver)
    expect(stop.undone).toBe(true)
    // A CARRY's nose is 384 ahead (0x499D3D).
    const step = fromExeSpeed(driveRequest(CARRY, 1, false)) * FRAME_SECONDS
    expect(stop.z + 384).toBeLessThanOrEqual(1500 - 85)
    expect(stop.z + 384).toBeGreaterThan(1500 - 85 - step)
    // …on its list from the climb's first frame (0x469FBA), inside at its end
    // (unit/plantedChargeModes.spec.ts, R2).
    expect(core.indoors.aboard(hull.id)).toEqual([driver.id, victim.id])
    expect(core.ejects.climbingIn(victim)).toBe(true)
    // …its disguise shed first (0x478236).
    expect(shed).toEqual([victim.id])
    expect(victim.health).toBe(health)
    expect(flung).toEqual([])
    // Picking a chum up is not a blow (lib/game/ram.ts, `ramWasAttack`).
    expect(core.state.spent).toBe(false)
  })

  test('#1704 R1: …and a CARRIER is stopped by an ENEMY too, who is run over', { tag: '@nodata' }, () => {
    // exe: 0x478201 → 0x4782ED — twenty points (0x4783DE), the shove (0x4783FF)
    // and `Game::EndTurn` (0x478411); the touch still undoes the frame.
    const { core, hull, driver, victim, flung } = scene('CARRY', 'theirs')
    const health = victim.health
    expect(driveToTouch(core, hull, driver).undone).toBe(true)
    expect(core.indoors.inside(victim)).toBe(null)
    expect(health - victim.health).toBe(RAM_DAMAGE / DAMAGE_UNIT)
    expect(flung).toEqual([victim.id])
    expect(core.state.spent).toBe(true)
  })

  test('#1704 R3: a CARRIER meets no hidden pig, so the disguise its knock would take off stays', { tag: '@nodata' }, () => {
    // exe: 0x4782ED would un-hide him, but a hidden pig's body is out of every
    // sweep (0x47D3B6, 0x406A3F; weapons/hidden-pig-fires.md).
    const { core, hull, driver, victim, heard, flung } = scene('CARRY', 'theirs')
    victim.hidden = true
    const health = victim.health
    for (let frame = 0; frame < 400 && hull.box.z < 2500; frame++) driveHull(core, driver, hull, FRAME_SECONDS)
    expect(hull.box.z).toBeGreaterThanOrEqual(2500)
    expect(victim.health).toBe(health)
    expect(victim.hidden).toBe(true)
    expect(flung).toEqual([])
    expect(heard.filter((event) => event.kind === 'damaged')).toEqual([])
  })

  test('R1: …and a CARRIER never picks up a pig sitting in a building', { tag: '@nodata' }, () => {
    // exe: objects/building-to-vehicle.md § A carrier's pick-up never takes a
    // pig inside — a seated pig's body carries bit 0 of `[body+0x44]`
    // (0x46A3F4, 0x47D717..0x47D723), which keeps it out of every sweep
    // (0x406A3F), so no hull's contact reaches it and the pick-up 0x4781F3
    // never runs for it.
    const { core, hull, driver, victim, flung } = scene('CARRY', 'mine', 'inTent')
    const tent = core.indoors.inside(victim)
    expect(tent).not.toBe(null)
    expect(hullOthers(core).pigs.map((one) => one.id)).not.toContain(victim.id)
    // Driven at the tent the chum sits in, the carrier stops at the tent's box
    // and the chum stays in it.
    expect(driveToTouch(core, hull, driver).undone).toBe(true)
    expect(core.indoors.inside(victim)).toBe(tent)
    expect(flung).toEqual([])
  })

  /** Drive a TANK north from the origin into `others` and the map's `field`
   * until it stops, and answer where. */
  const driveInto = (field: ObstacleField, others: HullOthers, y: number): number => {
    const at = { kind: TANK, x: 0, y, z: 0, heading: NORTH, lean: LEVEL }
    const world = {
      query: flat(),
      blocked: (x: number, by: number, z: number, heading: number): boolean =>
        hullBlocked(field, others, 99, tank, { x, y: by, z, turn: hullTurn(heading), pitch: 0, roll: 0 }),
      setDown: (): number => at.y,
      lean: keepLean
    }
    for (let i = 0; i < 2000; i++) {
      if (!driveStep(at, world, { walk: 1, turn: 0 }, FRAME_SECONDS).moved) return at.z
    }
    return Number.NaN
  }
  const step = fromExeSpeed(32) * FRAME_SECONDS

  test('R2: a hull stops at a CRATE, which is not in the collision world', { tag: '@nodata' }, () => {
    // exe: objects/pog-format.md — the loader's tail gives a crate its
    // record's box (0x4A6245 → 0x4AA830, resized by 0x405650 at 0x4AA990);
    // the gather counts it like any body (0x49E31B).
    const crate: Obstacle = {
      id: 9,
      x: 0,
      z: 1500,
      top: -192,
      bottom: 0,
      halfX: 96,
      halfZ: 96,
      turn: 0,
      sloped: false
    }
    const stopped = driveInto(new ObstacleField([]), { hulls: [], crates: [crate], pigs: [] }, -192)
    expect(stopped + 352).toBeLessThanOrEqual(1500 - 96)
    expect(stopped + 352).toBeGreaterThan(1500 - 96 - step)
  })

  test("R3: a hull stops at ANOTHER VEHICLE's own box, not its record's", { tag: '@nodata' }, () => {
    // exe: objects/vehicle-collision.md § The body and its box — a TANK's one
    // collider is its kind's box, 352 along (0x499D1F), where its record's
    // reaches 320 (640 / 2): the sweep meets it as a box (0x402610).
    const Z = 3000
    const other = { id: 8, name: 'TANK', x: 0, y: 0, z: Z, yaw: 0, shape: 0, box: { x: 640, y: 384, z: 384 }, contents: null }
    const field = new ObstacleField([other as unknown as MapObject])
    const record = field.obstacles[0]
    const middle = (record.top + record.bottom) / 2
    const hull = {
      id: 8,
      shape: tank,
      pose: { x: record.x, y: middle, z: record.z, turn: record.turn, pitch: 0, roll: 0 }
    }
    const atHull = driveInto(field, { hulls: [hull], crates: [], pigs: [] }, middle)
    // Nose to tail: 352 + 352 apart, less at most one frame's move.
    expect(atHull).toBeLessThanOrEqual(Z - 352 - 352)
    expect(atHull).toBeGreaterThan(Z - 352 - 352 - step)
    // Its record's box, 320 along (640 / 2), would have let it 32 nearer: the
    // same box on a record that is no vehicle.
    const recordOnly = new ObstacleField([{ ...other, name: 'WALL' } as unknown as MapObject])
    expect(recordOnly.obstacles[0].halfX).toBe(320)
    expect(driveInto(recordOnly, NONE, middle)).toBeGreaterThan(Z - 352 - 320 - step)
  })
})
