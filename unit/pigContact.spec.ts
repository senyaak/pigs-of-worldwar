// PHASE 002 (domain) — a flung pig's bounce, by the pig body's own contact
// methods (`movement/pig-contact.md`). Pure, no Electron.
//
// The worked numbers are the note's own table, § Worked from the formula, which
// `movement/pig-contact.py` gets by running the exe's slot 9 (0x412070) on these
// inputs: a pig at 0.25 / 0.65, its first touch at 100 down and 100 along on a
// level surface.

import { test, expect } from '@playwright/test'

import {
  FIXED,
  FREE,
  FRAME_SECONDS,
  TILE_MATERIALS,
  WALL_MATERIAL,
  easeBounciness,
  fromExeSpeed
} from '../src/lib/game/ballistics'
import type { Bounciness, Velocity } from '../src/lib/game/ballistics'
import { bounceKick } from '../src/lib/game/landing'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField, faceNormal } from '../src/lib/game/obstacles'
import type { Obstacle, Obstruction } from '../src/lib/game/obstacles'
import type { MapObject } from '../src/lib/formats/pog'
import {
  BUILDING_MATERIAL,
  MetKind,
  PIG_MASS,
  contactPair,
  respondPigToBody,
  respondToStill,
  touched
} from '../src/lib/game/pigContact'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** Up, out of a level surface: −y in game space. */
const UP: Velocity = { x: 0, y: -1, z: 0 }
/** 100 along and 100 down, a frame. */
const ARRIVING: Velocity = { x: 100, y: 100, z: 0 }

const FREE_GROUND = terrain(() => 0)
const WALL_GROUND = terrain(
  () => 0,
  () => ({ type: 0x80, slip: 0 })
)

/** What the exe's slot 9 leaves of `ARRIVING`, met with `other`'s pair. */
const leaves = (pig: Bounciness, met: Parameters<typeof contactPair>[1]): { along: number; up: number } => {
  const after = respondToStill(ARRIVING, UP, contactPair(pig, met))
  return { along: after.x, up: -after.y }
}

// ——— the pair: the product of the two ———

test('the first touch of each surface, as the exe works it', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md § Worked from the formula — slot 9, 0x412070,
  // e = e_pig * e_other and mu = mu_pig * mu_other (0x41209e..0x4120ab).
  const rows: [Parameters<typeof contactPair>[1], number, number, number][] = [
    // a free tile of type 0 (0.40 / 0.40, the table 0x4C0088)
    [{ kind: MetKind.Ground, material: TILE_MATERIALS[0] }, 0.26, 87.4, 26.0],
    // type 2 (0.60 / 0.44)
    [{ kind: MetKind.Ground, material: TILE_MATERIALS[2] }, 0.286, 80.7, 28.6],
    // type 8 (0.10 / 0.20)
    [{ kind: MetKind.Ground, material: TILE_MATERIALS[8] }, 0.13, 97.2, 13.0],
    // a blocked tile (0.01 / 0.99, 0x41564C..0x415669)
    [{ kind: MetKind.Ground, material: WALL_MATERIAL }, 0.643, 99.6, 64.3],
    // a building (0.6 / 0.4, 0x43F339..0x43F356)
    [{ kind: MetKind.Building }, 0.26, 81.1, 26.0],
    // anything at rest: the pig's own pair stands in (0x411CD2..0x411CEC,
    // 0x411662..0x41167C), so it is squared
    [{ kind: MetKind.Resting }, 0.422, 91.1, 42.2]
  ]
  for (const [met, e, along, up] of rows) {
    expect(contactPair(FREE, met).restitution).toBeCloseTo(e, 2)
    const out = leaves(FREE, met)
    expect(out.along).toBeCloseTo(along, 1)
    expect(out.up).toBeCloseTo(up, 1)
  }
  // exe: 0x43F339..0x43F356 — every kind of building the same pair.
  expect(BUILDING_MATERIAL).toEqual({ friction: 0.6, restitution: 0.4 })
})

