// PHASE 002 (domain) — a LAID charge drops from where it is born and lies
// level, turned with the map. Pure, no Electron: real lobs over a fixture
// terrain, the layer's `plant` as the laying clip's event calls it.
//
// The reading is in the disasm repo, `weapons/laid-charge-rest.md`: the shot
// arm makes TNT (37, kind 53) and skill 38's charge (kind 52) with a charge
// of 0 and a pitch of 0 (0x47B3EC, 0x47B3F3), at bone 5 + row 2 of 0x4D0EE0
// (0x47A128), with gravity on from birth (row +0x24 = 1, 0x4A8E4B..0x4A8E55).
// § The point measured where that is (`laid-charge-birth.py`); § It stops dead
// is what the first touch does; § Born with its box in the ground is the
// first step of one born under the surface (`laid-charge-under-ground.py`).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { CrateContact } from '../src/lib/game/bodyTouch'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { LAID_CHARGE } from '../src/lib/game/gauge'
import { lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { LAID_BIRTH, chargeHalfHeight, laidBirth, stillsOnTouch } from '../src/lib/game/laidCharge'
import { LOB_STEP, createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import { birthPose, lobPose } from '../src/lib/game/projectilePose'
import { jointToWorld } from '../src/lib/game/skeleton'
import { SKILL } from '../src/lib/game/skills'
import { fromExeY } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { NO_SHELLS } from './mineWorld'

/** The top of a pig's box over its feet (exe: movement/collision-box.md,
 * 0x466F19, 0x479860). */
const PIG_TOP = 320

const TNT = SKILL.TNT
/** Skill 38, kind 52: TNT's taller twin. */
const SUPER_TNT = 38

const pigAt = (at: { x: number; y: number; z: number }, id: number, heading = 0): Pig =>
  ({
    id,
    name: 'SAPPER',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { ...at },
    body: NO_BODY,
    heading,
    pigClass: 5,
    record: 5,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Field {
  lobs: Lobs
  pigs: Pig[]
  heard: BattleEvent[]
}

/** Real lobs over real mines on the fixture terrain `elevation` (up-positive),
 * every tile wet when `wet`, the crates `crates` answers for. */
function field(
  options: { elevation?: (x: number, z: number) => number; wet?: boolean; crates?: CrateContact } = {}
): Field {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const pigs: Pig[] = []
  const query = terrain(options.elevation ?? (() => 0), () => (options.wet === true ? { type: TILE_WATER | 4 } : {}))
  const shared = {
    pigs: () => pigs,
    targets: [],
    present: () => true,
    training: false,
    query,
    // The birth point is the exe's measured one: the plant asks no hand.
    pose: NO_POSE,
    random: () => 0
  }
  const mines = createMines({ ...shared, ...NO_SHELLS }, emit)
  const lobs = createLobs(
    { ...shared, obstacles: new ObstacleField([]), mines, ...(options.crates ? { crates: options.crates } : {}) },
    emit
  )
  return { lobs, pigs, heard }
}

/** `pig` lays what it holds, and the one charge made. */
function lay(lobs: Lobs, pig: Pig, skill: number): Lobbed {
  pig.holding = skill
  expect(lobs.plant(pig, LAID_CHARGE)).toBe(true)
  const made = lobs.all()
  expect(made).toHaveLength(1)
  return made[0]
}

/** One of the exe's frames. */
const frame = (lobs: Lobs): void => lobs.update(FRAME_SECONDS)

/** The kind of a skill's row, which the spec cannot do without. */
const kindOf = (skill: number): number => {
  const row = lobOf(skill)
  if (row === null) throw new Error(`skill ${skill} has no row`)
  return row.kind
}

const count = (heard: BattleEvent[], kind: BattleEvent['kind']): number =>
  heard.filter((one) => one.kind === kind).length

test('R1: TNT is born 181.3 forward and 10.0 to the side of its layer, outside the layer’s box', { tag: '@nodata' }, () => {
  const heading = 0.7
  const layer = pigAt({ x: 1000, y: 0, z: 1000 }, 1, heading)
  const at = laidBirth(layer, 53)
  const dx = at.x - layer.position.x
  const dz = at.z - layer.position.z
  // Forward is (sin h, cos h), as every step a pig takes is.
  const forward = dx * Math.sin(heading) + dz * Math.cos(heading)
  // exe: weapons/laid-charge-rest.md § The point, laid-charge-birth.py — clip
  // 77's keyframe 8, bone 5 + (0, 0, 100) on the half-size skeleton: 181.3
  // forward, 10.0 toward bone 5's arm (the model's +z), 181.6 across the ground
  expect(forward).toBeCloseTo(181.3, 6)
  expect(Math.hypot(dx, dz)).toBeCloseTo(181.6, 1)
  // …and the side is the drawn model's own +z, as the scene turns a pig's art.
  const side = jointToWorld(
    { at: { x: 0, y: 0, z: 0 }, facing: { x: 0, y: 0, z: 0, w: 1 } },
    { x: 0, y: 0, z: 1 },
    { at: { x: 0, y: 0, z: 0 }, heading, footOffset: 0 }
  )
  const across = dx * side.x + dz * side.z
  expect(across / Math.hypot(side.x, side.z)).toBeCloseTo(10.0, 6)
  // exe: weapons/laid-charge-rest.md § It cannot land on its own layer — the
  // layer's box reaches at most 80·√2 = 113.1 across the ground
  expect(Math.hypot(dx, dz)).toBeGreaterThan(80 * Math.SQRT2)
  // exe: § The point — 77.8 over the bottom of the layer's box, its feet; the
  // charge's centre there and its box half-height b = 64 (0x4322A2, halved by
  // 0x405650) under it, an exe height through fromExeY as every one is
  expect(LAID_BIRTH.up).toBe(77.8)
  expect(chargeHalfHeight(53)).toBe(fromExeY(64))
  expect(at.y).toBeCloseTo(layer.position.y - fromExeY(77.8 - 64), 9)
})

test('R1: TNT falls under gravity of 10 a frame squared and lies straight below', { tag: '@nodata' }, () => {
  // The layer stands 400 up, on a ledge the terrain does not draw, so the fall
  // is long enough to see.
  const { lobs, heard } = field()
  const layer = pigAt({ x: 1000, y: -400, z: 1000 }, 1)
  const charge = lay(lobs, layer, TNT)
  const born = { x: charge.x, y: charge.y, z: charge.z }
  // exe: weapons/laid-charge-rest.md § It is born with no speed — 0x47B3EC,
  // 0x432159..0x432173, and 0x4A910B sets no velocity
  expect(Math.hypot(charge.vx, charge.vy, charge.vz)).toBe(0)
  expect(charge.resting).toBe(false)
  const fall: number[] = []
  for (let i = 0; i < 4; i++) {
    frame(lobs)
    fall.push(charge.y - born.y)
  }
  // exe: weapons/laid-charge-rest.md § It falls straight down — the integrator
  // stores p + v with the old velocity, then adds gravity 10 (0x410F0A,
  // 0x410F12; row +0x24 = 1, 0x4A8E55): 0, 10, 30, 60 down (Y-down)
  fall.forEach((down, i) => expect(down).toBeCloseTo([0, 10, 30, 60][i], 6))
  for (let i = 0; i < 25 && !charge.resting; i++) frame(lobs)
  // exe: 0x437FA5..0x438048 — stilled and seated on the ground under it, its
  // underside on the ground; it goes nowhere across
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeCloseTo(0, 6)
  expect([charge.x, charge.z]).toEqual([born.x, born.z])
  expect(Math.hypot(charge.vx, charge.vy, charge.vz)).toBe(0)
  // UNCHANGED: the fuse runs from the birth — 50 of arming and 125 of fuse,
  // the jitter pinned to 0 (row 0x4C2874; 0x436A62) — and then it goes off.
  for (let t = charge.age; t < fromExeFrames(50 + 125) - FRAME_SECONDS; t += FRAME_SECONDS) frame(lobs)
  expect(count(heard, 'blasted')).toBe(0)
  for (let i = 0; i < 3; i++) frame(lobs)
  expect(count(heard, 'blasted')).toBe(1)
})

test('R1: TNT on flat ground falls the 13.8 to the ground and rests there', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const charge = lay(lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), TNT)
  // exe: weapons/laid-charge-rest.md § Born with its box in the ground — TNT's
  // bottom face is born 13.8 over the ground under the layer (77.8 − 64)
  expect(charge.y).toBeCloseTo(-fromExeY(13.8), 9)
  const born = { x: charge.x, z: charge.z }
  for (let i = 0; i < 5; i++) frame(lobs)
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeCloseTo(0, 9)
  expect([charge.x, charge.z]).toEqual([born.x, born.z])
})

test('R1: skill 38’s charge is born 18.2 into flat ground and is lifted onto it on its first step', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const charge = lay(lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), SUPER_TNT)
  expect(kindOf(SUPER_TNT)).toBe(52)
  // exe: weapons/laid-charge-rest.md § Born with its box in the ground — b =
  // 96 for kind 52 (0x432296, halved by 0x405650 at 0x40568C): its bottom face
  // is born 18.2 under the ground (77.8 − 96). Y-down: under is a greater y.
  expect(chargeHalfHeight(52)).toBe(fromExeY(96))
  expect(charge.y).toBeCloseTo(fromExeY(18.2), 9)
  frame(lobs)
  // exe: 0x40E6D0 lifts it on the first step and the landing arm seats it at
  // the ground under the birth point (0x437FC0..0x438048): no drop, one step
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeCloseTo(0, 9)
})

