// PHASE 002 (domain) — a flying round meets the map's boxes and the crates with
// its own kind's collider, not at its centre alone (#880). Pure.
//
// Read in `weapons/fire/collider-by-kind.md` (the disasm repo): the constructor's
// switch at 0x432211 gives every kind its own shape — a box re-sided and halved
// by 0x405650, a sphere, or the null point — and a building, a vehicle, a prop
// and a crate, all of the box class, meet it by the pair test of the two: a box
// 0x402610 (`movement/box-box.md`), a sphere 0x404200 (`movement/box-sphere.md`),
// a point 0x4084C0. What the touch then does is the handler's, 0x4381F0
// (`weapons/projectile-contacts.md`). Each number says where it was read.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { bodyMet } from '../src/lib/game/bodyTouch'
import { DROPLET } from '../src/lib/game/grenade'
import { LOB_STEP } from '../src/lib/game/lobs'
import type { Bullets } from '../src/lib/game/bullets'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { projectileOf } from '../src/lib/game/projectile'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import { SKILL } from '../src/lib/game/skills'
import type { ProjectileKind } from '../src/lib/game/waterContact'
import { terrain } from './fixture'
import { guns, inTheAir } from './roundFlight'
import { NO_CRATES, block, cratesOf, crateIn, fieldOf } from './roundWorld'
import type { Extent } from './roundWorld'

/** How far each kind reaches from its centre, unturned: across (x) and up (y).
 * exe: weapons/fire/collider-by-kind.md § Every kind, the switch 0x432211 and
 * its byte map 0x432690; the arm of each is beside it. */
const REACHES: { what: string; kinds: ProjectileKind[]; across: number; up: number }[] = [
  // exe: 0x43228A
  { what: 'the airburst and the tank gun, a box 64 x 256 x 64', kinds: [0, 1, 48], across: 32, up: 128 },
  // exe: 0x4322A2
  { what: 'the pack, the rocket, the mortar, TNT: 64 x 128 x 64', kinds: [2, 3, 10, 42, 47, 49, 51, 53], across: 32, up: 64 },
  // exe: 0x43224A
  { what: 'the gas and artillery shells, 128 x 320 x 128', kinds: [4, 5, 6, 7, 8, 9], across: 64, up: 160 },
  // exe: 0x432281, 0x43225C
  { what: 'the bomblet, the missiles, the 15 ROCKET: 64 a side', kinds: [11, 34, 35, 46], across: 32, up: 32 },
  // exe: 0x432226
  { what: 'the mine shell and the mines, 64 a side', kinds: [38, 39], across: 32, up: 32 },
  // exe: 0x432296
  { what: 'skill 38, 64 x 192 x 64', kinds: [52], across: 32, up: 96 },
  // exe: 0x432232
  { what: 'the fire-rain droplet, a sphere of 128', kinds: [21], across: 128, up: 128 },
  // exe: 0x4322AE
  {
    what: 'the grenades, the gas, the ball, the flames: a sphere of 64',
    kinds: [23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 45],
    across: 64,
    up: 64
  },
  // exe: 0x432243
  { what: "the guns' rounds and the darts, the null point", kinds: [12, 13, 14, 15, 16, 17, 18, 19, 36, 44, 54], across: 0, up: 0 }
]

/** A big box whose near face stands on x = 0, and one whose top is at y = 0. */
const BESIDE: Extent = { x: [0, 2000], y: [-1000, 1000], z: [-1000, 1000] }
const UNDER: Extent = { x: [-1000, 1000], y: [0, 2000], z: [-1000, 1000] }

for (const { what, kinds, across, up } of REACHES) {
  test(`#880 a box and a crate are met out to the kind's own reach: ${what}`, { tag: '@nodata' }, () => {
    for (const kind of kinds) {
      for (const [face, extent, reach] of [
        ['the side', BESIDE, across],
        ['the top', UNDER, up]
      ] as const) {
        for (const [off, met] of [
          [-0.1, true],
          [0.1, false]
        ] as const) {
          const out = -(reach + off)
          const at = extent === BESIDE ? { x: out, y: 0, z: 0 } : { x: 0, y: out, z: 0 }
          const body = bodyOf(kind, at, UNTURNED)
          const word = `kind ${kind}, ${off} past ${reach} off ${face}`
          const box = { obstacles: fieldOf(block(1, extent)), crates: NO_CRATES, pigs: () => [] }
          expect(bodyMet(body, at, box), `${word} of a box`).toBe(met)
          // exe: 0x4382EB -> 0x438462 — a crate (0x135B) takes the same path.
          const { contact, told } = cratesOf([crateIn(7, extent)])
          const crate = { obstacles: NO_OBSTACLES, crates: contact, pigs: () => [] }
          expect(bodyMet(body, at, crate), `${word} of a crate`).toBe(met)
          expect(told, `${word}: whether the crate is told`).toEqual(met ? [7] : [])
        }
      }
    }
  })
}