test('nothing answers a pig already leaving, and the friction never takes more than the slide', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x41211d..0x41212c — `vn >= 0.0` returns.
  const leaving = { x: 100, y: -100, z: 0 }
  expect(respondToStill(leaving, UP, { friction: 1, restitution: 1 })).toEqual(leaving)
  // exe: 0x410F70 with no second body — cut to the whole slip: a slow slide
  // under a hard landing stops along the surface, never reverses.
  const stopped = respondToStill({ x: 5, y: 100, z: 0 }, UP, { friction: 0.5, restitution: 0.2 })
  expect(stopped.x).toBeCloseTo(0, 6)
  expect(stopped.y).toBeCloseTo(-20, 6)
})

// ——— R1, R3, R4: the flight's own contact ———

/** A thrown pig `above` its floor, `along` and `down` exe units a frame; one
 * short step, so gravity and drag move the arrival by a hair. */
function contact(ground: TerrainQuery, obstruction: Obstruction, floor: number, along: number, down: number): LocomotionState {
  const state = createLocomotion(ground, 0, 0, 0)
  state.y = floor - 0.05
  state.airborne = { vx: fromExeSpeed(along), vy: fromExeSpeed(down), vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(state, ground, { walk: 0, turn: 0, jump: false }, 1 / 600, obstruction)
  expect(state.impact, 'the fixture made a contact').not.toBeNull()
  return state
}

/** The velocity a bounce left, in exe units a frame: along, and up. */
const bounced = (state: LocomotionState): { along: number; up: number } => {
  const a = state.airborne
  expect(a, 'it bounced').not.toBeNull()
  if (a === null) return { along: NaN, up: NaN }
  return { along: a.vx * FRAME_SECONDS, up: -a.vy * FRAME_SECONDS }
}

test('R1: a flung pig first touching type-0 ground keeps about a quarter of its fall, plus the kick', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x4C0088 — 0.65 times type 0's 0.40 comes back,
  // 26.0 of 100, and 87.4 of the 100 along survives the friction.
  // exe: movement/landing.md, 0x471247..0x471305 — then the bounce arm ADDS its
  // kick straight up: ((141 >> 3) * 0xA66) >> 12 = 11, the arrival the full
  // length of (100, 100), truncated.
  expect(bounceKick(fromExeSpeed(141.4), FREE.restitution, true) * FRAME_SECONDS).toBe(11)
  const out = bounced(contact(FREE_GROUND, NO_OBSTACLES, 0, 100, 100))
  expect(out.along).toBeCloseTo(87.4, 0)
  expect(out.up).toBeCloseTo(26.0 + 11, 0)
})

test('R1: on a wall tile nearly two thirds comes back, and almost all the slide is kept', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x41564C..0x415669 — the blocked tile's
  // 0.01 / 0.99: e 0.643, 99.6 along; the kick on top as on free ground
  // (its tilt on a blocked tile is not built).
  const out = bounced(contact(WALL_GROUND, NO_OBSTACLES, 0, 100, 100))
  expect(out.along).toBeCloseTo(99.6, 0)
  expect(out.up).toBeCloseTo(64.3 + 11, 0)
})

/** A .POG record, with only the fields collision reads: a 512 cube at the origin,
 * lying along the world's axes (`modelRotationY` of −π/2 is no turn). */
const record = (name: string): MapObject => ({
  name,
  id: 1,
  type: 0,
  x: 0,
  y: 0,
  z: 0,
  yaw: -Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 512, y: 512, z: 512 },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31)
})
/** Its top: the centre at 0, half of 512 up (game Y-down). */
const TOP = -256

