// PHASE 002 (domain) — a computer pig in a TANK: the hull it turns, and the
// ground it never drives over (#688; `ai/vehicle-driver.md`). Pure, no
// Electron.
//
// The bench seats the hands in a TANK: what they write goes into the
// battle's own drive (lib/game/drive.ts, `driveStep`), one exe frame a step,
// and the pig and its barrel read the hull's heading back, as the seat
// 0x49A490 puts them. The barrel has no yaw of its own on a level hull
// (lib/game/barrel.ts), so its heading is the hull's.

import { test, expect } from '@playwright/test'

import { createActuator } from '../src/lib/game/actuator'
import { driveStep } from '../src/lib/game/drive'
import type { DriveState } from '../src/lib/game/drive'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { FACE_WITHIN, faceStep, faceTurn } from '../src/lib/game/faceStep'
import { STILL_FRAMES, VEHICLE_WITHIN } from '../src/lib/game/fireStep'
import type { FireAim } from '../src/lib/game/fireStep'
import { GAUGE_FULL, GAUGE_STEP } from '../src/lib/game/gauge'
import type { HullTilt } from '../src/lib/game/hullFrame'
import type { Order } from '../src/lib/game/orders'
import { SKILL } from '../src/lib/game/skills'
import { TurnBit } from '../src/lib/game/stepBack'
import { terrain } from './fixture'
import { NO_VIEW } from './noView'

/** A TANK, kind 3 of the name table 0x4D9680 (lib/game/vehicles.ts). */
const TANK = 3

/** An exe yaw as the engine's heading (lib/game/targeting.ts, `headingOfYaw`). */
const headingOf = (yaw: number): number => Math.PI / 2 - (yaw * 2 * Math.PI) / 4096

/** …and back, unrounded. */
const yawOf = (heading: number): number => ((Math.PI / 2 - heading) * 4096) / (2 * Math.PI)

/** The TANK's first cell, 47, an AIMED weapon let go on the gauge
 * (exe: skills/menu.md § A vehicle's magazine, 0x442077..0x4420F2; ai/fire.md
 * § 6), aimed straight up +z, the barrel level. */
const SHELL: FireAim = {
  bearing: 1024,
  pitch: 0,
  charge: 0x800,
  skill: SKILL.TANK_AIRBURST,
  aimed: true,
  mount: 'vehicle'
}

interface Seat {
  /** The hull's exe yaw at the start. */
  yaw: number
  /** Something solid all round: every frame of the drive is taken back. */
  boxedIn?: boolean
  holding?: number | null
}

/** A computer pig seated in a TANK standing on flat open ground. */
function seat(options: Seat) {
  const keep = (_x: number, _z: number, _heading: number, from: HullTilt): HullTilt => from
  const world = { query: terrain(() => 0), blocked: () => options.boxedIn === true, setDown: () => 0, lean: keep }
  const hull: DriveState = { kind: TANK, x: 0, y: 0, z: 0, heading: headingOf(options.yaw), lean: { pitch: 0, roll: 0 } }
  let intent = { walk: 0, turn: 0 }
  let holding: number | null = options.holding ?? null
  let gauge: number | null = null
  let fired = false
  /** The hull's yaw after each exe frame, and the walk asked on it. */
  const yaws: number[] = []
  const walks: number[] = []

  const actuator = createActuator({
    at: () => ({ x: hull.x, y: hull.y, z: hull.z, heading: hull.heading }),
    wet: () => false,
    swims: () => false,
    walkSpeed: () => 0,
    aim: () => 0,
    barrel: () => ({ heading: hull.heading, aim: 0 }),
    holding: () => holding,
    mayAct: () => holding !== null,
    swimming: () => false,
    gauge: () => (gauge === null ? null : gauge / GAUGE_FULL),
    intent(walk, turn) {
      intent = { walk, turn }
    },
    aimStep() {},
    aimBy() {},
    fire(held, pressed) {
      if (pressed) gauge = 0
      if (!held && gauge !== null) {
        fired = true
        gauge = null
      }
    },
    hold(skill) {
      holding = skill
    },
    view: NO_VIEW,
    cells: () => ({ flags: () => 0, height: () => 0 }),
    door() {},
    shore() {},
    doorNamed: () => false
  })

  /** Each exe frame: the hands write, the drive carries it out, the gauge
   * climbs 0x50 a frame held (exe: ai/fire.md § 6). */
  const run = (order: Order, atMost = 200): void => {
    actuator.take(order)
    for (let frames = 0; !actuator.idle() && frames < atMost; frames++) {
      actuator.step(FRAME_SECONDS)
      driveStep(hull, world, intent, FRAME_SECONDS)
      walks.push(intent.walk)
      yaws.push(yawOf(hull.heading))
      if (gauge !== null) gauge = Math.min(GAUGE_FULL, gauge + GAUGE_STEP)
    }
  }

  /** What the hull turned on each exe frame, in 4096ths. */
  const turns = (from: number): number[] =>
    yaws.map((yaw, at) => Math.round((at === 0 ? from : yaws[at - 1]) - yaw))

  return { hull, actuator, run, yaws, walks, turns, fired: () => fired }
}

