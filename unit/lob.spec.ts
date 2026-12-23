// PHASE 002 (domain) — how a thrown thing MEETS a surface. Pure, no Electron.
//
// This exists because the numbers behind it were wrong for four passes and play
// caught it every time: "граната не должна прыгать как на батуте", "о сушу
// прыгает как от воды". The old pair came from three consecutive words on a
// segment-test record and read as restitution 0.9998; the real one is the
// projectile row's own +0x20/+0x22, multiplied by the tile's.
//
// `weapons/fire.md`.

import { test, expect } from '@playwright/test'

import { BOUNCE_CUTOFF, TILE_MATERIALS, fromExeSpeed } from '../src/lib/game/ballistics'
import { STEP_SECONDS } from '../src/lib/game/engine'
import {
  advanceLob,
  skipOffWater,
  bounceLob,
  lobBounce,
  lobOf,
  lobSurface
} from '../src/lib/game/grenade'
import {
  WATER_DOUSE_SPEED,
  WaterArm,
  contactSpeed,
  dousedByWater,
  skipsOnWater,
  waterArm
} from '../src/lib/game/waterContact'
import type { Lobbed } from '../src/lib/game/grenade'
import { lobLift } from '../src/lib/game/lobFlight'
import { UNTURNED } from '../src/lib/game/projectileBody'

const GRENADE = 19
const ROW = lobOf(GRENADE)!
/** Straight up out of the ground, in game space where +y is down. */
const UP = { x: 0, y: -1, z: 0 }
/** Flat ground met straight below a grenade's sphere of 64, 63 under its
 * centre (`movement/heightfield-sphere.md`, 0x40ABFF..0x40AC2B). */
const FLAT = { normal: UP, lever: { x: 0, y: lobLift(64), z: 0 } }

const dropped = (vy: number, vx = 0): Lobbed => ({
  id: 0,
  skill: GRENADE,
  x: 0,
  y: 0,
  z: 0,
  vx,
  vy,
  vz: 0,
  heading: 0,
  aim: 0,
  fuse: 5,
  age: 0,
  sinceClick: 0,
  weightless: false,
  gravityCount: 0,
  launchHold: 0,
  spin: { x: 0, y: 0, z: 0 },
  axes: UNTURNED,
  resting: false,
  unturned: false,
  doused: false,
  sink: null
})

test('a grenade brings its own material, and it is not near-elastic', { tag: '@nodata' }, () => {
  // Row +0x20 and +0x22 of the projectile table: 0.30 and 0.80.
  expect(ROW.friction).toBeCloseTo(0.3, 3)
  expect(ROW.restitution).toBeCloseTo(0.8, 3)
  // The ROLLER's kind is the odd one — nothing bounces and nothing slows,
  // which is why it rolls (the skill→kind map is pinned in grenade.ts).
  expect(lobOf(22)!.restitution).toBeCloseTo(0.001, 3)
  expect(lobOf(22)!.friction).toBeCloseTo(0.001, 3)
})

test('the surface multiplies its half in, so grass is not stone', { tag: '@nodata' }, () => {
  // The solver's combine is a plain product of the two bodies' pairs
  // (0x40f690), which is why the tile matters at all.
  const grass = lobSurface(0)
  expect(grass).toEqual(TILE_MATERIALS[0])
  const shot = dropped(1000)
  bounceLob(shot, FLAT, 0, lobBounce(ROW))
  // 0.80 * 0.40 = 0.32 — a third of the drop comes back, and NOT the whole of
  // it, which is the trampoline play kept seeing.
  expect(-shot.vy).toBeCloseTo(1000 * ROW.restitution * grass.restitution, 3)
  expect(-shot.vy / 1000).toBeCloseTo(0.32, 2)
})

test('the same throw on a different tile bounces differently', { tag: '@nodata' }, () => {
  // Tile 4 is the dead one: restitution 0.10 against grass's 0.40.
  const soft = dropped(1000)
  bounceLob(soft, FLAT, 4, lobBounce(ROW))
  const grass = dropped(1000)
  bounceLob(grass, FLAT, 0, lobBounce(ROW))
  expect(-soft.vy).toBeLessThan(-grass.vy / 3)
})

test('friction is a Coulomb IMPULSE, capped by the normal one', { tag: '@nodata' }, () => {
  // The solver normalises the tangential and takes the friction product in as a
  // scalar (0x4110c1, 0x40f980), with restitution entering as (1 + e). So what
  // comes off the slide is mu * (1 + e) * |vn| — bounded by the contact, not a
  // fraction of how fast it is sliding.
  const shot = dropped(1000, 4000)
  bounceLob(shot, FLAT, 0, lobBounce(ROW))
  const mu = ROW.friction * TILE_MATERIALS[0].friction
  const e = ROW.restitution * TILE_MATERIALS[0].restitution
  expect(mu).toBeCloseTo(0.12, 2)
  expect(shot.vx).toBeCloseTo(4000 - mu * (1 + e) * 1000, 3)
})

test('a contact already leaving is not resolved twice', { tag: '@nodata' }, () => {
  // The scene sub-steps by the grenade's own size, so the same contact comes
  // back several frames running; taking friction off each time is what used to
  // eat the roll.
  const shot = dropped(-500, 4000)
  bounceLob(shot, FLAT, 0, lobBounce(ROW))
  expect(shot.vx).toBe(4000)
  expect(shot.vy).toBe(-500)
})