test('R3: a crate at rest is met with the pig\'s own pair squared, a building with its own', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x411662..0x41167C — a crate at rest: e 0.422,
  // 91.1 along; no kick off an object (0x471256).
  const crate = new ObstacleField([record('CRATE1')])
  const onCrate = bounced(contact(FREE_GROUND, crate, TOP, 100, 100))
  expect(onCrate.along).toBeCloseTo(91.1, 0)
  expect(onCrate.up).toBeCloseTo(42.2, 0)
  // exe: 0x43F339..0x43F356 — a building's 0.6 / 0.4: e 0.26, 81.1 along.
  const pillbox = new ObstacleField([record('PILLBOX')])
  const onBuilding = bounced(contact(FREE_GROUND, pillbox, TOP, 100, 100))
  expect(onBuilding.along).toBeCloseTo(81.1, 0)
  expect(onBuilding.up).toBeCloseTo(26.0, 0)
})

test('R3: a roof over a wall tile is the same as a roof over free ground', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x470FEE, 0x4711DE — nothing in a bounce off
  // an object asks the map: not the tile's pair, not its normal.
  const crate = new ObstacleField([record('CRATE1')])
  const hill = terrain((x) => -400 + x / 2)
  const overFree = bounced(contact(FREE_GROUND, crate, TOP, 100, 100))
  const overWall = bounced(contact(WALL_GROUND, crate, TOP, 100, 100))
  const overHill = bounced(contact(hill, crate, TOP, 100, 100))
  expect(overWall).toEqual(overFree)
  expect(overHill.along).toBeCloseTo(overFree.along, 6)
  expect(overHill.up).toBeCloseTo(overFree.up, 6)
})

test('R4: an object\'s top stops an arrival under 25 dead; a faster one bounces with no kick, in clip 39', { tag: '@nodata' }, () => {
  // exe: movement/landing.md, 0x4711DE -> 0x47123A — kind 0 under 25 settles.
  const crate = new ObstacleField([record('CRATE1')])
  const slow = contact(FREE_GROUND, crate, TOP, 0, 24.5)
  expect(slow.airborne).toBeNull()
  expect(slow.y).toBe(TOP)
  // exe: 0x471256 — the kick is kind 1's alone; 0x471320 — clip 39. Straight
  // down at 40: 0.4225 of it comes back and nothing more.
  const fast = contact(FREE_GROUND, crate, TOP, 0, 40)
  expect(bounced(fast).up).toBeCloseTo(40 * 0.4225, 0)
  updateLocomotion(fast, FREE_GROUND, { walk: 0, turn: 0, jump: false }, 1 / 600, crate)
  expect(fast.clip).toBe(ANIM.BOUNCE)
})

test('a plain jump lands dead whatever the arrival', { tag: '@nodata' }, () => {
  // exe: movement/landing.md § A plain landing is another routine — `Pig::Land`
  // zeroes the velocity (0x47095c) and asks no speed: no bounce, no kick.
  const state = createLocomotion(FREE_GROUND, 0, 0, 0)
  state.y = -0.05
  state.airborne = { vx: fromExeSpeed(100), vy: fromExeSpeed(100), vz: 0, bouncing: false, pushIn: null }
  updateLocomotion(state, FREE_GROUND, { walk: 0, turn: 0, jump: false }, 1 / 600)
  expect(state.airborne).toBeNull()
  expect(state.clip).toBe(ANIM.LAND)
})

// ——— R2: the per-touch step ———

const fixed = (pair: Bounciness): [number, number] => [Math.round(pair.friction * FIXED), Math.round(pair.restitution * FIXED)]

test('R2: off free ground or an object the pig grows grippier and deader, touch by touch', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x4772CF..0x47730C and 0x477718..0x47777A —
  // friction +0x15E up to 0xD99, restitution −0x199 down to 0xCC; the note's
  // list of the first eight touches, 0.25 / 0.65 to 0.85 / 0.05.
  const seen: [number, number][] = []
  let pair = FREE
  for (let touch = 0; touch < 9; touch++) {
    seen.push(fixed(pair))
    pair = touched(pair, false)
  }
  expect(seen).toEqual([
    [0x400, 0xa66],
    [0x55e, 0x8cd],
    [0x6bc, 0x734],
    [0x81a, 0x59b],
    [0x978, 0x402],
    [0xad6, 0x269],
    [0xc34, 0xd0],
    [0xd92, 0xcc],
    [0xd99, 0xcc]
  ])
})

