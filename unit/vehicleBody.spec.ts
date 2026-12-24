// R1 R2 (#468) — A PIG AND A ROUND MEET A VEHICLE AT ITS OWN KIND'S BOX,
// turned and leaned as the hull is, not at its record's.
//
// exe: objects/vehicle-collision.md § The body and its box — a vehicle has ONE
// body and ONE collider, the box class 0x4BC070, resized per kind by
// 0x499CB7..0x499D88 (TANK 352 / 192 / 192 at 0x499D1F, AM_TANK 320 / 192 /
// 192 at 0x499CE0) whatever its record carries; § The box turns with the hull —
// the yaw (0x4A847E) and both leans (0x4A83EE, 0x4A850E) write its one 3×3, and
// every toucher meets the box through it: a pig's box (0x402610), a point
// (0x4084C0, movement/collision-box.md § Point and box). The box is centred on
// the body (#496): § Setting the hull down, 0x49E720, puts a ground hull's body
// 96 over its probes' ground.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { SIDESTEP } from '../src/lib/game/sidestep'
import { driveHull } from '../src/lib/game/battle/hull'
import { leanHulls } from '../src/lib/game/battle/lean'
import type { BattleCore } from '../src/lib/game/battle/core'
import { hullTurn } from '../src/lib/game/drive'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { HullTilt } from '../src/lib/game/hullFrame'
import { colliderBox } from '../src/lib/game/hullCollider'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { createIndoors } from '../src/lib/game/indoors'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { walkSpeed } from '../src/lib/game/movement'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** A TANK's record box, as every shipped one carries it (measured over the 61
 * POGs): 640 long, 384 high, 384 wide. */
const TANK_RECORD = { x: 640, y: 384, z: 384 }
/** …and an AM_TANK's: 704 long. */
const AM_TANK_RECORD = { x: 704, y: 384, z: 384 }

/** A record standing on flat ground at the origin: its box's bottom on the
 * ground (y = 0, game Y-down), its middle 192 up. */
const record = (name: string, box: MapObject['box'], over: Partial<MapObject> = {}): MapObject => ({
  name,
  id: 7,
  type: 0,
  x: 0,
  y: box.y / 2,
  z: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  shape: 0,
  box,
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31),
  ...over
})

/** The BODY of every hull here, which its box is centred on: its record box's
 * bottom on flat ground, the body half the kind's depth, 96, over it (exe:
 * objects/vehicle-collision.md, 0x49E720). */
const BODY = -96

/** The field with one vehicle in it, turned by `turn` and leaning `tilt`, as
 * the battle leaves it (`ObstacleField.moveTo`). */
const fieldWith = (object: MapObject, turn: number, tilt: HullTilt): ObstacleField => {
  const field = new ObstacleField([object])
  const body = field.obstacles[0]
  field.moveTo(object.id, { x: object.x, z: object.z, turn, top: body.top, bottom: body.bottom, tilt })
  return field
}

const LEVEL = { pitch: 0, roll: 0 }
/** The box's +x along the world's +x (`(cos turn, −sin turn)`). */
const ALONG_X = 0
/** …and a quarter round: its +x along the world's −z. */
const ALONG_Z = Math.PI / 2

/** 114 4096ths of a circle, about 10°: the lean the note's numbers are worked at. */
const LEAN = 114
const lean = (2 * Math.PI * LEAN) / 4096
/** Nose up: a NEGATIVE pitch lifts the model's +x (lib/game/hullFrame.ts). */
const NOSE_UP = { pitch: -LEAN, roll: 0 }
/** Its +z side up: a POSITIVE roll. */
const SIDE_UP = { pitch: 0, roll: LEAN }

/** A pig stepping to (x, z), its feet at `feet` — on flat ground, 0. */
const pigBlocked = (field: ObstacleField, x: number, z: number, feet = 0): boolean => field.blocks(x, z, feet, 0)

