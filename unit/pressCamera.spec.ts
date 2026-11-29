// PHASE 002 (domain) — THE PRESS VIEW, camera mode 0x10: where it settles,
// how it gets there, the climb's cap and the doubled distance inside.
// Pure, no Electron. lib/game/pressCamera.ts.
//
// Every number is the disasm repo's `weapons/fire/press-camera.md` (read for
// senyaak/pigs-disasm#145), its handler 0x4A3620 on the press's branch
// 0x4A3895..0x4A3A10, and the settle table its replay `press-camera.py`
// prints (§ Where it settles).

import { test, expect } from '@playwright/test'

import {
  PRESS_RANGE,
  PRESS_STEEPEST,
  pressClimb,
  pressEase,
  pressLookFades,
  pressSpot
} from '../src/lib/game/pressCamera'
import type { GroundAt, Spot } from '../src/lib/game/pressCamera'

const DEG = Math.PI / 180
const flatGround: GroundAt = () => 0
/** The pig at the origin on flat ground, facing +z (heading 0). */
const PIG: Spot = { x: 0, y: 0, z: 0 }

/** Where a weapon-in-hand view stands behind a pig facing +z: `range` out at
 * the elevation its row's column 1 allows (three/chase.ts, `elevationOf`). */
const behind = (range: number, column: number): Spot => {
  const up = ((0x400 - column) / 4096) * 2 * Math.PI
  return { x: 0, y: range * Math.sin(up), z: -range * Math.cos(up) }
}

/** Run the press view frame by frame until the camera stops; the frames it
 * took and where it ended. */
const settle = (
  start: Spot,
  ground: GroundAt = flatGround,
  inside = false,
  heading = 0
): { frames: number; at: Spot } => {
  let at = start
  for (let frame = 1; frame <= 200; frame++) {
    const next = pressEase(at, pressSpot(at, PIG, heading, ground, inside), 1)
    if (next.x === at.x && next.y === at.y && next.z === at.z) return { frames: frame - 1, at }
    at = next
  }
  throw new Error('the press view never came to rest')
}

/** How far round from the pig's facing the camera stands, degrees, and on
 * the flat and up from the pig. */
const measure = (at: Spot, heading = 0): { flat: number; up: number; round: number; down: number } => {
  const flat = Math.hypot(at.x, at.z)
  const bearing = Math.atan2(at.x, at.z) - heading
  const round = Math.abs(((bearing / DEG + 540) % 360) - 180)
  return { flat, up: at.y, round, down: Math.atan2(at.y, flat) / DEG }
}

test('R1: from either weapon-in-hand view the press view settles 1450 out, 768 up, 113° round', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § Where it settles — from mode 4 with
  // the blade row (1500 at column 800, 51..55) and with the thrown row (3500
  // at column 692, 35..38 and 56), both come to rest at a little under 1450
  // on the flat, held up at the 768 floor (764 and 772 in the exe's integer
  // replay), 113.3° round from the pig's facing, looking down about 28°.
  for (const start of [behind(1500, 800), behind(3500, 692)]) {
    const { frames, at } = settle(start)
    const seen = measure(at)
    expect(seen.flat, 'out on the flat').toBeGreaterThan(1430)
    expect(seen.flat, 'out on the flat').toBeLessThan(1470)
    expect(seen.up, 'up from the ground').toBeGreaterThanOrEqual(760)
    expect(seen.up, 'up from the ground').toBeLessThan(780)
    expect(seen.round, 'round from the facing').toBeGreaterThan(112)
    expect(seen.round, 'round from the facing').toBeLessThan(114.5)
    expect(seen.down, 'looking down').toBeGreaterThan(26)
    expect(seen.down, 'looking down').toBeLessThan(30)
    // exe: § What the player sees — still within about 30 frames (27 and 31
    // in the replay).
    expect(frames, 'frames to rest').toBeLessThan(45)
  }
})

