// PHASE 002 (domain) — a CONTACT round goes off on a pig it touches. Pure.
//
// Read out of the exe (weapons/cluster.md, weapons/jetpack.md § The pack's side):
// a projectile in state 2, the contact class, turns to state 6 and bursts on
// touching any body that is not a projectile or an effect (0x438462); a pig is
// type 0x1357 and goes straight there (0x4382D6). The touch is the round's own
// collider against the pig's box: every kind loses its birth box of 35 to its
// kind's collider in the constructor (weapons/fire/collider-by-kind.md, the
// switch at 0x432211) — the bazooka's and the mortar's a box of 64 × 128 × 64
// (0x4322A2), its long side along the flight (row +0x26 = 1,
// weapons/fire/projectile-pose.md) — and the two boxes meet when they overlap
// (movement/box-box.md, 0x402610). The pig's box is 160 × 320 × 160 from its
// feet up (movement/collision-box.md, 0x466F19, 0x479860; lib/game/bodyTouch.ts
// `pigBox`). The thrower's own body is out of the world for
// the ten frames of its launch hold (weapons/missiles.md, 0x47AFED; weapons/fire/
// blast-third-pass-phantom-sphere.md: every fire arm writes 0x0A, Update drains
// it at 0x46D18F), and a round still ARMING is in state 0, which 0x438462 does
// not take.
//
// `lib/game/lobs.ts` is what is on trial; `lib/game/bodyTouch.ts` is the test.

import { test, expect } from '@playwright/test'

import { createLobs } from '../src/lib/game/lobs'
import { SUB_SHELL } from '../src/lib/game/grenade'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { ObstacleField } from '../src/lib/game/obstacles'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Point } from '../src/lib/game/pose'
import type { BattleEvent } from '../src/lib/game/events'
import { cornerRadius } from '../src/lib/game/projectileCollider'
import { toExeY } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** Half a pig's box along x and z: 160 halved (exe: movement/collision-box.md,
 * 0x466F19, 0x40568F). */
const PIG_SIDE = 80

const GRENADE = 19
const MORTAR = 28
const BAZOOKA = 29
const FULL = 0xfff
/** Flat, along the heading: the bazooka's aim at its lowest. */
const FLAT = 0
/** Straight up, 4096 to a turn (weapons/cluster.md, 0x433A48). */
const UP = 0x400

/** A pig's feet are on the ground at 0 and its model's hip is this far over
 * them, where these rounds leave from. */
const BODY = { footOffset: 100, crownRise: 80 }

/** The round's box, 64 × 128 × 64 (exe: 0x4322A2, halved by 0x405650): half
 * its length along its flight, and its corner radius, the farthest it reaches
 * any way (0x4056E2). */
const ROUND_HALF_LENGTH = 64
const ROUND_CORNER = cornerRadius(0x40, 0x80, 0x40)
/** The remake moves a round at most its own 35 between two tests (`LOB_STEP`,
 * lib/game/lobs.ts), so the first test that finds it touching is no further in
 * than that. The remake's, not the exe's: it is how finely this is sampled. */
const STEP = 35

function squad(count: number): Pig[] {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: Array.from({ length: count }, (_, i) => `Pig${i}`) }],
    spawns: Array.from({ length: count }, () => ({ x: 0, z: 0, y: 0, body: BODY }))
  })
  return game.players[0].pigs
}

/** The middle of the pig's box, 160 over its feet (exe: movement/collision-box.md
 * § Where the box stands, 0x479860). */
const centreOf = (pig: Pig): Point => ({ x: pig.position.x, y: pig.position.y - 160, z: pig.position.z })

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Whether the round's centre at `burst` is no farther from the pig's box
 * about `centre` than the round's corner radius on any axis — in the exe's
 * space, where heights are doubled (`toExeY`): as far as the round's box can
 * reach the pig's. */
const withinReach = (burst: Point, centre: Point): boolean =>
  Math.abs(burst.x - centre.x) <= PIG_SIDE + ROUND_CORNER &&
  Math.abs(toExeY(burst.y - centre.y)) <= toExeY(160) + ROUND_CORNER &&
  Math.abs(burst.z - centre.z) <= PIG_SIDE + ROUND_CORNER

interface Flight {
  /** Where the round was after each step, until it went off. */
  path: Point[]
  /** Every burst, in order. */
  bursts: Point[]
  lobs: ReturnType<typeof createLobs>
}

