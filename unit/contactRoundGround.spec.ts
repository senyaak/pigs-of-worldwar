// PHASE 002 (domain) — a CONTACT round meets the ground as its box: a corner
// at or under it is a contact, not only the centre, and a skim's lever runs to
// the corners. Pure. #570.
//
// The sources are the disasm notes of the heightfield's box test 0x40E6D0
// (`movement/pig-ground-step.md`, read whole, and `movement/collision-box.md`
// § Heightfield and box), what it does to a box-shaped projectile
// (`weapons/fire/box-burst-height.md`, its script running the exe's own
// 0x40E6D0) and to the bazooka on water (`weapons/fire/bazooka-after-skim.md`,
// its script part 3 running 0x40E6D0 and 0x414010).

import { test, expect } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { groundBox } from '../src/lib/game/boxGround'
import type { BattleEvent } from '../src/lib/game/events'
import { bounceLob, lobBounce, lobOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { endLobFrame } from '../src/lib/game/lobFlight'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Oriented } from '../src/lib/game/orientedBox'
import { flightAxes } from '../src/lib/game/projectileBody'
import { lobBody } from '../src/lib/game/bodyTouch'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** 29 BAZOOKA: kind 10, a contact round whose collider is a box 64 × 128 × 64
 * (0x4322A2; `weapons/fire/collider-by-kind.md`). */
const BAZOOKA = 29
const ROW = lobOf(BAZOOKA)!
const HALF: [number, number, number] = [32, 64, 32]

/** A movement of `perFrame` along +x at `degrees` below level, in the exe's
 * whole units as the update poses it — each script makes its fall whole its
 * own way. */
const movement = (
  perFrame: number,
  degrees: number,
  fall: (units: number) => number = Math.trunc
): { x: number; y: number; z: number } => {
  const a = (degrees * Math.PI) / 180
  return { x: Math.trunc(perFrame * Math.cos(a)), y: fall(perFrame * Math.sin(a)), z: 0 }
}

/** The box turned to a movement of 300 a frame at `degrees`, the fall
 * rounded (`box-burst-height.py` § 2), its centre `height` over flat ground
 * at 0 (Y-down). */
const posed = (degrees: number, height: number): Oriented => {
  const axes = flightAxes(movement(300, degrees, Math.round))
  if (axes === null) throw new Error('no movement')
  return { centre: { x: 0, y: -height, z: 0 }, axes, half: HALF }
}

/** How far the lowest corner of `box` reaches under its centre. */
const reach = (box: Oriented): number => [0, 1, 2].reduce((sum, i) => sum + box.half[i] * Math.abs(box.axes[i].y), 0)

const FLAT = (): number => 0

test('R1: a box with a corner at or under the ground meets it, and one clear of it does not', { tag: '@nodata' }, () => {
  // exe: movement/pig-ground-step.md § 0x40E6D0, whole — a corner is COUNTED
  // when the ground under it is at or above its whole height (0x40E80C), and
  // none counted is no contact (0x40E86C). Level, the bazooka's box reaches 32
  // under its centre: its centre 20 over the ground leaves four corners 12
  // under, a contact; 32.5 over leaves them half a unit over, whole 0, still
  // counted; 34 over leaves them 2 clear, none.
  const level = (height: number): Oriented => posed(0, height)
  expect(groundBox(level(20), FLAT, true)).not.toBeNull()
  expect(groundBox(level(32.5), FLAT, true)).not.toBeNull()
  expect(groundBox(level(34), FLAT, true)).toBeNull()
})

test('R1: inside the step a box is lifted until its deepest corner is 1 to 2 under, wherever it went in', { tag: '@nodata' }, () => {
  // exe: weapons/fire/box-burst-height.md § The lift — the exe's own 0x40E6D0
  // on the box posed from a movement of 300 a frame, its deepest corner put
  // 30.5 under: the centre it leaves over flat ground, for 64 × 128 × 64.
  const table: [number, number][] = [
    [10, 41.1],
    [20, 50.6],
    [30, 58.3],
    [45, 66.4],
    [60, 69.9],
    [80, 67.1]
  ]
  for (const [degrees, centre] of table) {
    const start = posed(degrees, 0)
    const box = { ...start, centre: { x: 0, y: -(reach(start) - 30.5), z: 0 } }
    const met = groundBox(box, FLAT, true)
    if (met === null) throw new Error(`no contact at ${degrees}°`)
    // exe: 0x40E875..0x40E8C2 — raised by depth − 1, the depth made whole: 29.
    expect(met.lift).toBe(29)
    expect(Math.abs(-box.centre.y + met.lift - centre)).toBeLessThan(0.15)
  }
  // …and outside the step it is left where it is (`[0x4DE9D8]` down, 0x40E875).
  const sunk = { ...posed(45, 0), centre: { x: 0, y: 0, z: 0 } }
  expect(groundBox(sunk, FLAT, false)?.lift).toBe(0)
})