test('R1: thrown FLAT it skips off water, kicked up by a fifth of its WHOLE speed', { tag: '@nodata' }, () => {
  // exe: weapons/fire/water-skip.md, 0x437ed6..0x437f0b — the skim's last act
  // is 0x4A9260(ftol([contact+0x14]) / 5, 0x400, 0, 0): `[contact+0x14]` is the
  // TOTAL speed (weapons/fire/contact-speed-and-class.md, built at 0x418310),
  // and 0x400 of 4096 is a quarter turn, straight UP. Play insisted the skip
  // existed and was right; the arm had been skimmed.
  // Met at 200 along and 60 down a frame: 208.8 in all, which the arm truncates
  // to 208 (`ftol`, 0x437EEA) and divides as integers by five (0x437ef2) — 41,
  // not the 40 a fifth of the travel along would give.
  const shot = dropped(fromExeSpeed(60), fromExeSpeed(200))
  expect(waterArm(ROW.kind, shot)).toBe(WaterArm.Skim)
  const speed = contactSpeed(shot)
  expect(speed).toBe(208)
  // `skipOffWater` runs after the tile's response (0x4A8945 before 0x4A8955);
  // the response is left out here, so what it adds to is the arrival itself.
  skipOffWater(shot, speed)
  // Up is negative here: the old vertical plus 41 up…
  expect(shot.vy).toBeCloseTo(fromExeSpeed(60) - fromExeSpeed(41), 9)
  // …and R2: nothing out of the travel for it, because 0x4A9260 ADDS to the
  // body's velocity (0x4A9386..0x4A939E, movement/physics.md).
  expect(shot.vx).toBe(fromExeSpeed(200))
  expect(shot.vz).toBe(0)
})

test('the 150 gate is on the TOTAL speed — 140 along and 190 in all skips', { tag: '@nodata' }, () => {
  // exe: 0x437c74 — `[contact+0x14]` against 150 is the velocity's whole length,
  // built at 0x418310; the flat-or-steep test is the separate class byte
  // (0x407772, read at 0x437c92). weapons/fire/contact-speed-and-class.md.
  const along = fromExeSpeed(140)
  // 190 in all with 140 of it in the plane leaves about 128 falling: a hair
  // shallower than 45°, so GRAZING, and fast enough in all.
  const fall = Math.sqrt(fromExeSpeed(190) ** 2 - along ** 2)
  expect(fall).toBeLessThan(along)
  const skim = dropped(fall, along)
  expect(Math.hypot(skim.vx, skim.vy, skim.vz)).toBeCloseTo(fromExeSpeed(190), 6)
  expect(skipsOnWater(ROW.kind, skim)).toBe(true)
  // …and the same 140 in the plane with too little fall to reach 150 in all
  // douses, grazing or not (exe: 0x437c8c, under 150 -> douse).
  const slow = dropped(fromExeSpeed(40), along)
  expect(Math.hypot(slow.vx, slow.vy, slow.vz)).toBeLessThan(WATER_DOUSE_SPEED)
  expect(skipsOnWater(ROW.kind, slow)).toBe(false)
  expect(dousedByWater(ROW.kind, slow)).toBe(true)
})

test('and dropped straight DOWN it does not — it is PLUNGING', { tag: '@nodata' }, () => {
  // Fast in all, but the approach class is PLUNGING (fall at least the travel),
  // and that douses whatever the speed (exe: 0x437c92, the class byte built at
  // 0x407772). That is what makes a thing falling out of the sky go in while a
  // thing thrown flat skips, which is how play described it.
  const falling = dropped(6000, 0)
  expect(skipsOnWater(ROW.kind, falling)).toBe(false)
  expect(dousedByWater(ROW.kind, falling)).toBe(true)
  // …and something barely moving along it goes in too.
  const dribbling = dropped(0, WATER_DOUSE_SPEED / 2)
  expect(skipsOnWater(ROW.kind, dribbling)).toBe(false)
})

test('R2: the kick costs nothing — a hop keeps the travel the water tile left', { tag: '@nodata' }, () => {
  // exe: 0x4A9260 ADDS the kick (weapons/fire/water-skip.md, 0x4A9386..0x4A939E):
  // what takes the travel down is the response with the water tile's material
  // before the handler runs (0x4A8945 before 0x4A8955; static-contact-response.md,
  // 0x414010) — water is type 4, 0.90 friction and 0.10 restitution
  // (movement/physics.md), against the grenade's 0.30/0.80.
  const shot = dropped(0, BOUNCE_CUTOFF * 11)
  const hops: number[] = []
  // At the ENGINE's step, not a hand-written 1/30: the time a hop takes rides
  // `FRAME_SECONDS`, so a spec drives at the rate the engine runs at.
  for (let frame = 0; frame < 1600 && hops.length < 8; frame++) {
    advanceLob(shot, STEP_SECONDS)
    if (shot.y < 0) continue
    shot.y = 0
    expect(waterArm(ROW.kind, shot)).toBe(WaterArm.Skim)
    const speed = contactSpeed(shot)
    const before = Math.hypot(shot.vx, shot.vz)
    bounceLob(shot, FLAT, 4, lobBounce(ROW))
    const left = Math.hypot(shot.vx, shot.vz)
    skipOffWater(shot, speed)
    // The travel after the skip is what the response left it, to the last bit,
    // and the response only ever takes travel away.
    expect(Math.hypot(shot.vx, shot.vz)).toBe(left)
    expect(left).toBeLessThanOrEqual(before)
    hops.push(left)
  }
  expect(hops.length).toBe(8)
})

test('once it is in and slow, water DOUSES it — no blast', { tag: '@nodata' }, () => {
  // The arm at 0x437bfb sets the projectile's quiet flag, and the destructor's
  // first test then spawns nothing and plays nothing (0x4328c9).
  const sinking = dropped(0, 0)
  expect(dousedByWater(ROW.kind, sinking)).toBe(true)
})