test('R1: laid on a slope it rests level, directly below where it was born, and never slides', { tag: '@nodata' }, () => {
  // A plane falling away ahead of the layer, 0.5 down for every unit of z.
  const { lobs } = field({ elevation: (_x, z) => -(z - 1000) * 0.5 })
  const charge = lay(lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), TNT)
  const born = { x: charge.x, z: charge.z }
  for (let i = 0; i < 25 && !charge.resting; i++) frame(lobs)
  expect(charge.resting).toBe(true)
  // exe: 0x437FA5..0x438048 — y is the ground under (x, z) plus its half,
  // x and z the birth point's; slot +0x48 (0, 0, 0) sets its turn to none
  expect([charge.x, charge.z]).toEqual([born.x, born.z])
  expect(charge.y).toBeCloseTo((born.z - 1000) * 0.5, 6)
  expect(lobPose(charge)).toEqual({ pitch: 0, yaw: 0 })
  // exe: weapons/laid-charge-rest.md § The ground — off the world's list
  // (0x4A9E50), nothing moves it: it does not slide down the slope
  for (let i = 0; i < 50; i++) frame(lobs)
  expect([charge.x, charge.y, charge.z]).toEqual([born.x, (born.z - 1000) * 0.5, born.z])
})

test('R1: dropped onto another pig it rests on top of it, where it touched', { tag: '@nodata' }, () => {
  const { lobs, pigs, heard } = field()
  // The layer stands 600 up, on a ledge the terrain does not draw: the charge
  // has a way down to the pig standing under the birth point.
  const layer = pigAt({ x: 1000, y: -600, z: 1000 }, 1)
  const below = laidBirth(layer, 53)
  pigs.push(layer, pigAt({ x: below.x, y: 0, z: below.z }, 2))
  const charge = lay(lobs, layer, TNT)
  for (let i = 0; i < 25 && !charge.resting; i++) frame(lobs)
  // exe: weapons/laid-charge-rest.md § A body — 0x4384DF stills it where it
  // touched and takes no height: on top of the pig, not on the ground under it.
  // It touches with its own box, TNT's 64 × 128 × 64 (0x4322A2), level and
  // seated by its underside (lib/game/laidCharge.ts `chargeCentre`), on the
  // pig's box, its top 320 over its feet (movement/collision-box.md, 0x466F19):
  // its underside comes to rest within one step of the pig's top.
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeLessThan(-PIG_TOP + LOB_STEP)
  expect(charge.y).toBeGreaterThan(-PIG_TOP)
  expect([charge.x, charge.z]).toEqual([below.x, below.z])
  // …and nothing goes off: the body's burst is state 2's alone (0x438462)
  expect(count(heard, 'blasted')).toBe(0)
})

