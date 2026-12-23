// PHASE 002 (domain) - A PIG'S BOX, and everything that meets it (#575).
//
// Read (exe: movement/collision-box.md, A pig's box; Where the box stands; A
// pig's box is not turned): `Pig::Pig` resizes the born cube at once to
// MakeCollider(0, 160, 320, 160) (0x466F19), so its half-extents are 80, 160,
// 80 (0x40568F, 0x40568C, 0x4056A9) and its corner radius 195.96 (0x4056E2);
// `GetGroundY` puts the centre 160 over the ground (0x479860), so the box
// stands from the feet to 320 over them; and its 3x3 stays the identity
// (0x4065FA). The heights are the PMG's own units, the ground's
// (terrain/height.md, In the remake).

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { createBullets } from '../src/lib/game/bullets'
import { pigTouching } from '../src/lib/game/bodyTouch'
import { batReaches } from '../src/lib/game/gunSweep'
import { hullOthers } from '../src/lib/game/battle/bodies'
import type { BattleCore } from '../src/lib/game/battle/core'
import { ObstacleField, bodiesOverlap, withPigs } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { reached } from '../src/lib/game/pickups'
import type { Pickup } from '../src/lib/game/pickups'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import { searchRings } from '../src/lib/game/searchMarks'
import type { MapObject } from '../src/lib/formats/pog'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { terrain } from './fixture'

const PISTOL = 6
/** The pistol's round, the null point (exe: 0x432243). */
const PISTOL_KIND = 12
/** The model's hip over its soles, what `originY` takes off: a drawn pig's. */
const BODY = { footOffset: 100 }

const pigAt = (x: number, z: number, y = 0, id = 1): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y, z },
    body: BODY,
    heading: 0.7,
    pigClass: 0,
    record: 0,
    gone: false,
    hidden: false,
    drop: null
  }) as unknown as Pig

/** Whether a round whose body is a point touches a pig standing at the origin
 * on ground at `feet`: `up` over its feet, `x` and `z` off its centre. */
const touches = (x: number, up: number, z: number, feet = -40): boolean =>
  pigTouching(bodyOf(PISTOL_KIND, { x, y: feet - up, z }, UNTURNED), [pigAt(0, 0, feet)]) !== null

test('R1 a round 250 over a pig\'s feet touches it, up to 320, and not over', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x466F19, 0x479860: the centre 160 over the
  // ground, 160 of it above and below.
  expect(touches(0, 250, 0)).toBe(true)
  expect(touches(79, 250, 79)).toBe(true)
  expect(touches(0, 319, 0)).toBe(true)
  expect(touches(0, 321, 0)).toBe(false)
  expect(touches(0, 1, 0)).toBe(true)
  expect(touches(0, -1, 0)).toBe(false)
})

test('R2 a round 82 out along x or z misses; 79 out touches, whichever way the pig looks', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x40568F, 0x4056A9: 80 either side along
  // the world's x and z, the pig's heading of 0.7 not in it (0x4065FA).
  for (const [x, z, met] of [
    [79, 0, true],
    [82, 0, false],
    [-79, 0, true],
    [-82, 0, false],
    [0, 79, true],
    [0, 82, false],
    [79, 79, true]
  ] as const) {
    expect(touches(x, 160, z), `${x}, ${z}`).toBe(met)
  }
})

/** One pistol round fired level along z from 400 short of the pig, `x` to its
 * side and `up` over its feet: whether it hits the pig. */
function shotHits(x: number, up: number): boolean {
  const events: BattleEvent[] = []
  const victim = pigAt(0, 400)
  const shooter = pigAt(0, -2000, 0, 99)
  shooter.heading = 0
  shooter.holding = PISTOL
  const bullets = createBullets(
    {
      pigs: () => [victim],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x, y: -up, z: 0 }) },
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, 0)).toBe(true)
  for (let step = 0; step < 240 && bullets.busy(); step++) bullets.update(1 / 60)
  return events.some((one) => one.kind === 'damaged' && one.pig === victim.id)
}

test('R1, R2 a gun\'s round meets the same box', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x466F19, 0x479860; a point inside the box
  // or on a face is a hit (0x4063A2..0x40640C).
  expect(shotHits(0, 250)).toBe(true)
  expect(shotHits(79, 250)).toBe(true)
  expect(shotHits(82, 160)).toBe(false)
  expect(shotHits(0, 319)).toBe(true)
  expect(shotHits(0, 322)).toBe(false)
})

