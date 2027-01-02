// PHASE 002 (domain) — HOW FAR PAST AN OBJECT'S EDGE A PIG STANDS (#1301): while
// its own box is over the object, and no further.
//
// exe: movement/walk-off.md § The walk's one fall — a step whose box, 32 lower,
// meets nothing starts the fall (0x47956F, 0x4795B2); movement/collision-box.md
// § A pig's box — 80 each way across the ground (0x466F19, 0x40568F, 0x4056A9),
// along the world's axes whichever way the pig looks (0x4065FA).
//
// A deck 1024 square stands 600 over flat ground, its middle at x 0, z 0. CAMP's own
// bridge is e2e/002/ramp.spec.ts's.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { terrain } from './fixture'
import { unturnedYaw } from './unturnedYaw'

/** Half a pig's box across (exe: 0x40568F, 0x4056A9). */
const PIG_SIDE = 80
/** Half the deck's side, and how high its top is. */
const EDGE = 512
const TOP = 600
/** A grunt's step of a frame, 52 (exe: movement/walk-speed.md). */
const STEP = 52

const FLAT = terrain(() => 0)

const object = (over: Partial<MapObject>): MapObject => ({
  name: 'BRIDGE_C',
  id: 1,
  type: 0,
  x: 0,
  y: TOP - 128,
  z: 0,
  yaw: unturnedYaw(over.name ?? 'BRIDGE_C'),
  pitch: 0,
  roll: 0,
  shape: 1,
  box: { x: 2 * EDGE, y: 256, z: 2 * EDGE },
  flags: 0x13f,
  contents: null,
  fields: new Int16Array(31),
  ...over
})

const DECK = new ObstacleField([object({})])

/** Whether `field` holds a pig at (x, z), its feet coming from over it. */
const holds = (field: ObstacleField, x: number, z: number): boolean => field.standOn(x, z, -2000, 0) !== null

/** A pig standing on `field` at (x, z). */
const standing = (field: ObstacleField, x: number, z: number, heading: number): LocomotionState =>
  createLocomotion(FLAT, x, z, heading, { y: -TOP, obstruction: field })

const walk = (state: LocomotionState, field: ObstacleField, jump = false): void =>
  updateLocomotion(state, FLAT, { walk: 1, turn: 0, jump }, STEP_SECONDS, field)

test('R1 WHEN a pig walks off a level object THEN it falls once its middle is more than 80 past the edge, straight on', { tag: '@nodata' }, () => {
  // exe: 0x4795B2, movement/collision-box.md — square to the edge, either way
  // along either axis.
  for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const way = { x: Math.sin(heading), z: Math.cos(heading) }
    const state = standing(DECK, way.x * 300, way.z * 300, heading)
    /** How far past the edge the pig is, and how far off its line. */
    const past = (): number => state.x * way.x + state.z * way.z - EDGE
    const aside = (): number => Math.abs(state.x * way.z - state.z * way.x)
    let stood = -Infinity
    for (let i = 0; i < 200 && state.airborne === null; i++) {
      stood = past()
      expect(-state.y, `${heading}: on the deck at ${stood}`).toBeCloseTo(TOP, 6)
      walk(state, DECK)
    }
    expect(state.airborne, `${heading}: it falls`).not.toBeNull()
    expect(stood, `${heading}: the last place it stood`).toBeLessThanOrEqual(PIG_SIDE)
    expect(stood, `${heading}: and its box still held it there`).toBeGreaterThan(PIG_SIDE - STEP)
    expect(past(), `${heading}: where it let go`).toBeGreaterThan(PIG_SIDE)
    for (let i = 0; i < 400 && state.airborne !== null; i++) walk(state, DECK)
    expect(state.y, `${heading}: down on the ground`).toBeCloseTo(0, 6)
    expect(aside(), `${heading}: straight on`).toBeCloseTo(0, 6)
  }
})