// ── the lobs ────────────────────────────────────────────────────────────────

const GRENADE = 19
/** 28 MORTAR (kind 42) and 29 BAZOOKA (kind 10). */
const MORTAR = 28
const BAZOOKA = 29

const HIGH = -5000
/** Along +z, past what stands at z 500 to 700. */
const ALONG = { x: 0, y: 0, z: 100 }
/** Something `side` off that line. */
const beside = (side: number): Extent => ({ x: [side, side + 300], y: [HIGH - 300, HIGH + 300], z: [500, 700] })

for (const [name, skill] of [
  ['29 BAZOOKA', BAZOOKA],
  ['28 MORTAR', MORTAR]
] as const) {
  test(`#880 R2: ${name}'s round bursts on a crate it passes within its reach`, { tag: '@nodata' }, () => {
    // exe: weapons/fire/collider-by-kind.md, 0x4322A2 — a box of 64 across its
    // flight: 32 either side of its line. 0x4382EB -> 0x438462: state 6.
    for (const [side, met] of [
      [20, true],
      [40, false]
    ] as const) {
      const { contact, told } = cratesOf([crateIn(7, beside(side))])
      const { lobs, bursts } = inTheAir(skill, { x: 0, y: HIGH, z: 0 }, ALONG, { crates: contact })
      // …stopped at the first burst: the mortar's sows bomblets of its own.
      for (let i = 0; i < 9 && bursts().length === 0; i++) lobs.update(FRAME_SECONDS)
      expect(bursts(), `${side} to its side`).toHaveLength(met ? 1 : 0)
      // exe: 0x4665B1 — the crate's side: told, so one under its canopy drops.
      expect(told).toEqual(met ? [7] : [])
      if (!met) continue
      // Its nose, 64 before its centre, is what comes to the crate first.
      expect(bursts()[0].z).toBeGreaterThan(500 - 64 - 1)
      expect(bursts()[0].z).toBeLessThanOrEqual(500 - 64 + LOB_STEP)
    }
  })
}

test('#880 R2: a crate still coming down is met where its canopy has it', { tag: '@nodata' }, () => {
  // exe: 0x4665B1..0x46664E — the crate's body is where it hangs, `[crate+0x84]`
  // = 1, and any toucher finishes its canopy.
  const resting: Extent = { x: [20, 148], y: [-128, 0], z: [500, 628] }
  const { contact, told } = cratesOf([crateIn(7, resting)], HIGH)
  const { lobs, bursts } = inTheAir(BAZOOKA, { x: 0, y: HIGH - 150, z: 0 }, ALONG, { crates: contact })
  for (let i = 0; i < 9; i++) lobs.update(FRAME_SECONDS)
  expect(bursts()).toHaveLength(1)
  expect(told).toEqual([7])
})

test('#880 a contact round bursts on a wall it passes within its reach', { tag: '@nodata' }, () => {
  for (const [side, count] of [
    [20, 1],
    [40, 0]
  ] as const) {
    const wall = fieldOf(block(1, beside(side)))
    const { lobs, bursts } = inTheAir(BAZOOKA, { x: 0, y: HIGH, z: 0 }, ALONG, { obstacles: wall })
    for (let i = 0; i < 9; i++) lobs.update(FRAME_SECONDS)
    // exe: 0x4322A2 — 32 either side of its line; 0x438462.
    expect(bursts(), `${side} to its side`).toHaveLength(count)
  }
})

test('#880 R3: a TNT that comes down beside a box is stilled where its own box touches it', { tag: '@nodata' }, () => {
  // The box's top 200 over the ground, its side 20 or 40 from the charge.
  const TOP = -200
  for (const [side, bottom] of [
    [20, TOP],
    [40, 0]
  ] as const) {
    for (const crated of [false, true]) {
      const extent: Extent = { x: [side, side + 300], y: [TOP, 0], z: [-150, 150] }
      const { contact, told } = cratesOf([crateIn(7, extent)])
      const { lobs, shot, bursts } = inTheAir(
        SKILL.TNT,
        { x: 0, y: -400, z: 0 },
        { x: 0, y: 0, z: 0 },
        crated ? { crates: contact } : { obstacles: fieldOf(block(1, extent)) }
      )
      for (let i = 0; i < 40 && !shot.resting; i++) lobs.update(FRAME_SECONDS)
      const word = `${side} from ${crated ? 'a crate' : 'a box'}`
      // exe: 0x4384DF — stilled where it touched, with no height taken: its box
      // reaches 32 to its side (0x4322A2), so at 20 its underside stays at the
      // top of what it met, and at 40 it goes on to the ground.
      expect(shot.resting, word).toBe(true)
      expect(shot.y, word).toBeLessThanOrEqual(bottom)
      expect(shot.y, word).toBeGreaterThan(bottom - LOB_STEP)
      expect(told, word).toEqual(crated && side === 20 ? [7] : [])
      // exe: 0x438462 — nothing goes off: the burst is state 2's alone.
      expect(bursts(), word).toEqual([])
    }
  }
})