test.describe('R1 a pig meets a vehicle at its own kind\'s box', () => {
  test('WHEN a pig walks at a level TANK\'s nose THEN it stops at the kind\'s 352, not the record\'s 320', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_X, LEVEL)
    // exe: 0x499D1F — a TANK's box reaches 352 ahead. The pig it meets is 80
    // each side of its middle (movement/collision-box.md, 0x466F19).
    expect(pigBlocked(field, 352 + PIG_SIDE - 1, 0)).toBe(true)
    expect(pigBlocked(field, 352 + PIG_SIDE + 1, 0)).toBe(false)
    // The record's box (320 ahead) would have let it stand 32 nearer.
    expect(pigBlocked(field, 320 + PIG_SIDE + 16, 0)).toBe(true)
    // Across, 192 (0x499D1F) — as wide as its record.
    expect(pigBlocked(field, 0, 192 + PIG_SIDE - 1)).toBe(true)
    expect(pigBlocked(field, 0, 192 + PIG_SIDE + 1)).toBe(false)
  })

  test('…and at an AM_TANK\'s nose at 320, where its record\'s box reaches 352', { tag: '@nodata' }, () => {
    const field = fieldWith(record('AM_TANK', AM_TANK_RECORD), ALONG_X, LEVEL)
    // exe: 0x499CE0 — an AM_TANK's box reaches 320 ahead.
    expect(pigBlocked(field, 320 + PIG_SIDE - 1, 0)).toBe(true)
    expect(pigBlocked(field, 320 + PIG_SIDE + 1, 0)).toBe(false)
  })

  test('WHEN the TANK is TURNED a quarter THEN its long side lies along the turn', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_Z, LEVEL)
    // exe: 0x4A847E — the yaw turns the box with the hull: 352 now along z…
    expect(pigBlocked(field, 0, -(352 + PIG_SIDE - 1))).toBe(true)
    expect(pigBlocked(field, 0, -(352 + PIG_SIDE + 1))).toBe(false)
    // …and 192 along x.
    expect(pigBlocked(field, 192 + PIG_SIDE - 1, 0)).toBe(true)
    expect(pigBlocked(field, 192 + PIG_SIDE + 1, 0)).toBe(false)
  })

  test('WHEN a pig WALKS at a turned TANK THEN it is stopped at the kind\'s end', { tag: '@nodata' }, () => {
    const query = terrain(() => 0)
    // A TANK 2048 north, turned so its long side lies along the pig's path.
    const Z = 2048
    const field = fieldWith(record('TANK', TANK_RECORD, { z: Z }), ALONG_Z, LEVEL)
    const state: LocomotionState = createLocomotion(query, 0, 0, 0)
    const face = Z - 352 - PIG_SIDE
    const speed = walkSpeed(GRUNT_WALK_GRANT)
    // Long enough to reach the face and scrape a quarter of the way round its
    // end (192 of box and a pig, at the sidestep's own speed) — never round it.
    const seconds = face / speed + (192 + PIG_SIDE) / fromExeSpeed(SIDESTEP) / 4
    for (let i = 0; i < Math.round(seconds / FRAME_SECONDS); i++) {
      updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, FRAME_SECONDS, field)
    }
    // A refused step is not taken (movement/step.md, TryMove): short of the
    // face and within a stride of it.
    expect(state.z).toBeLessThanOrEqual(face)
    expect(state.z).toBeGreaterThan(face - speed * FRAME_SECONDS)
  })

  test('WHEN the TANK leans NOSE UP 10° THEN its lower front edge stops the pig sooner', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_X, NOSE_UP)
    // exe: objects/vehicle-collision.md § The box turns with the hull (0x4A83EE,
    // 0x4A850E): pitched by φ the lower front edge comes to 352·cos φ + 192·sin φ
    // ahead — about 380 at 10° — and 192·cos φ − 352·sin φ under the body. A
    // pig whose feet are just under that edge meets it there.
    const edge = 352 * Math.cos(lean) + 192 * Math.sin(lean)
    expect(edge).toBeCloseTo(380, 0)
    const feet = BODY + 192 * Math.cos(lean) - 352 * Math.sin(lean) + 1
    expect(pigBlocked(field, edge + PIG_SIDE - 1, 0, feet)).toBe(true)
    expect(pigBlocked(field, edge + PIG_SIDE + 1, 0, feet)).toBe(false)
    // A level TANK would have let it stand there.
    expect(pigBlocked(fieldWith(record('TANK', TANK_RECORD), ALONG_X, LEVEL), edge + PIG_SIDE - 1, 0, feet)).toBe(false)
  })

  test('WHEN the TANK ROLLS 10° THEN it is wider to its lifted side', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_X, SIDE_UP)
    // exe: § The box turns with the hull — rolled by ψ, `192·cos ψ + 192·sin ψ`
    // to a side on a TANK, its lower side edge `192·cos ψ − 192·sin ψ` under
    // the body; a pig whose feet are just under that edge meets it there.
    const side = 192 * Math.cos(lean) + 192 * Math.sin(lean)
    const feet = BODY + 192 * Math.cos(lean) - 192 * Math.sin(lean) + 1
    expect(pigBlocked(field, 0, side + PIG_SIDE - 1, feet)).toBe(true)
    expect(pigBlocked(field, 0, side + PIG_SIDE + 1, feet)).toBe(false)
    expect(pigBlocked(fieldWith(record('TANK', TANK_RECORD), ALONG_X, LEVEL), 0, side + PIG_SIDE - 1, feet)).toBe(false)
  })
})