/**
 * A range of flat ground with these pigs on it; the first is the thrower, and
 * whatever it throws leaves from `from`. Stepped at the engine's own frame until
 * something bursts.
 */
function range(pigs: Pig[], from: Point): {
  lobs: ReturnType<typeof createLobs>
  fire: (skill: number, aim: number, charge: number) => Flight
} {
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ ...from }) },
      random: () => 0
    },
    (event) => events.push(event)
  )
  const bursts = (): Point[] =>
    events.flatMap((one) => (one.kind === 'blasted' ? [one.at] : []))
  return {
    lobs,
    fire(skill, aim, charge) {
      const [thrower] = pigs
      thrower.holding = skill
      expect(lobs.throwOne(thrower, aim, charge)).toBe(true)
      const shot = lobs.all()[lobs.all().length - 1]
      const path: Point[] = []
      for (let i = 0; i < 1200 && bursts().length === 0; i++) {
        lobs.update(FRAME_SECONDS)
        path.push({ x: shot.x, y: shot.y, z: shot.z })
      }
      return { path, bursts: bursts(), lobs }
    }
  }
}

/** The thrower at the origin, nobody else near: where the round lands. */
function freeFlight(skill: number, aim: number, from: Point): Flight {
  const [thrower] = squad(1)
  return range([thrower], from).fire(skill, aim, FULL)
}

/** The first point of a free flight that is coming DOWN past this height over the
 * ground. */
function comingDown(flight: Flight, height: number): Point {
  const at = flight.path.find((point, i) => i > 0 && point.y > flight.path[i - 1].y && point.y >= -height)
  if (!at) throw new Error('the round never came down past a pig')
  return at
}

const FROM: Point = { x: 0, y: -BODY.footOffset, z: 0 }

for (const [name, skill, aim] of [
  ['29 BAZOOKA', BAZOOKA, FLAT],
  ['28 MORTAR', MORTAR, 0x3c0]
] as const) {
  test(`${name} goes off where it touches a pig in its path, short of where it lands`, { tag: '@nodata' }, () => {
    const free = freeFlight(skill, aim, FROM)
    expect(free.bursts.length).toBeGreaterThan(0)
    const landed = free.bursts[0]
    // A flat rocket is at the centre's height from the start: a point well out. The
    // shell comes down steep, so the pig stands under it a pig's height up, where
    // it meets the crown well before the ground.
    const spot = skill === BAZOOKA ? free.path[Math.floor(free.path.length / 2)] : comingDown(free, 250)

    const [thrower, target] = squad(2)
    target.position = { x: spot.x, y: 0, z: spot.z }
    const flight = range([thrower, target], FROM).fire(skill, aim, FULL)
    const [burst] = flight.bursts
    // exe: weapons/cluster.md, 0x438462: state 2 goes to 6 on touching a body.
    // The touch is the round's box on the pig's (0x4322A2, 0x402610), found
    // no further in than one step: the flat rocket's nose, half its length
    // ahead, on the pig's near face.
    expect(withinReach(burst, centreOf(target))).toBe(true)
    if (skill === BAZOOKA) {
      expect(centreOf(target).z - burst.z).toBeGreaterThan(PIG_SIDE + ROUND_HALF_LENGTH - STEP)
    }
    // …and short of where it lands with nobody there.
    expect(apart(burst, FROM)).toBeLessThan(apart(landed, FROM))
  })
}

test('#483 R1 29 BAZOOKA touches a pig by its own box: 32 either side of its path', { tag: '@nodata' }, () => {
  // exe: weapons/fire/collider-by-kind.md — the bazooka's rocket, kind 10, is
  // given MakeCollider(0, 0x40, 0x80, 0x40) by the arm 0x4322A2 (0x432211),
  // halved by 0x405650: half-extents 32, 64, 32, its long side along its
  // flight (row 10 +0x26 = 1, 0x4C21E6; weapons/fire/projectile-pose.md). Fired
  // flat along z, it reaches 32 out of its path across x, and the pig's box 80
  // towards it (movement/collision-box.md, 0x466F19): a pig 110 to the side —
  // past the birth box's 80 + 17.5 — is touched, one 115 out is not.
  const free = freeFlight(BAZOOKA, FLAT, FROM)
  const landed = free.bursts[0]
  const spot = free.path[Math.floor(free.path.length / 2)]
  for (const [side, touched] of [
    [110, true],
    [115, false]
  ] as const) {
    const [thrower, target] = squad(2)
    target.position = { x: spot.x + side, y: 0, z: spot.z }
    const flight = range([thrower, target], FROM).fire(BAZOOKA, FLAT, FULL)
    // exe: weapons/cluster.md, 0x438462 — state 2 goes to 6 on the touch,
    // short of where it lands; with no touch it lands where it would.
    const [burst] = flight.bursts
    if (touched) expect(apart(burst, FROM), `a pig ${side} beside the path`).toBeLessThan(apart(landed, FROM))
    else expect(burst.z, `a pig ${side} beside the path`).toBeCloseTo(landed.z, 6)
  }
})