test('R2: a wall tile steps it the other way, slippery and lively', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x477313..0x477350 — friction −0x15E down to
  // 0x266, restitution +0x199 up to 0xD99: 0.15 / 0.85 by the third touch.
  expect(fixed(touched(FREE, true))).toEqual([0x2a2, 0xbff])
  expect(fixed(touched(touched(FREE, true), true))).toEqual([0x266, 0xd98])
  expect(fixed(touched(touched(touched(FREE, true), true), true))).toEqual([0x266, 0xd99])
  // A value already past its limit is left there (the skips at 0x4772D3,
  // 0x477317).
  expect(fixed(touched({ friction: 0xe00 / FIXED, restitution: 0x80 / FIXED }, false))).toEqual([0xe00, 0x80])
})

test('R2: each contact of the flight steps the pair the next one uses', { tag: '@nodata' }, () => {
  // exe: 0x4772C0..0x47736E — the landscape callback steps the pair after the
  // handler, forked on the wall at the pig's own position.
  const free = contact(FREE_GROUND, NO_OBSTACLES, 0, 100, 100)
  expect(fixed(free.bounciness)).toEqual([0x55e, 0x8cd])
  // On the wall tile the feet are down in a wall, so the wedge's own per-frame
  // ease runs after it, the share of a frame this step is (movement/walls.md,
  // 0x46fd50): the touch's 0x2A2 / 0xBFF, then that.
  const wall = contact(WALL_GROUND, NO_OBSTACLES, 0, 100, 100)
  expect(touched(FREE, true)).toEqual({ friction: 0x2a2 / FIXED, restitution: 0xbff / FIXED })
  expect(wall.bounciness).toEqual(easeBounciness(touched(FREE, true), true, false, 1 / 600))
  // exe: 0x477718..0x47777A — an object's top steps it as free ground does,
  // whatever tile is under it.
  const crate = new ObstacleField([record('CRATE1')])
  expect(fixed(contact(WALL_GROUND, crate, TOP, 100, 100).bounciness)).toEqual([0x55e, 0x8cd])
  // The second touch of type-0 ground meets 0.34 / 0.55: e 0.55 × 0.40.
  free.y = -0.05
  const second = free.airborne
  expect(second).not.toBeNull()
  if (second === null) return
  free.airborne = { ...second, vx: fromExeSpeed(100), vy: fromExeSpeed(100) }
  updateLocomotion(free, FREE_GROUND, { walk: 0, turn: 0, jump: false }, 1 / 600)
  const kick = bounceKick(fromExeSpeed(141.4), 0x8cd / FIXED, true) * FRAME_SECONDS
  expect(bounced(free).up).toBeCloseTo((0x8cd / FIXED) * TILE_MATERIALS[0].restitution * 100 + kick, 0)
})

test('R2: a flight meeting an object\'s side is one contact, and steps the pair once', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x477718..0x47777A — `Pig::OnHit`'s FLYING arm
  // steps it at every object contact; the remake's meeting is one contact
  // (the bounce off the side itself is #771).
  const wall: Obstruction = { ...NO_OBSTACLES, blocks: () => true }
  const state = createLocomotion(FREE_GROUND, 0, 0, 0)
  state.y = -1000
  state.airborne = { vx: fromExeSpeed(100), vy: 0, vz: 0, bouncing: false, pushIn: null, hurled: true }
  for (let frame = 0; frame < 3; frame++) updateLocomotion(state, FREE_GROUND, { walk: 0, turn: 0, jump: false }, 1 / 600, wall)
  expect(fixed(state.bounciness)).toEqual([0x55e, 0x8cd])
})

