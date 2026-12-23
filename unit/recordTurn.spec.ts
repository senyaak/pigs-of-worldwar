// R1 (#657) — A VEHICLE STANDS AT ITS STORED YAW, turned by the yaw NEGATED;
// a building or a prop by the yaw itself, each less a quarter. A pickup, which takes
// no quarter off, is unit/pickupTurn.spec.ts's.
//
// exe: objects/getting-inside.md § What `yaw` is differs by class — a building's
// constructor turns field 5 into `F − 0x400` (0x43F3A3), a vehicle's into
// `−0x400 − F` (0x499C76); objects/vehicle-yaws.md § Field 5 is the yaw — the
// loader's vehicle arm pushes field 5 at 0x2A (0x4A5C86) and the constructor
// turns it at 0x499C76..0x499C89 before 0x4A95A0 builds the matrix. The art, the
// collider and the hull all hang off that one matrix.

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { driveHull } from '../src/lib/game/battle/hull'
import type { BattleCore } from '../src/lib/game/battle/core'
import { Game } from '../src/lib/game/game'
import { colliderBox } from '../src/lib/game/hullCollider'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { createIndoors } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { recordTurn } from '../src/lib/game/recordTurn'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** A turn's 4096ths in radians. */
const radians = (units: number): number => (units / 4096) * 2 * Math.PI

/**
 * SNAKE's CARRY, record 20, stored at yaw 2736 (`objects/vehicle-yaws.py`, the
 * table in `objects/vehicle-yaws.md` § Every vehicle on the shipped maps). Set on
 * flat ground at the origin here, its box's bottom on the ground: only the yaw is
 * the map's.
 */
const SNAKE_CARRY_YAW = 2736
/** Twice a CARRY's kind box (lib/game/vehicles.ts, `HULL_SHAPES`, 0x499D3D): the
 * collider is the kind's whatever the record carries, so these extents turn
 * nothing and only set the record's middle over the ground. */
const CARRY_RECORD = { x: 768, y: 384, z: 512 }

const record = (name: string, yaw: number, box: MapObject['box'] = CARRY_RECORD): MapObject => ({
  name,
  id: 20,
  type: 0,
  x: 0,
  y: box.y / 2,
  z: 0,
  yaw: radians(yaw),
  pitch: 0,
  roll: 0,
  shape: 0,
  box,
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31)
})

/** Two turns are the same turn: their model +x, `(cos t, −sin t)`, agree. */
const expectSameTurn = (turn: number, expected: number, what: string): void => {
  expect(Math.cos(turn), what).toBeCloseTo(Math.cos(expected), 9)
  expect(Math.sin(turn), what).toBeCloseTo(Math.sin(expected), 9)
}

// exe: 0x499C76 — the matrix yaw of SNAKE's CARRY 20 is −0x400 − 2736, which is
// 336 of 4096, its art's +x along (0.870, −0.493) where the yaw itself less a
// quarter would have put it along (−0.870, −0.493).
const CARRY_MATRIX = radians(-0x400 - SNAKE_CARRY_YAW)

test.describe('R1 a vehicle stands at its yaw, negated', () => {
  test('WHEN SNAKE\'s CARRY loads THEN its art is turned by its yaw negated, less a quarter', { tag: '@nodata' }, () => {
    expectSameTurn(recordTurn(record('CARRY', SNAKE_CARRY_YAW)), CARRY_MATRIX, 'the art')
    expect(Math.cos(recordTurn(record('CARRY', SNAKE_CARRY_YAW)))).toBeCloseTo(0.87, 2)
  })

  test('…its box the same: the collider and the mount', { tag: '@nodata' }, () => {
    const carry = record('CARRY', SNAKE_CARRY_YAW)
    // exe: objects/vehicle-collision.md § The box turns with the hull — the one
    // collider hangs off the body's matrix.
    expectSameTurn(new ObstacleField([carry]).obstacles[0].turn, CARRY_MATRIX, 'the collider')
    expectSameTurn(createIndoors([carry], () => {}, () => 0).all()[0].box.turn, CARRY_MATRIX, 'the mount')
  })

  test('…and its hull drives off along that turned axis', { tag: '@nodata' }, () => {
    const query = terrain(() => 0)
    const carry = record('CARRY', SNAKE_CARRY_YAW)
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
    const indoors = createIndoors([carry], () => {}, () => 0)
    const field = new ObstacleField([carry])
    const hull = indoors.all()[0]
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
    const from = { x: hull.box.x, z: hull.box.z }
    driveHull(core, driver, hull, FRAME_SECONDS)
    const moved = { x: hull.box.x - from.x, z: hull.box.z - from.z }
    const length = Math.hypot(moved.x, moved.z)
    expect(length, 'it moved').toBeGreaterThan(0)
    // exe: 0x499C76 — forward is the hull's own +x, (cos M, −sin M) of its matrix
    // yaw M (lib/game/drive.ts, `driveAxis`). Each axis of the step is whole units
    // (`wholeStep`), so the direction holds to a hundredth; the yaw itself less a
    // quarter would have sent it along (−0.870, −0.493).
    expect(moved.x / length).toBeCloseTo(Math.cos(CARRY_MATRIX), 2)
    expect(moved.z / length).toBeCloseTo(-Math.sin(CARRY_MATRIX), 2)
  })

  test('a vehicle stored at yaw zero is where it always was', { tag: '@nodata' }, () => {
    // exe: 0x499C76 and 0x43F3A3 — at F = 0 both give −0x400.
    expectSameTurn(recordTurn(record('TANK', 0)), radians(-0x400), 'the TANK')
  })

  test('UNCHANGED: a building is turned by its yaw itself, less a quarter', { tag: '@nodata' }, () => {
    // exe: 0x43F3A3 — `F − 0x400`.
    expectSameTurn(recordTurn(record('SHELTER', SNAKE_CARRY_YAW)), radians(SNAKE_CARRY_YAW - 0x400), 'SHELTER')
    expectSameTurn(recordTurn(record('PILLBOX', 1000)), radians(1000 - 0x400), 'PILLBOX')
  })
})