/** The script's contact point `r` from the lifted centre, Y-up
 * (`weapons/fire/bazooka-after-skim.py` part 3: 499 a frame, the box along
 * the movement, its deepest corner 30 under; the note's § The box is lifted
 * onto the surface: "under the nose, 24 to 63 ahead of the centre"). */
const SKIM_LEVERS: [number, number, number][] = [
  [2, 62.9, -34.1],
  [10, 57.5, -42.6],
  [20, 49.2, -51.9],
  [30, 39.5, -59.6],
  [40, 28.6, -65.6]
]

test('R2: a box\'s contact is the mean of its corners under, so its lever reaches under the nose', { tag: '@nodata' }, () => {
  for (const [degrees, ahead, up] of SKIM_LEVERS) {
    const axes = flightAxes(movement(499, degrees))
    if (axes === null) throw new Error('no movement')
    const start: Oriented = { centre: { x: 0, y: 0, z: 0 }, axes, half: HALF }
    const box = { ...start, centre: { x: 0, y: -(reach(start) - 30), z: 0 } }
    const met = groundBox(box, FLAT, true)
    if (met === null) throw new Error(`no contact at ${degrees}°`)
    // exe: 0x40E8C7..0x40E91E, the mean of the corners counted after the lift;
    // 0x414010..0x41407F takes `p − x` from the lifted centre. Y-down here.
    expect(Math.abs(met.lever.x - ahead)).toBeLessThan(0.15)
    expect(Math.abs(-met.lever.y - up)).toBeLessThan(0.15)
    expect(met.lever.z).toBeCloseTo(0, 6)
  }
})

/** Real lobs on ground `query`, nothing else in the world. */
function battle(query: TerrainQuery): { lobs: Lobs; heard: BattleEvent[] } {
  const heard: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: 0, z: 0 }) },
      random: () => 0
    },
    (event) => void heard.push(event)
  )
  return { lobs, heard }
}

/** A bazooka round let go at `at` (game space) with `velocity` (a second). */
const fired = (lobs: Lobs, at: { x: number; y: number; z: number }, velocity: { x: number; y: number; z: number }): Lobbed => {
  const shot = lobs.drop(BAZOOKA, at, 0, 0, 0)
  if (shot === null) throw new Error('the bazooka has no row')
  shot.vx = velocity.x
  shot.vy = velocity.y
  shot.vz = velocity.z
  return shot
}

const blasts = (heard: BattleEvent[]): { x: number; y: number; z: number }[] =>
  heard.flatMap((event) => (event.kind === 'blasted' ? [event.at] : []))

/** How deep the deepest corner of `shot`'s box is under `elevation`
 * (up-positive): its body as the round touches things (lib/game/bodyTouch.ts, `lobBody`), turned along `moved`, the
 * velocity of the frame's move that brought it there — the frame's gravity
 * has gone into its own velocity since. */
const deepest = (
  shot: Lobbed,
  moved: { x: number; y: number; z: number },
  elevation: (x: number, z: number) => number
): number => {
  const body = lobBody({ ...shot, vx: moved.x, vy: moved.y, vz: moved.z }, ROW)
  if (!('box' in body)) throw new Error('the bazooka has no box')
  const { centre, axes, half } = body.box
  let depth = -Infinity
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const signs = [sx, sy, sz]
        const at = { x: centre.x, y: centre.y, z: centre.z }
        for (const i of [0, 1, 2]) {
          at.x += signs[i] * half[i] * axes[i].x
          at.y += signs[i] * half[i] * axes[i].y
          at.z += signs[i] * half[i] * axes[i].z
        }
        depth = Math.max(depth, elevation(Math.trunc(at.x), Math.trunc(at.z)) + at.y)
      }
    }
  }
  return depth
}

test('R1: fired flat with its centre clear of the ground and its box not, it goes off at its first frame\'s end', { tag: '@nodata' }, () => {
  const { lobs, heard } = battle(terrain(() => 0))
  // Its centre 10 over flat ground, so the bottom of its level box, 32 under
  // its centre, is 22 in the ground: a contact
  // (exe: movement/pig-ground-step.md, 0x40E80C). The centre alone is 10 over
  // it, and would fly on.
  const velocity = { x: fromExeSpeed(250), y: 0, z: 0 }
  const shot = fired(lobs, { x: 0, y: -10, z: 0 }, velocity)
  // exe: weapons/fire/static-contact-response.md § Where it runs, 0x4166A0 —
  // every body is moved and then swept, once a frame: nothing before the
  // frame's end, and then where its whole move, 250, left it.
  lobs.update(FRAME_SECONDS / 2)
  expect(blasts(heard)).toHaveLength(0)
  lobs.update(FRAME_SECONDS / 2)
  const [blast] = blasts(heard)
  expect(blast).toBeDefined()
  expect(blast.x).toBeCloseTo(250, 6)
  // exe: weapons/fire/box-burst-height.md § The lift — it goes off where the
  // step's lift left it (0x40E875..0x40E8C2): its deepest corner 1 to 2 under.
  expect(blast.y).toBe(shot.y)
  const under = deepest(shot, velocity, () => 0)
  expect(under).toBeGreaterThanOrEqual(1)
  expect(under).toBeLessThan(2)
})