test('#880 a grenade is turned back by its ball of 64, off the face it touched', { tag: '@nodata' }, () => {
  const extent: Extent = { x: [300, 900], y: [HIGH - 1000, HIGH + 1000], z: [-1000, 1000] }
  for (const crated of [false, true]) {
    const { contact, told } = cratesOf([crateIn(7, extent)])
    const { lobs, shot, bursts } = inTheAir(
      GRENADE,
      { x: 0, y: HIGH, z: 0 },
      { x: 100, y: 0, z: 0 },
      crated ? { crates: contact } : { obstacles: fieldOf(block(1, extent)) }
    )
    let farthest = 0
    for (let i = 0; i < 6; i++) {
      lobs.update(FRAME_SECONDS)
      farthest = Math.max(farthest, shot.x)
    }
    const word = crated ? 'a crate' : 'a box'
    // exe: 0x4322AE, 0x404200 — a sphere of 64: its centre never comes nearer.
    expect(farthest, word).toBeLessThanOrEqual(300 - 64)
    // exe: 0x414010 — back along the contact's own normal, which is the side's.
    expect(shot.vx, word).toBeLessThan(0)
    expect(shot.vz, word).toBeCloseTo(0, 6)
    expect(bursts(), word).toEqual([])
    // exe: 0x4665B1 — the crate is told, whatever touched it.
    expect(told.length > 0, word).toBe(crated)
  }
})

test('#880 a grenade that only passes beside a wall flies on as it flew', { tag: '@nodata' }, () => {
  const free = inTheAir(GRENADE, { x: 0, y: HIGH, z: 0 }, ALONG, {})
  const near = inTheAir(GRENADE, { x: 0, y: HIGH, z: 0 }, ALONG, {
    obstacles: fieldOf(block(1, { x: [50, 900], y: [HIGH - 2000, HIGH + 2000], z: [-1000, 5000] }))
  })
  for (let i = 0; i < 9; i++) {
    free.lobs.update(FRAME_SECONDS)
    near.lobs.update(FRAME_SECONDS)
  }
  // exe: 0x4141F4 — the response is nothing unless the contact is closing, and
  // one sliding along a face is not: 50 off a wall, inside its ball of 64, it
  // neither hops nor hangs.
  for (const axis of ['x', 'y', 'z'] as const) expect(near.shot[axis], axis).toBeCloseTo(free.shot[axis], 6)
})

test('#880 a grenade set down on a flat roof stands on it', { tag: '@nodata' }, () => {
  const ROOF = -600
  const { lobs, shot } = inTheAir(GRENADE, { x: 0, y: ROOF - 300, z: 0 }, { x: 0, y: 0, z: 0 }, {
    obstacles: fieldOf(block(1, { x: [-800, 800], y: [ROOF, 0], z: [-800, 800] }))
  })
  for (let i = 0; i < 100; i++) lobs.update(FRAME_SECONDS)
  // Its place is under its centre by all but 1 of its ball (lib/game/lobFlight.ts).
  expect(shot.y).toBeLessThanOrEqual(ROOF)
  expect(shot.y).toBeGreaterThan(ROOF - 2 * LOB_STEP)
})

test('#880 a fire-rain droplet ends on a wall and on a crate its ball of 128 reaches', { tag: '@nodata' }, () => {
  // exe: 0x432232 — a sphere of 128; 0x43853F — kind 21 ends on any such body.
  for (const [side, left] of [
    [120, 0],
    [136, 1]
  ] as const) {
    const wall = inTheAir(DROPLET, { x: 0, y: HIGH, z: 0 }, ALONG, { obstacles: fieldOf(block(1, beside(side))) })
    const { contact, told } = cratesOf([crateIn(7, beside(side))])
    const crate = inTheAir(DROPLET, { x: 0, y: HIGH, z: 0 }, ALONG, { crates: contact })
    for (let i = 0; i < 9; i++) {
      wall.lobs.update(FRAME_SECONDS)
      crate.lobs.update(FRAME_SECONDS)
    }
    expect(wall.lobs.live(), `${side} from a wall`).toBe(left)
    expect(crate.lobs.live(), `${side} from a crate`).toBe(left)
    expect(told).toEqual(left === 0 ? [7] : [])
  }
})

// ── the guns' rounds ────────────────────────────────────────────────────────

