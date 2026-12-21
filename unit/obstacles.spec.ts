// PHASE 002 (domain) — running into things: the map's objects, and the
// other pigs.
//
// The behaviour is the other half of the dispatch the wall handling already
// rests on (`TryMove` 0x478e78): hitting only the landscape is the
// successful walk, so terrain never refuses a step and an OBJECT does. An
// object therefore gets exactly the wall's envelope — a top within the
// step-up is a step ONTO, anything higher is a wall to scrape along, and a
// box over the pig's head is walked under.
//
// The objects' shapes are the .POG's own collision boxes. The pig's is not
// one of them: a pig never takes a collider from its record (0x4a61ad), and
// how near a wall it stands is its own box, 80 each side of its middle
// (movement/collision-box.md, 0x466F19; lib/game/pigBox.ts), so nothing here is a guess about its width.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import {
  SIDESTEP_SPEED,
  WALL_CLIMB,
  createLocomotion,
  updateLocomotion
} from '../src/lib/game/locomotion'
import type { Intent, LocomotionState } from '../src/lib/game/locomotion'
import {
  ObstacleField,
  PIG_HEIGHT,
  isSolid,
  withPigs
} from '../src/lib/game/obstacles'
import type { MapObject } from '../src/lib/formats/pog'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { Obstruction } from '../src/lib/game/obstacles'
import { terrain } from './fixture'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

/** The pig under test is a grunt: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)

const NORTH = 0 // heading 0 is +z; forward is (sin h, cos h)

/**
 * A stored yaw that leaves a box lying along the world's own axes — the one
 * `modelRotationY` turns to zero. Stored angles are not world angles: the
 * art and the collider are both turned by `−yaw − π/2` (lib/formats/pog.ts),
 * so a record at yaw 0 is already a quarter turn round.
 */
const UNTURNED = -Math.PI / 2
/** A quarter turn on from `UNTURNED`, as the drawn object sees it. */
const QUARTER = UNTURNED - Math.PI / 2

/** A .POG record, with only the fields collision reads spelled out. */
function record(over: Partial<MapObject>): MapObject {
  return {
    name: 'CRATE1',
    id: 1,
    type: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: UNTURNED,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 512, y: 512, z: 512 },
    flags: 0x13f,
    contents: null,
    fields: new Int16Array(31),
    ...over
  }
}

function run(
  state: LocomotionState,
  query: TerrainQuery,
  obstruction: Obstruction,
  intent: Partial<Intent>,
  seconds: number
): void {
  const frames = Math.round(seconds / FRAME_SECONDS)
  for (let i = 0; i < frames; i++) {
    updateLocomotion(
      state,
      query,
      { walk: 0, turn: 0, jump: false, ...intent },
      FRAME_SECONDS,
      obstruction
    )
  }
}

/** Flat ground at elevation zero — game space Y-down, so y = 0 is the floor. */
const flat = (): TerrainQuery => terrain(() => 0)

test('what counts as solid at all', { tag: '@nodata' }, () => {
  // A structure does.
  expect(isSolid(record({ box: { x: 384, y: 1024, z: 384 } }))).toBe(true)
  // No box is too small to be one: the sweep walks every box (exe:
  // movement/sweep.md, 0x406BB0). What has no body by its KIND, the grass, the
  // flowers and the fish, is unit/bodiless.spec.ts's.
  expect(isSolid(record({ name: 'LAMP', box: { x: 64, y: 320, z: 64 } })), 'a lamp post').toBe(true)
  // A WALL is thin (play: "дом бестелесен"): STW04PPP is 64×512×512 and
  // STW07PWW 64×512×2048, one unit through and eight or thirty-two long.
  expect(isSolid(record({ box: { x: 64, y: 512, z: 512 } })), 'a house wall').toBe(true)
  expect(isSolid(record({ box: { x: 64, y: 512, z: 2048 } })), 'a long wall').toBe(true)
  expect(isSolid(record({ box: { x: 1024, y: 64, z: 1024 } })), 'a floor').toBe(true)
  expect(isSolid(record({ box: { x: 64, y: 512, z: 256 } })), 'a sign').toBe(true)
  // A crate with something in it is collected by walking into it, so it
  // cannot be a blocker — and an EMPTY one is scenery, which is the whole
  // difference between the crates that are picked up and the ones that are
  // not. All 11 CRATE4s carry nothing.
  const crate = { type: 67, box: { x: 384, y: 384, z: 512 } }
  expect(isSolid(record({ ...crate, contents: { weapon: 51, amount: 1 } }))).toBe(false)
  expect(isSolid(record({ ...crate, contents: { weapon: null, amount: 50 } }))).toBe(false)
  expect(isSolid(record({ ...crate, contents: null }))).toBe(true)
  // A spawn marker is a pig, not scenery.
  expect(isSolid(record({ name: 'GR_ME', box: { x: 640, y: 640, z: 640 } }))).toBe(false)
  // Shape kind 1 is every bridge, ramp, step and roof piece. In the exe each is
  // a box, a turned plank for the tilted kinds (objects/ramps.md); until that
  // plank is built (#393) the remake walks the record's own box of six models
  // (lib/game/ramps.ts, `isWalkway`).
  const piece = { shape: 1, box: { x: 1024, y: 1024, z: 1024 } }
  expect(isSolid(record({ ...piece, name: 'BRIDGE_S' })), 'an abutment').toBe(true)
  expect(isSolid(record({ ...piece, name: 'BRID2_S' })), 'a ramp').toBe(true)
  // …and the three roofs are not among them yet.
  expect(isSolid(record({ ...piece, name: 'STR06PPP' })), 'a roof').toBe(false)
  // Nor is a kind-1 record of any other model.
  expect(isSolid(record({ ...piece, name: 'TREEP' })), 'not a walkway at all').toBe(false)
})