test('R1 WHEN the object is turned THEN the pig is held by its own box along the world, a corner out to 113', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md § A pig's box is not turned, 0x4065FA; box and box,
  // 0x402610.
  for (const at of [EDGE + PIG_SIDE - 0.5, EDGE + PIG_SIDE]) expect(holds(DECK, at, at), `corner over corner, ${at}`).toBe(true)
  expect(holds(DECK, EDGE + PIG_SIDE + 0.5, 0), 'past a side').toBe(false)
  const turned = new ObstacleField([object({ yaw: unturnedYaw('BRIDGE_C') + Math.PI / 4 })])
  // Off the middle of a side, which now looks along the diagonal, the pig's corner is
  // the last of it over the deck: 80·√2 out.
  const out = (past: number): number => (EDGE + past) * Math.SQRT1_2
  expect(holds(turned, out(112), out(112)), 'its corner over the side').toBe(true)
  expect(holds(turned, out(114), out(114)), 'and past it').toBe(false)
  // Off the deck's own corner, along x, the pig's side is.
  const corner = EDGE * Math.SQRT2
  expect(holds(turned, corner + 79, 0), "its side over the deck's corner").toBe(true)
  expect(holds(turned, corner + 81, 0), 'and past it').toBe(false)
})

test('R1 WHEN the object is a vehicle THEN its hull holds the pig the same way', { tag: '@nodata' }, () => {
  // exe: objects/vehicle-collision.md — a hull is a box of the same class, a TANK's 704
  // by 384.
  const tank = new ObstacleField([object({ name: 'TANK', shape: 0, box: { x: 640, y: 384, z: 384 } })])
  const [{ halfX, halfZ, turn }] = tank.obstacles
  const square = Math.abs(Math.sin(turn)) < 0.5
  const [alongX, alongZ] = square ? [halfX, halfZ] : [halfZ, halfX]
  expect(holds(tank, alongX + 79, 0)).toBe(true)
  expect(holds(tank, alongX + 81, 0)).toBe(false)
  expect(holds(tank, 0, alongZ + 79)).toBe(true)
  expect(holds(tank, 0, alongZ + 81)).toBe(false)
})

test('R2 WHEN a pig comes down with its box over the edge THEN it stands there, and short of it it falls past', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x402610 — the landing's sweep is the same box.
  const landed = (past: number): number => {
    const state = standing(DECK, 0, EDGE + past, 0)
    state.y = -TOP - 100
    state.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
    for (let i = 0; i < 400 && state.airborne !== null; i++) {
      updateLocomotion(state, FLAT, { walk: 0, turn: 0, jump: false }, STEP_SECONDS, DECK)
    }
    expect(state.airborne, `${past}: down`).toBeNull()
    return -state.y
  }
  expect(landed(79), 'its box over the deck').toBeCloseTo(TOP, 6)
  expect(landed(81), 'its box short of it').toBeCloseTo(0, 6)
})

test('R3 WHEN a pig runs and jumps at a gap of 512 THEN it gets across, and walking it falls in', { tag: '@nodata' }, () => {
  // exe: movement/jump.md § What the player sees — a running jump of 52 comes down 493
  // on; 80 at each side leave 352 of the 512.
  const decks = new ObstacleField([object({}), object({ id: 2, z: 2 * EDGE + 512 })])
  const cross = (jumps: boolean): LocomotionState => {
    const state = standing(decks, 0, 0, 0)
    let asked = false
    let flew = false
    for (let i = 0; i < 400 && !(flew && state.airborne === null); i++) {
      const jump: boolean = jumps && !asked && state.z > EDGE
      asked ||= jump
      walk(state, decks, jump)
      flew ||= state.airborne !== null
    }
    expect(flew, 'it left the deck').toBe(true)
    return state
  }
  const over = cross(true)
  expect(-over.y, `came down at ${over.z}`).toBeCloseTo(TOP, 6)
  expect(over.z).toBeGreaterThan(EDGE + 512 - PIG_SIDE)
  expect(-cross(false).y, 'with no jump').toBeCloseTo(0, 6)
})