/** The round just let go held where it is for a frame of the exe's: what it meets there
 * and nowhere else. One that began its frame inside a box is met where the frame ends
 * (exe: weapons/fire/muzzle-in-box.md, 0x41688B). */
const holdStill = (bullets: Bullets): void => {
  Object.assign(bullets.live()[0], { vx: 0, vy: 0, vz: 0 })
  bullets.update(FRAME_SECONDS)
}

test("#880 a flame, the 15 ROCKET and a rifle's round end on a box and a crate by their own shapes", { tag: '@nodata' }, () => {
  for (const [skill, kind, reach] of [
    // exe: 0x4322AE, a sphere of 64; 0x43225C, a box of 64; 0x432243, a point.
    [14, 23, 64],
    [15, 46, 32],
    [7, 13, 0]
  ] as const) {
    expect(projectileOf(skill)?.kind).toBe(kind)
    for (const [off, met] of [
      [-0.1, 1],
      [0.1, 0]
    ] as const) {
      // Held still for a frame, turned as it left: level along +z.
      const at = { x: -(reach + off), y: 0, z: 0 }
      const on: Extent = { x: [0, 500], y: [-500, 500], z: [-500, 500] }
      const word = `skill ${skill}, ${off} past ${reach}`
      const box = guns({ obstacles: fieldOf(block(1, on)), query: terrain(() => -900) })
      box.bullets.release(skill, at, 0, 0, undefined)
      holdStill(box.bullets)
      expect(box.ends(), `${word} of a box`).toHaveLength(met)
      const { contact, told } = cratesOf([crateIn(7, on)])
      const crate = guns({ crates: contact, query: terrain(() => -900) })
      crate.bullets.release(skill, at, 0, 0, undefined)
      holdStill(crate.bullets)
      // exe: 0x4382EB -> 0x438462, 0x4665B1.
      expect(crate.ends(), `${word} of a crate`).toHaveLength(met)
      expect(told, word).toEqual(met === 1 ? [7] : [])
    }
  }
})

test('#754 R1: a round and a droplet take their whole row off a crate, or off a drum among the boxes', { tag: '@nodata' }, () => {
  const on: Extent = { x: [0, 500], y: [-500, 500], z: [-500, 500] }
  const at = { x: 10, y: 0, z: 0 }
  // exe: 0x43831E..0x43832D — the kinds 0x0C..0x13, 0x17 and 0x24 among these; the row's
  // +0x0C, no shotgun's count. The 15 ROCKET's 0x2E is not one: its burst alone hurts.
  for (const [skill, amount] of [
    [6, [2560]],
    [11, [5120]],
    [14, [768]],
    [15, []]
  ] as const) {
    const { contact, hurt } = cratesOf([crateIn(7, on)])
    const crate = guns({ crates: contact, query: terrain(() => -900) })
    crate.bullets.release(skill, at, 0, 0, undefined)
    holdStill(crate.bullets)
    expect(hurt, `skill ${skill} on a crate`).toEqual(amount.map((one) => ({ id: 7, amount: one })))
    const boxed = cratesOf([])
    const box = guns({ crates: boxed.contact, obstacles: fieldOf(block(8, on)), query: terrain(() => -900) })
    box.bullets.release(skill, at, 0, 0, undefined)
    holdStill(box.bullets)
    expect(boxed.hurt, `skill ${skill} on a box`).toEqual(amount.map((one) => ({ id: 8, amount: one })))
  }
  // exe: 0x15 is among them — the fire rain's droplet, 25 points (its row's 0xC80).
  for (const crated of [true, false]) {
    const { contact, hurt } = cratesOf(crated ? [crateIn(7, beside(0))] : [])
    const boxes = crated ? {} : { obstacles: fieldOf(block(7, beside(0))) }
    const { lobs } = inTheAir(DROPLET, { x: 0, y: HIGH, z: 0 }, ALONG, { crates: contact, ...boxes })
    for (let i = 0; i < 9; i++) lobs.update(FRAME_SECONDS)
    expect(hurt).toEqual([{ id: 7, amount: 3200 }])
  }
})

test('#880 a round takes its damage to the first box it touches, and to no other', { tag: '@nodata' }, () => {
  const hurt: number[] = []
  const on: Extent = { x: [0, 500], y: [-500, 500], z: [-500, 500] }
  const { bullets } = guns({
    obstacles: fieldOf(block(1, on), block(2, on)),
    query: terrain(() => -900),
    hulls: { shot: (id) => void hurt.push(id) }
  })
  bullets.release(7, { x: 10, y: 0, z: 0 }, 0, 0, undefined)
  holdStill(bullets)
  // exe: 0x4382B5..0x4382C2 — a round already in state 6 leaves its handler
  // before the damage call at 0x43832D.
  expect(hurt).toEqual([1])
})