test('a tall object refuses the step, and the pig scrapes along it', { tag: '@nodata' }, () => {
  const query = flat()
  // A wall of a box across the pig's path, far taller than the envelope.
  const field = new ObstacleField([
    record({ name: 'PILLBOX', x: 0, y: 1024, z: 1024, box: { x: 4096, y: 2048, z: 512 } })
  ])
  const state = createLocomotion(query, 0, 0, NORTH)
  run(state, query, field, { walk: 1 }, 3)

  // Stopped short of the box's own face, by the pig's own radius.
  expect(state.z).toBeLessThan(1024 - 512 / 2)
  expect(state.z).toBeGreaterThan(0)
  // And it went round rather than standing still — the sidestep.
  expect(Math.abs(state.x)).toBeGreaterThan(0)
})

test('a low object is a step onto, not a wall', { tag: '@nodata' }, () => {
  const query = flat()
  // A slab starting at z 1024, its top exactly at the step-up envelope.
  // The stored y is the box's CENTRE, so half the height sits under it.
  const field = new ObstacleField([
    record({
      name: 'M1S_SU03',
      x: 0,
      y: WALL_CLIMB / 2,
      z: 2048,
      box: { x: 4096, y: WALL_CLIMB, z: 2048 }
    })
  ])
  const state = createLocomotion(query, 0, 0, NORTH)
  // Long enough to be well onto the slab, short enough to be still on it.
  run(state, query, field, { walk: 1 }, 1.5)

  // Walked on over it, and is standing on its top — game space is Y-down,
  // so the feet are at MINUS the elevation.
  expect(state.z).toBeGreaterThan(1024)
  expect(state.z).toBeLessThan(3072)
  expect(state.y).toBeCloseTo(-WALL_CLIMB, 3)
})

test('an object over the pig’s head is walked under', { tag: '@nodata' }, () => {
  const query = flat()
  // A deck whose underside clears a pig standing on the floor.
  const clearance = PIG_HEIGHT + 64
  const field = new ObstacleField([
    record({
      name: 'BRIDGE_C',
      x: 0,
      y: clearance + 64,
      z: 1024,
      box: { x: 4096, y: 128, z: 2048 }
    })
  ])
  const state = createLocomotion(query, 0, 0, NORTH)
  run(state, query, field, { walk: 1 }, 3)
  expect(state.z).toBeGreaterThan(1024)
  expect(state.y).toBeCloseTo(0, 3)
})