test.describe('R2 a round meets a vehicle at its own kind\'s box', () => {
  test('WHEN a round reaches a level TANK THEN it is stopped inside 352 ahead, past the record\'s 320', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_X, LEVEL)
    // exe: 0x499D1F, the point against the box 0x4084C0 — the vehicle's id is
    // what stopped it, so the hull takes the round (lib/game/bullets.ts).
    expect(field.stopper(340, BODY, 0)).toBe(7)
    expect(field.stopper(360, BODY, 0)).toBeNull()
    expect(field.stopper(0, BODY, 190)).toBe(7)
    expect(field.stopper(0, BODY, 194)).toBeNull()
    // Over its top and under its bottom, 192 each way (0x499D1F).
    expect(field.stopper(0, BODY - 194, 0)).toBeNull()
    // An AM_TANK's 320 (0x499CE0), short of its record's 352.
    expect(fieldWith(record('AM_TANK', AM_TANK_RECORD), ALONG_X, LEVEL).stopper(336, BODY, 0)).toBeNull()
  })

  test('WHEN the TANK is TURNED a quarter THEN its 352 lies along the turn', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_Z, LEVEL)
    // exe: 0x4A847E.
    expect(field.stopper(0, BODY, -340)).toBe(7)
    expect(field.stopper(340, BODY, 0)).toBeNull()
  })

  test('WHEN the TANK leans NOSE UP 10° THEN the round meets the leaned box', { tag: '@nodata' }, () => {
    const field = fieldWith(record('TANK', TANK_RECORD), ALONG_X, NOSE_UP)
    // exe: § The box turns with the hull — the nose-up pitch takes a point of
    // the box's own (350, 190) low at its front to `350·cos φ + 190·sin φ`
    // ahead, past the level box's 352, and `190·cos φ − 350·sin φ` under its
    // body…
    const low = { x: 350 * Math.cos(lean) + 190 * Math.sin(lean), y: BODY + 190 * Math.cos(lean) - 350 * Math.sin(lean) }
    expect(low.x).toBeGreaterThan(352)
    expect(field.stopper(low.x, low.y, 0)).toBe(7)
    // …and the upper front edge comes back, to `352·cos φ − 192·sin φ`, about
    // 313: a point 350 ahead, 190 over the body, is in the level box only.
    expect(352 * Math.cos(lean) - 192 * Math.sin(lean)).toBeCloseTo(313, 0)
    expect(field.stopper(350, BODY - 190, 0)).toBeNull()
    expect(fieldWith(record('TANK', TANK_RECORD), ALONG_X, LEVEL).stopper(350, BODY - 190, 0)).toBe(7)
  })
})

test.describe('R1 R2 the battle keeps the body leaned as the hull is', () => {
  /** Ground rising to +z, a quarter of a unit for each one along: it lifts the
   * nose of a hull pointing north. */
  const slope = (): ReturnType<typeof terrain> => terrain((_x, z) => z / 4)

  const scene = (): { core: BattleCore; field: ObstacleField; driver: Pig } => {
    const query = slope()
    const tank = record('TANK', TANK_RECORD)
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
    const indoors = createIndoors([tank], () => {}, () => 0)
    const field = new ObstacleField([tank])
    const hull = indoors.all()[0]
    indoors.driveTo(hull, { ...hull.box, turn: hullTurn(0) }, [])
    indoors.driveTo(hull, setDownInPlace(hull, (x, z) => query.height(x, z)), [])
    field.moveTo(hull.id, colliderBox(hull))
    indoors.seat(driver, hull, createLocomotion(query, driver.position.x, driver.position.z, driver.heading))
    const core = {
      game,
      query,
      scenery: { obstacles: field, remaining: (): never[] => [], pickupModel: () => null },
      woken: { drawn: (): never[] => [] },
      targets: [],
      airDrops: { live: (): never[] => [] },
      corpses: { playingOut: (): boolean => false },
      holds: createLaunchHolds(),
      ejects: { climbingIn: (): boolean => false },
      indoors,
      tumbles: { fling: () => {} },
      everyone: () => game.players.flatMap((player) => player.pigs),
      intent: { walk: 1, turn: 0 },
      emit: () => {},
      training: false,
      state: { spent: false }
    } as unknown as BattleCore
    return { core, field, driver }
  }

  const bodyOf = (field: ObstacleField): Obstacle => field.obstacles[0]

  test('a DRIVEN frame leaves the body where the hull stands, leaned as it now is', { tag: '@nodata' }, () => {
    const { core, field, driver } = scene()
    const hull = core.indoors.all()[0]
    driveHull(core, driver, hull, FRAME_SECONDS)
    // exe: 0x49E808 — the drive's lean, the box with it (0x4A83EE).
    expect(hull.lean.pitch).toBeLessThan(0)
    expect(bodyOf(field).tilt).toEqual({ pitch: hull.lean.pitch, roll: hull.lean.roll })
    expect(bodyOf(field).z).toBe(hull.box.z)
    // …centred on the body, 96 over the box's bottom (exe: 0x49E720).
    expect((bodyOf(field).top + bodyOf(field).bottom) / 2).toBe(hull.box.bottom - 96)
  })

  test('a SETTLE frame does the same', { tag: '@nodata' }, () => {
    const { core, field } = scene()
    const hull = core.indoors.all()[0]
    hull.lean.settling = true
    hull.lean.drove = false
    leanHulls(core, FRAME_SECONDS)
    // exe: 0x49D655 — the settle's lean.
    expect(hull.lean.pitch).toBeLessThan(0)
    expect(bodyOf(field).tilt).toEqual({ pitch: hull.lean.pitch, roll: hull.lean.roll })
  })
})