test('R1: dropped onto a crate it rests on top of it, and the crate is told', { tag: '@nodata' }, () => {
  const layer = pigAt({ x: 1000, y: -300, z: 1000 }, 1)
  const below = laidBirth(layer, 53)
  /** A crate 100 tall under the birth point. */
  const top = -100
  const told: number[] = []
  const crates: CrateContact = {
    touching: (at) =>
      Math.abs(at.x - below.x) < 64 && Math.abs(at.z - below.z) < 64 && at.y >= top && at.y <= 0 ? 7 : null,
    touched: (id) => void told.push(id)
  }
  const { lobs } = field({ crates })
  const charge = lay(lobs, layer, TNT)
  for (let i = 0; i < 25 && !charge.resting; i++) frame(lobs)
  // exe: weapons/laid-charge-rest.md § A body — a crate is a body like any
  // other: 0x4384DF stills it on top of it, where it touched
  expect(charge.resting).toBe(true)
  expect(charge.y).toBeLessThan(top)
  expect(charge.y).toBeGreaterThan(top - 2 * LOB_STEP)
  expect(told).toEqual([7])
})

test('R1: dropped into water it splashes, sinks and never goes off', { tag: '@nodata' }, () => {
  const { lobs, heard } = field({ wet: true })
  lay(lobs, pigAt({ x: 1000, y: 0, z: 1000 }, 1), TNT)
  // Past the fuse's whole 175 frames.
  for (let i = 0; i < 250; i++) frame(lobs)
  // exe: weapons/laid-charge-rest.md § Water — slower than 150 a frame
  // (0x437C8C) it is the douse at 0x437CCE: the splash, 25 frames of sinking,
  // and a destructor that skips the blast (0x4328C1 → 0x4357F9)
  expect(count(heard, 'splashed')).toBe(1)
  expect(count(heard, 'doused')).toBe(1)
  expect(count(heard, 'blasted')).toBe(0)
  expect(lobs.all()).toHaveLength(0)
})