test('#688 R1: off its bearing the TANK turns on the spot, 2 a frame more each frame to 16, and fires where it stands', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-driver.md § It turns the hull, 0x448B18, 0x448BB1 — more
  // than 5 off the barrel's heading (VEHICLE_WITHIN) the fire holds a turn
  // key; the key's accumulator is 4 on the first frame and 4 more each frame
  // to 32 (ai/fire.md § 2, 0x4929DE, 0x492BF5), and the hull halves it
  // (0x49B9E5): 2, 4, …, 16 a frame. 300 off: 72 over the ramp's eight
  // frames, then 16 a frame until it is 4 off, within 5.
  expect(VEHICLE_WITHIN).toBe(5)
  const tank = seat({ yaw: 1024 + 300, holding: SKILL.TANK_AIRBURST })
  tank.run({ kind: 'shoot', aim: SHELL, wait: false, target: null, coin: null })
  const ramp = [2, 4, 6, 8, 10, 12, 14, 16]
  const turning = tank.turns(1024 + 300).filter((one) => one !== 0)
  expect(turning).toEqual([...ramp, ...Array<number>(14).fill(16)])
  expect(tank.yaws.at(-1)).toBeCloseTo(1024 + 4, 6)
  // exe: 0x4449F5..0x444A3A — nothing it answers drives: no walk on any frame,
  // and the hull is where it stood when the shell leaves.
  expect(tank.walks.every((walk) => walk === 0)).toBe(true)
  expect({ x: tank.hull.x, z: tank.hull.z }).toEqual({ x: 0, z: 0 })
  expect(tank.fired()).toBe(true)
  expect(tank.actuator.outcome()).toBe('done')
})

test('#688 R2: a hull that does not turn for twelve frames gives the shot up for the door', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-driver.md § It turns the hull, 0x448BE8..0x448CA0 — each
  // turning frame in a vehicle compares the pig's yaw, the hull's by the seat,
  // with the one it kept: the first frame keeps it, and on the twelfth
  // unchanged one after (`jg` over 10, STILL_FRAMES) the fire hands the shot
  // to the get-out arm 0x4452C0. Boxed in, the drive takes every frame back
  // (objects/vehicle-collision.md, 0x49E7A0), so the hull never turns.
  expect(STILL_FRAMES).toBe(10)
  const boxed = seat({ yaw: 1024 + 300, boxedIn: true })
  boxed.run({ kind: 'shoot', aim: SHELL, wait: true, target: null, coin: null })
  expect(boxed.yaws).toHaveLength(1 + 12)
  expect(boxed.yaws.every((yaw) => Math.abs(yaw - (1024 + 300)) < 1e-6)).toBe(true)
  expect(boxed.actuator.outcome()).toBe('getOut')
  expect(boxed.fired()).toBe(false)
})

test('#688 R3: 0x448860 answers a turn key the shorter way round while the yaw is more than 0x20 off', { tag: '@nodata' }, () => {
  // exe: ai/walk/shot-walk.md § The shot's walk, ai/vehicle-driver.md § It
  // turns the hull — 0x448860 compares the pig's yaw with the bearing to the
  // target, unwrapped: more than 0x20 off (0x448A1C) it answers 4 or 8, 4
  // when the yaw is under the bearing by half a turn or less or over it by
  // more (0x448A21..0x448A51); within 0x20, 0.
  expect(FACE_WITHIN).toBe(0x20)
  expect(faceStep(1024 + 0x20, 1024)).toBeNull()
  expect(faceStep(1024 - 0x20, 1024)).toBeNull()
  expect(faceStep(1024 + 0x21, 1024)).toBe(TurnBit.Right)
  expect(faceStep(1024 - 0x21, 1024)).toBe(TurnBit.Left)
  expect(faceStep(4000, 1024)).toBe(TurnBit.Left)
  expect(faceStep(100, 3000)).toBe(TurnBit.Right)
  // No wrap: 4090 and 10 are 4080 apart, and the pig turns the short way, up.
  expect(faceStep(4090, 10)).toBe(TurnBit.Left)
  // The bearing is 0x44E8E0's from the pig to the point: +z is 1024.
  expect(faceTurn({ x: 0, z: 0, heading: headingOf(1024) }, { x: 0, z: 2000 })).toBeNull()
  expect(faceTurn({ x: 0, z: 0, heading: headingOf(1024 + 0x21) }, { x: 0, z: 2000 })).toBe(TurnBit.Right)
})

test('#688 R3: facing its target in a TANK it turns the hull on the spot, ramped as a held key, to within 0x20', { tag: '@nodata' }, () => {
  // exe: ai/vehicle-driver.md § It turns the hull — the arm's turn key is the
  // player's (0x4417D1..0x441845), ramped 4 to 32 by the accumulator
  // (0x4929DE, 0x492BF5) and halved by the hull (0x49B9E5): 2, 4, …, 16 a
  // frame. 400 off: 72 over the ramp's eight frames, then 16 a frame for
  // nineteen more, to 24 off, within 0x20 (0x448A1C), and the order is done.
  const tank = seat({ yaw: 1024 + 400 })
  tank.run({ kind: 'face', at: { x: 0, z: 2000 }, mount: 'vehicle' })
  const turning = tank.turns(1024 + 400).filter((one) => one !== 0)
  expect(turning).toEqual([2, 4, 6, 8, 10, 12, 14, 16, ...Array<number>(19).fill(16)])
  expect(tank.yaws.at(-1)).toBeCloseTo(1024 + 24, 6)
  expect(tank.actuator.outcome()).toBe('done')
  expect(tank.walks.every((walk) => walk === 0)).toBe(true)
  expect({ x: tank.hull.x, z: tank.hull.z }).toEqual({ x: 0, z: 0 })
})