test('a box is oriented, so its long side stops a pig its short side lets by', { tag: '@nodata' }, () => {
  // A hedge 2048 long and 256 thick, standing 2048 up the pig's path.
  const hedge = record({ name: 'BARBWIRE', x: 0, y: 1024, z: 2048, box: { x: 2048, y: 2048, z: 256 } })
  const walk = (yaw: number, seconds: number): LocomotionState => {
    const query = flat()
    const state = createLocomotion(query, 0, 0, NORTH)
    run(state, query, new ObstacleField([{ ...hedge, yaw }]), { walk: 1 }, seconds)
    return state
  }
  // Broadside, the pig meets the near face 128 out from the centre. Turned
  // a quarter, the same box points AT the pig and it meets its END, 1024
  // out — the far side of 900 units of difference. A stop lands within one
  // walking step of the face and never past it.
  const stride = WALK_SPEED * FRAME_SECONDS
  /**
   * How long a walk of this DISTANCE takes — every drive here is sized by the
   * ground it covers, never by a wall-clock figure.
   */
  const walking = (distance: number): number => distance / WALK_SPEED
  /** The scrape it takes to round the turned box: 128 of box plus a pig. */
  const AROUND = (128 + PIG_SIDE) / SIDESTEP_SPEED
  const stopsAt = (yaw: number, face: number): void => {
    // Long enough to walk to the face and be refused, and a quarter of the
    // scrape round the end on top — nowhere near long enough to round it.
    // The walk is counted to the FACE: any slack past it would be spent
    // scraping at the sidestep's own 8 a frame, so a budget written in walking
    // time held only while the walk stood in one ratio to the scrape.
    const state = walk(yaw, walking(face) + AROUND / 4)
    // A step that hits an object is not taken: the pig scrapes 8 sideways from
    // where it stood (exe: movement/step.md, TryMove steps 3-5, 0x4790d9), so
    // it stops short of the face, never past it, and within one stride of it.
    expect(state.z).toBeLessThanOrEqual(face)
    expect(state.z).toBeGreaterThan(face - stride)
  }
  stopsAt(UNTURNED, 2048 - 128 - PIG_SIDE)
  stopsAt(QUARTER, 2048 - 1024 - PIG_SIDE)

  // And a stop is not the end of it: the sidestep scrapes along until the
  // box runs out, and the turned one is only 256 thick — so given the approach,
  // the scrape and a walk on top, the pig rounds its end and carries on north.
  expect(walk(QUARTER, walking(2048) * 2 + AROUND * 2).z).toBeGreaterThan(2048)
})

test('a pig is in the way of another pig', { tag: '@nodata' }, () => {
  const query = flat()
  const standing = [{ x: 0, z: 1024, y: 0 }]
  const field = withPigs(new ObstacleField([]), standing)
  const state = createLocomotion(query, 0, 0, NORTH)
  run(state, query, field, { walk: 1 }, 3)

  // Never nearer than the two bodies' own width.
  expect(Math.hypot(state.x - 0, state.z - 1024)).toBeGreaterThanOrEqual(PIG_SIDE * 2 - 1)
  // And with nobody there it walks straight past the same spot.
  const clear = createLocomotion(query, 0, 0, NORTH)
  run(clear, query, new ObstacleField([]), { walk: 1 }, 3)
  expect(clear.z).toBeGreaterThan(1024 + PIG_SIDE)
})

test('#671 R2: a box put in mid-battle is met, moves, and is taken out for good', { tag: '@nodata' }, () => {
  // exe: objects/airship.md § The ambient airship — the battle builds the
  // airship's body in the physics when it sends it (0x47079B, 0x499ECA), and
  // its deletion takes the body with it (objects/vehicle-wreck.md § The
  // destructor). Its box is kind 5's, 1024 each way (0x499D5B).
  const field = new ObstacleField([])
  const box = { id: -1, x: 0, z: 0, top: -6000, bottom: -3952, halfX: 1024, halfZ: 1024, turn: 0, sloped: false, tilt: { pitch: 0, roll: 0 } }
  field.add(box)
  expect(field.stopper(0, -5000, 0)).toBe(-1)
  expect(field.stopper(1000, -5000, 1000)).toBe(-1)
  expect(field.blocks(0, 0, -4000, 0)).toBe(true)
  expect(() => field.add({ ...box })).toThrow()
  // Moved, it is met where it now is and not where it was — far past the
  // cells it was filed under first.
  field.moveTo(-1, { x: 8000, z: 0, turn: 0, top: -6000, bottom: -3952, tilt: { pitch: 0, roll: 0 } })
  expect(field.stopper(0, -5000, 0)).toBeNull()
  expect(field.stopper(8000, -5000, 0)).toBe(-1)
  // No record placed it: a field built from the same records never had it.
  expect(field.changes()).toEqual({ gone: [], moved: [] })
  field.discard(-1)
  expect(field.stopper(8000, -5000, 0)).toBeNull()
  expect(field.live()).toEqual([])
})