test('R3 the computer\'s path search rings another pig by 195', { tag: '@nodata' }, () => {
  // exe: 0x4056E2, sqrt(80^2 + 160^2 + 80^2) = 195.96, made whole; the ring is
  // that plus 0x80, 323 (ai/path-search.md, The other pigs).
  expect(searchRings([], [{ x: 0, z: 0 }], null).map((ring) => ring.radius)).toEqual([195])
})

/** A square post 100 across standing on the ground at the origin, unturned. */
const POST: Obstacle = { id: 5, x: 0, z: 0, top: -600, bottom: 0, halfX: 50, halfZ: 50, turn: 0, sloped: false }

const postRecord = {
  name: 'LAMP',
  id: 5,
  type: 0,
  x: 0,
  y: 300,
  z: 0,
  yaw: -Math.PI / 2,
  shape: 0,
  box: { x: 100, y: 600, z: 100 },
  contents: null
} as unknown as MapObject

test('R4 a wall stops a walking pig 80 from its face, and its corner by the pig\'s corner', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x466F19 - 80 out along x and z, 113 along a
  // diagonal; box against box, 0x402610.
  const field = new ObstacleField([postRecord])
  const blocked = (x: number, z: number): boolean => field.blocks(x, z, 0, 64)
  expect(blocked(50 + 79, 0)).toBe(true)
  expect(blocked(50 + 81, 0)).toBe(false)
  // 79 past the post's corner on both axes is 112 from it: the corners overlap.
  expect(blocked(50 + 79, 50 + 79)).toBe(true)
  expect(blocked(50 + 81, 50 + 79)).toBe(false)
})

test('R4 two pigs are in each other\'s way as two boxes 160 across', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x466F19: 80 and 80.
  const field = withPigs(new ObstacleField([]), [{ x: 0, y: 0, z: 0 }])
  const apart = (x: number, z: number): [boolean, boolean] => [
    field.blocks(x, z, 0, 64),
    bodiesOverlap({ x, y: 0, z }, { x: 0, y: 0, z: 0 })
  ]
  expect(apart(159, 0)).toEqual([true, true])
  expect(apart(161, 0)).toEqual([false, false])
  expect(apart(159, 159)).toEqual([true, true])
  expect(apart(161, 159)).toEqual([false, false])
})

test('R4 a crate is taken, and a turning gun bats, by the pig\'s box', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md, 0x466F19, box against box 0x402610.
  const crate = { body: POST } as unknown as Pickup
  const { bottom, top } = POST
  expect(reached(crate, { x: 50 + 79, y: bottom, z: 0 })).toBe(true)
  expect(reached(crate, { x: 50 + 81, y: bottom, z: 0 })).toBe(false)
  expect(reached(crate, { x: 50 + 79, y: bottom, z: 50 + 79 })).toBe(true)
  // …up and down as well: its head, 320 over its feet, under the crate, and its feet
  // on top of it.
  expect(reached(crate, { x: 0, y: bottom + 319, z: 0 })).toBe(true)
  expect(reached(crate, { x: 0, y: bottom + 321, z: 0 })).toBe(false)
  expect(reached(crate, { x: 0, y: top + 1, z: 0 })).toBe(true)
  expect(reached(crate, { x: 0, y: top - 1, z: 0 })).toBe(false)
  expect(batReaches(POST, pigAt(50 + 79, 0))).toBe(true)
  expect(batReaches(POST, pigAt(50 + 81, 0))).toBe(false)
  expect(batReaches(POST, pigAt(50 + 79, 50 + 79))).toBe(true)
})

test('R4 a hull meets the pig\'s box about the point 160 over its feet', { tag: '@nodata' }, () => {
  // exe: 0x479860 - the body's centre is 160 over the ground under it.
  const core = {
    indoors: { all: () => [], inside: () => null, holdsBody: () => false },
    corpses: { playingOut: () => false },
    holds: createLaunchHolds(),
    ejects: { climbingIn: (): boolean => false },
    state: { climbing: null, climbThrown: false },
    scenery: { remaining: () => [] },
    targets: [],
    airDrops: { live: () => [] },
    everyone: () => [pigAt(10, 30, -40)]
  } as unknown as BattleCore
  expect(hullOthers(core).pigs).toEqual([{ id: 1, x: 10, y: -200, z: 30 }])
})