test('R1: the camera closes a sixth of the gap a frame on the flat and a fifth in height', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § The press's branch step 6 — the
  // doubles −1/6 at 0x4BD6A8 and −0.2 at 0x4BD6A0 (0x4A0CFD..0x4A0D67).
  const from = { x: 0, y: 1000, z: -3000 }
  const spot = { x: 600, y: 2000, z: 0 }
  const next = pressEase(from, spot, 1)
  expect(next.x).toBeCloseTo(600 / 6, 6)
  expect(next.z).toBeCloseTo(-3000 + 3000 / 6, 6)
  expect(next.y).toBeCloseTo(1000 + 1000 / 5, 6)
  // Two frames' worth in one go is two frames' glide.
  const twice = pressEase(pressEase(from, spot, 1), spot, 1)
  const once = pressEase(from, spot, 2)
  expect(once.x).toBeCloseTo(twice.x, 6)
  expect(once.y).toBeCloseTo(twice.y, 6)
  // exe: 0x4A0C68..0x4A0C70 — within 20 of the spot the camera stays.
  expect(pressEase(from, { x: 10, y: 1010, z: -3010 }, 1)).toEqual(from)
})

test('R1: the camera swings with the pig when it turns', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 4 — the bearing is taken from the pig's
  // heading every frame, so the settle point turns with it.
  const turned = 90 * DEG
  const { at } = settle(behind(3500, 692), flatGround, false, turned)
  const seen = measure(at, turned)
  expect(seen.round).toBeGreaterThan(112)
  expect(seen.round).toBeLessThan(114.5)
})

test('R1: ground rising between the camera and the pig lifts the camera to see over it, at most 67.5° down', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 5 — 0x4A0030 answers the steepest look
  // down onto the pig from ground that rises above it, and 0x4A0900 clamps
  // it to 0x100, 67.5° down (0x4A0936).
  expect(PRESS_STEEPEST / DEG).toBeCloseTo(67.5, 6)
  const from = 112.5 * DEG
  // Flat ground: a level look.
  expect(pressClimb(PIG, from, 0, flatGround)).toBe(0)
  // A bank 300 high starting 500 out toward the camera: seen over.
  const bank: GroundAt = (x, z) => (Math.hypot(x, z) >= 500 ? 300 : 0)
  const over = pressClimb(PIG, from, 0, bank)
  expect(over / DEG).toBeCloseTo(Math.atan2(300, 562.5) / DEG, 6)
  // A wall right beside the pig: capped at 67.5° down.
  const wall: GroundAt = (x, z) => (Math.hypot(x, z) >= 100 ? 5000 : 0)
  expect(pressClimb(PIG, from, 0, wall)).toBeCloseTo(PRESS_STEEPEST, 9)

  // The camera that settles behind such a bank looks down onto the pig at
  // least as steeply as the top of the bank does.
  const { at } = settle(behind(3500, 692), bank)
  expect(measure(at).down).toBeGreaterThan(Math.atan2(300, 562.5) / DEG - 1)
})

test('R1: inside a building or vehicle the distance is doubled', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 3 — while `[pig+0x170]` is set the 1500
  // counts twice (0x4A0991..0x4A09C9).
  const outside = settle(behind(3500, 692)).at
  const inside = settle(behind(3500, 692), flatGround, true).at
  const sepOut = Math.hypot(outside.x, outside.y, outside.z)
  const sepIn = Math.hypot(inside.x, inside.y, inside.z)
  expect(sepIn).toBeGreaterThan(2 * PRESS_RANGE - 100)
  expect(sepIn).toBeGreaterThan(sepOut * 1.6)
  expect(measure(inside).round).toBeGreaterThan(112)
})

test('the old view’s look above the pig fades a third a frame, and stops within 2 units', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 6 — `[cam+0x6C]` eases toward the 0
  // SetMode wrote a third a frame and stops within 2 (0x4A0DC7..0x4A0DF1).
  const unit = (2 * Math.PI) / 4096
  expect(pressLookFades(90 * unit, 1)).toBeCloseTo(60 * unit, 9)
  expect(pressLookFades(3 * unit, 1)).toBeCloseTo(2 * unit, 9)
  expect(pressLookFades(2 * unit, 1)).toBe(2 * unit)
})