test('R2: two pigs facing different ways lay TNT, and both charges lie turned the same way', { tag: '@nodata' }, () => {
  const { lobs } = field()
  const charges = [0.4, 2.5].map((heading, i) => {
    const layer = pigAt({ x: 1000 + 2000 * i, y: 0, z: 1000 }, i + 1, heading)
    layer.holding = TNT
    expect(lobs.plant(layer, LAID_CHARGE)).toBe(true)
    return lobs.all()[i]
  })
  // In the air each wears its layer's yaw at a pitch of 0: the constructor's
  // slot +0x48 with (0, yaw, 0) (0x432371; weapons/laid-charge-rest.md § It is
  // born with no speed).
  expect(charges.map((one) => lobPose(one))).toEqual([birthPose(0, 0.4), birthPose(0, 2.5)])
  expect(lobPose(charges[0]).yaw).not.toBe(lobPose(charges[1]).yaw)
  for (let i = 0; i < 5; i++) frame(lobs)
  expect(charges.every((one) => one.resting)).toBe(true)
  // exe: slot +0x48 with (0, 0, 0) at 0x437FBD as the ground's arm stills it
  // (0x437FA5..0x438048): the same yaw, none, whichever way the layer faced
  expect(charges.map((one) => lobPose(one))).toEqual([
    { pitch: 0, yaw: 0 },
    { pitch: 0, yaw: 0 }
  ])
})

test('the kinds stilled where they first touch are the mines’ and the charges’', { tag: '@nodata' }, () => {
  // exe: weapons/laid-charge-rest.md § The ground — the switch at 0x437F4B
  // sends 38..41 to 0x437F82 (40, 41 are the trodden mines, tripped-mine.md)
  // and 52, 53 to 0x437FA5; the body's kind list 0x4384AD..0x4384DD
  expect([38, 39, 52, 53].every(stillsOnTouch)).toBe(true)
  expect(stillsOnTouch(kindOf(SKILL.TNT))).toBe(true)
  // A grenade (kind 24) bounces instead.
  expect(stillsOnTouch(kindOf(19))).toBe(false)
})