// ——— R5: two bodies, and the friction cap's sign ———

test('R5: between two pigs the friction cap never acts, and the full mu J is taken', { tag: '@nodata' }, () => {
  // exe: movement/pig-contact.md, 0x411D24..0x41204B — J = (1 + e)|un| /
  // (1/mB + 1/mA), the pig +P/mA, the other −P/mB; the cap 0x410F70 measures
  // F/mA − F/mB (0x4112BF..0x411310, 0x41137E, 0x4113B8), 0 for 30 and 30.
  expect(PIG_MASS).toBe(30)
  const pair = contactPair(FREE, { kind: MetKind.Resting }) // two free pigs: 0.4225 / 0.0625
  const [a, b] = respondPigToBody(
    { velocity: { x: 2, y: 100, z: 0 }, mass: PIG_MASS },
    { velocity: { x: 0, y: 0, z: 0 }, mass: PIG_MASS },
    UP,
    pair
  )
  // J = 1.4225 × 100 × 15 = 2133.75; mu J = 133.36, 4.445 a frame each way —
  // more than the slip of 2, so the slide REVERSES (a true cap would stop at 1).
  expect(a.x).toBeCloseTo(2 - 4.445, 2)
  expect(b.x).toBeCloseTo(4.445, 2)
  // The normal part comes back at e of the closing speed, shared: 0.4225 × 100.
  expect(a.y).toBeCloseTo(100 - 71.125, 1)
  expect(b.y).toBeCloseTo(71.125, 1)
  expect(b.y - a.y).toBeCloseTo(42.25, 1)
})

test('R5: with unequal masses the cap measures the difference of the two shares', { tag: '@nodata' }, () => {
  // exe: 0x41137E, 0x4113B8 — the second body's share subtracted, where the sum
  // is the true change. 30 against 15: J = 142.25 / (1/15 + 1/30) = 1422.5,
  // mu J = 88.9; the exe measures 88.9 × |1/30 − 1/15| = 2.96 > 2 and cuts F to
  // 60, where the sum would cut it to 20 and leave no slip.
  const pair = contactPair(FREE, { kind: MetKind.Resting })
  const [a, b] = respondPigToBody(
    { velocity: { x: 2, y: 100, z: 0 }, mass: 30 },
    { velocity: { x: 0, y: 0, z: 0 }, mass: 15 },
    UP,
    pair
  )
  expect(a.x).toBeCloseTo(0, 6)
  expect(b.x).toBeCloseTo(4, 6)
  // …and two bodies already parting take nothing (0x411e94..0x411ea3).
  const parting = respondPigToBody(
    { velocity: { x: 0, y: -10, z: 0 }, mass: 30 },
    { velocity: { x: 0, y: 0, z: 0 }, mass: 30 },
    UP,
    pair
  )
  expect(parting[0]).toEqual({ x: 0, y: -10, z: 0 })
})

// ——— the remake's own faces ———

test('an object\'s top looks up, a ramp\'s square to its slope', { tag: '@nodata' }, () => {
  // Not the exe's: its bridge and ramp pieces are ellipsoids (docs/facts/
  // bridges-and-ramps.md), and the remake's box with a sloped top is its own
  // stand-in. The normal is that face's, and never the ground's under it.
  const box: Obstacle = { id: 1, x: 0, z: 0, top: -512, bottom: 0, halfX: 256, halfZ: 256, turn: 0, sloped: false, surface: null }
  expect(faceNormal(box)).toEqual(UP)
  const ramp = faceNormal({ ...box, sloped: true })
  // Rising 512 over 512 along +x: 45°, facing back down towards −x.
  expect(ramp.x).toBeCloseTo(-Math.SQRT1_2, 6)
  expect(ramp.y).toBeCloseTo(-Math.SQRT1_2, 6)
  expect(ramp.z).toBeCloseTo(0, 6)
})