test('a contact round goes ON past another projectile', { tag: '@nodata' }, () => {
  const free = freeFlight(BAZOOKA, FLAT, FROM)
  const landed = free.bursts[0]
  const spot = free.path[Math.floor(free.path.length / 2)]

  const [thrower] = squad(1)
  const { lobs, fire } = range([thrower], FROM)
  // A grenade lying still right in the rocket's path, its fuse far from out.
  thrower.holding = GRENADE
  expect(lobs.throwOne(thrower, FLAT, 0)).toBe(true)
  const [grenade] = lobs.all()
  Object.assign(grenade, { ...spot, vx: 0, vy: 0, vz: 0, resting: true })

  const flight = fire(BAZOOKA, FLAT, FULL)
  // exe: weapons/cluster.md, 0x438462: a body of type 0x135D, a projectile, is
  // not one the contact round goes off on (weapons/jetpack.md § The pack's side,
  // 0x4382DE).
  expect(flight.bursts).toHaveLength(1)
  expect(flight.bursts[0].x).toBeCloseTo(landed.x, 6)
  expect(flight.bursts[0].y).toBeCloseTo(landed.y, 6)
  expect(flight.bursts[0].z).toBeCloseTo(landed.z, 6)
  expect(lobs.all()).toContain(grenade)
})

test('the thrower is passed over at launch, and met once its hold is out', { tag: '@nodata' }, () => {
  // Fired straight up from inside its own body: it must not go off in the tube,
  // and coming back down it meets the thrower like any other pig.
  const [thrower] = squad(1)
  const flight = range([thrower], FROM).fire(MORTAR, UP, FULL)
  // exe: weapons/missiles.md, 0x47AFED: the firer's body is out of the world for
  // its launch hold, and back after; weapons/fire/blast-third-pass-phantom-sphere.md:
  // ten frames, drained at 0x46D18F.
  expect(flight.path.length).toBeGreaterThan(10)
  const [burst] = flight.bursts
  const centre = centreOf(thrower)
  expect(withinReach(burst, centre)).toBe(true)
  // …on its crown, coming down, not at its feet (Y-down: over is smaller).
  expect(burst.y).toBeLessThan(centre.y)
})

test('a round still ARMING goes through a pig, and goes off on it once armed', { tag: '@nodata' }, () => {
  // The sub-shell is one frame in state 0 before state 2 (weapons/cluster.md,
  // 0x43200C: row +0x14 is 1). Put down inside a pig with no speed at all.
  const [thrower, target] = squad(2)
  target.position = { x: 2000, y: 0, z: 0 }
  const inside = centreOf(target)
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [thrower, target],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ ...inside }) },
      random: () => 0
    },
    (event) => events.push(event)
  )
  thrower.holding = SUB_SHELL
  expect(lobs.throwOne(thrower, FLAT, 0)).toBe(true)
  const blasts = (): number => events.filter((one) => one.kind === 'blasted').length
  // exe: weapons/cluster.md, 0x438462 asks for state 2: nothing in the arming frame.
  lobs.update(FRAME_SECONDS / 2)
  expect(blasts()).toBe(0)
  lobs.update(FRAME_SECONDS)
  expect(blasts()).toBe(1)
})

test('a pig that is GONE is nothing to touch', { tag: '@nodata' }, () => {
  const free = freeFlight(BAZOOKA, FLAT, FROM)
  const landed = free.bursts[0]
  const spot = free.path[Math.floor(free.path.length / 2)]
  const [thrower, target] = squad(2)
  target.position = { x: spot.x, y: 0, z: spot.z }
  // Only its boots are left (lib/game/game.ts, `gone`: the exe's state 8).
  target.gone = true
  const flight = range([thrower, target], FROM).fire(BAZOOKA, FLAT, FULL)
  expect(flight.bursts[0].x).toBeCloseTo(landed.x, 6)
  expect(flight.bursts[0].z).toBeCloseTo(landed.z, 6)
})