test('R1: flown flat at rising ground, it meets the ground when its nose does, not its centre', { tag: '@nodata' }, () => {
  // Level ground at 0 to x 1000, then rising half a unit a unit along x.
  const rise = (x: number): number => Math.max(0, (x - 1000) / 2)
  const { lobs, heard } = battle(terrain(rise))
  // Level at 40 over the flat, along +x, 250 a frame: its centre would reach
  // the slope's ground at x 1080, two frames on at 1300. Its box's
  // nose-bottom edge — 64 ahead of its centre and 32 under it — is in it from
  // x 952, so at the first frame's end, 1050.
  const velocity = { x: fromExeSpeed(250), y: 0, z: 0 }
  const shot = fired(lobs, { x: 800, y: -40, z: 0 }, velocity)
  lobs.update(FRAME_SECONDS)
  const [blast] = blasts(heard)
  // exe: movement/pig-ground-step.md, 0x40E80C — a corner at or under the
  // ground is the contact, swept once a frame after the move (0x4166A0): the
  // first frame's end, where its nose is in the slope and its centre is
  // still 15 over it.
  expect(blast).toBeDefined()
  expect(blast.x).toBeCloseTo(1050, 6)
  expect(rise(blast.x)).toBeLessThan(40)
  // …and lifted until that corner is 1 to 2 under (0x40E875..0x40E8C2).
  const under = deepest(shot, velocity, rise)
  expect(under).toBeGreaterThanOrEqual(1)
  expect(under).toBeLessThan(2)
})

test('a round past the map\'s edge is over in the air, where the frame before left it', { tag: '@nodata' }, () => {
  // exe: weapons/fire/bazooka-after-skim.md § What ends it, 0x436044..0x43614C — x or z past
  // 15871: put back on the whole units of the end of the frame before, and finished, so
  // its blast goes off there.
  const { lobs, heard } = battle(terrain(() => 0))
  fired(lobs, { x: 15600.75, y: -3000, z: 40.5 }, { x: fromExeSpeed(250), y: 0, z: 0 })
  lobs.update(FRAME_SECONDS)
  expect(blasts(heard), '15850.75 is inside').toHaveLength(0)
  lobs.update(FRAME_SECONDS)
  const [blast] = blasts(heard)
  expect(blast).toBeDefined()
  expect(blast.x).toBe(15850)
  expect(blast.z).toBe(40)
  expect(blast.y).toBeLessThan(-2900)
})

test('R2: skimming water, the response takes its lever from the box\'s corners', { tag: '@nodata' }, () => {
  // Flat water at 0 everywhere.
  const query = terrain(
    () => 0,
    () => ({ type: TILE_WATER | 4 })
  )
  const { lobs, heard } = battle(query)
  // 499 a frame, 10° down (the box posed by its movement,
  // `flightAxes`), its deepest corner 30 under the surface — the script's
  // row. Its first step takes it deeper; the lift leaves the same two
  // corners under, wherever it went in.
  const [, ahead, up] = SKIM_LEVERS[1]
  const move = movement(499, 10)
  const velocity = { x: fromExeSpeed(move.x), y: fromExeSpeed(move.y), z: 0 }
  const axes = flightAxes(velocity)
  if (axes === null) throw new Error('no movement')
  const deep = reach({ centre: { x: 0, y: 0, z: 0 }, axes, half: HALF })
  const shot = fired(lobs, { x: 0, y: -(deep - 30), z: 0 }, velocity)
  const before = { ...shot, spin: { ...shot.spin } }
  // …and the physics sweeps it once a frame, after the frame's whole move
  // (0x4166A0): no skim before the frame's end, and then one, not one every
  // step it still touches.
  const skims = (): number => heard.filter((event) => event.kind === 'skimmed').length
  lobs.update(FRAME_SECONDS / 2)
  expect(skims()).toBe(0)
  lobs.update(FRAME_SECONDS / 2)
  expect(skims()).toBe(1)
  // exe: weapons/fire/static-contact-response.md § The response — 0x414010 on
  // the record 0x40E6D0 wrote, `r = p − x` the corners' mean from the lifted
  // centre: the skim's spin is the response's with the script's lever
  // (bazooka-after-skim.py part 3), not with a lever of nothing, which spins
  // nothing. The response runs after the frame's gravity
  // (`weapons/fire/static-contact-response.md` § Where it runs).
  endLobFrame(before)
  bounceLob(before, { normal: { x: 0, y: -1, z: 0 }, lever: { x: ahead, y: -up, z: 0 } }, 4, lobBounce(ROW))
  expect(Math.abs(before.spin.z)).toBeGreaterThan(0)
  expect(Math.abs(shot.spin.z - before.spin.z)).toBeLessThan(Math.abs(before.spin.z) * 0.01)
  expect(shot.spin.x).toBeCloseTo(before.spin.x, 9)
  expect(shot.spin.y).toBeCloseTo(before.spin.y, 9)
})
