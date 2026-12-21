// PHASE 002 (domain) — THE PRESS VIEW, camera mode 0x10: where it settles,
// which side of the pig, what it looks at, how it gets there, the climb's cap
// and the doubled distance inside. Pure, no Electron. lib/game/pressCamera.ts.
//
// Every number is the disasm repo's `weapons/fire/press-camera.md` (read for
// senyaak/pigs-disasm#145, corrected by senyaak/pigs-disasm#464), its handler
// 0x4A3620 on the press's branch 0x4A3895..0x4A3A10, and the settle table its
// replay `press-camera.py` prints (§ Where it settles); the side is
// `library/handedness.md`'s.

import { test, expect } from '@playwright/test'

import {
  PRESS_RANGE,
  PRESS_STEEPEST,
  pressClimb,
  pressEase,
  pressLook,
  pressSpot
} from '../src/lib/game/pressCamera'
import type { GroundAt, Spot } from '../src/lib/game/pressCamera'
import { aboutY, turn } from '../src/lib/game/quaternion'
import { PIG_HEADING_OFFSET } from '../src/lib/game/skeleton'

const DEG = Math.PI / 180
const flatGround: GroundAt = () => 0
/** The pig's feet at the origin on flat ground, facing +z (heading 0). */
const FEET: Spot = { x: 0, y: 0, z: 0 }
/** What the view looks at, for that pig. */
const LOOK = pressLook(FEET)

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
  heading = 0,
  look: Spot = LOOK
): { frames: number; at: Spot } => {
  let at = start
  for (let frame = 1; frame <= 200; frame++) {
    const next = pressEase(at, pressSpot(at, look, heading, ground, inside), 1)
    if (next.x === at.x && next.y === at.y && next.z === at.z) return { frames: frame - 1, at }
    at = next
  }
  throw new Error('the press view never came to rest')
}

/** How far round from the pig's facing the camera stands, degrees; how far
 * out on the flat and up from the ground; and how far it looks down onto the
 * look point. */
const measure = (at: Spot, heading = 0): { flat: number; up: number; round: number; down: number } => {
  const flat = Math.hypot(at.x, at.z)
  const bearing = Math.atan2(at.x, at.z) - heading
  const round = Math.abs(((bearing / DEG + 540) % 360) - 180)
  return { flat, up: at.y, round, down: Math.atan2(at.y - LOOK.y, flat) / DEG }
}

/**
 * Where the camera stands against the pig's own sides: how far along its
 * LEFT and how far along its nose. The pig's left is its model's +z
 * (library/handedness.md § The pig model is placed by a mirror in y only —
 * nose +x, y down, as the files hold it), turned the way the scene turns the
 * art, `heading + PIG_HEADING_OFFSET` (lib/game/skeleton.ts).
 */
const sides = (at: Spot, heading = 0): { left: number; ahead: number } => {
  const facing = aboutY(heading + PIG_HEADING_OFFSET)
  const left = turn(facing, { x: 0, y: 0, z: 1 })
  const nose = turn(facing, { x: 1, y: 0, z: 0 })
  return { left: at.x * left.x + at.z * left.z, ahead: at.x * nose.x + at.z * nose.z }
}

test('R2: the view looks at the middle of the pig, 160 above the ground it stands on', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § The press's branch, steps 1 and 2 —
  // the look point is the subject's body position, for a pig the centre of
  // its box, 160 above the ground under it (`Pig::GetGroundY` 0x479860, the
  // half-height added at 0x479897).
  expect(pressLook({ x: 120, y: 40, z: -75 })).toEqual({ x: 120, y: 200, z: -75 })
})

test('R1, R2: from either weapon-in-hand view it settles 1470 out, 768 up, 22° down, 113° round', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § Where it settles — the replay with the
  // look point 160 up: from mode 4 with the blade row (1500 at column 800,
  // 51..55) at (−579, 764, 1354), 1473 flat, 22.3° down, 113.2° round, still
  // on frame 27; with the thrown row (3500 at column 692, 35..38 and 56) at
  // (−581, 772, 1352), 1472 flat, 22.6° down, 113.3° round, on frame 30. The
  // exe's integer replay against this float one: a few units and a few
  // frames apart.
  for (const start of [behind(1500, 800), behind(3500, 692)]) {
    const { frames, at } = settle(start)
    const seen = measure(at)
    expect(seen.flat, 'out on the flat').toBeGreaterThan(1455)
    expect(seen.flat, 'out on the flat').toBeLessThan(1490)
    expect(seen.up, 'up from the ground').toBeGreaterThanOrEqual(760)
    expect(seen.up, 'up from the ground').toBeLessThan(780)
    expect(seen.round, 'round from the facing').toBeGreaterThan(112)
    expect(seen.round, 'round from the facing').toBeLessThan(114.5)
    expect(seen.down, 'looking down onto the middle of the pig').toBeGreaterThan(21.5)
    expect(seen.down, 'looking down onto the middle of the pig').toBeLessThan(23.5)
    // exe: § What the player sees — still within about 30 frames.
    expect(frames, 'frames to rest').toBeLessThan(36)
  }
})

test('R1: it settles behind the pig and off to its LEFT, whichever way the pig faces', { tag: '@nodata' }, () => {
  // exe: weapons/fire/press-camera.md § The press's branch step 4 — the camera
  // looks along the heading less 0x300 (0x4A3968..0x4A3976); the world is drawn
  // left-handed, so a smaller heading is a turn to the pig's right, the look is
  // 67.5° to the right of its nose and the camera, opposite it, stands behind
  // the pig on the side of its model's +z, its left (library/handedness.md).
  // 113° round: about 0.92 of the flat distance to the left, 0.39 behind.
  for (const heading of [0, 90 * DEG, 200 * DEG, -45 * DEG]) {
    const { at } = settle(behind(3500, 692), flatGround, false, heading)
    const flat = Math.hypot(at.x, at.z)
    const { left, ahead } = sides(at, heading)
    expect(left / flat, 'along the pig’s left').toBeCloseTo(Math.sin(112.5 * DEG), 1)
    expect(ahead / flat, 'along the pig’s nose').toBeCloseTo(Math.cos(112.5 * DEG), 1)
  }
})

test('R3: the camera closes a sixth of the gap a frame on the flat and a fifth in height', { tag: '@nodata' }, () => {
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

test('R3: the camera swings with the pig when it turns', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 4 — the bearing is taken from the pig's
  // heading every frame, so the settle point turns with it.
  const turned = 90 * DEG
  const { at } = settle(behind(3500, 692), flatGround, false, turned)
  const seen = measure(at, turned)
  expect(seen.round).toBeGreaterThan(112)
  expect(seen.round).toBeLessThan(114.5)
})

test('R4: ground rising between the camera and the pig lifts the camera to see over it, at most 67.5° down', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 5 — 0x4A0030 answers the steepest look
  // down onto the pig from ground that rises above it, and 0x4A0900 clamps
  // it to 0x100, 67.5° down (0x4A0936).
  expect(PRESS_STEEPEST / DEG).toBeCloseTo(67.5, 6)
  const from = 112.5 * DEG
  // Flat ground: a level look.
  expect(pressClimb(LOOK, from, 0, flatGround)).toBe(0)
  // A bank 460 high starting 500 out toward the camera, 300 over the look
  // point: seen over.
  const bank: GroundAt = (x, z) => (Math.hypot(x, z) >= 500 ? 460 : 0)
  const over = pressClimb(LOOK, from, 0, bank)
  expect(over / DEG).toBeCloseTo(Math.atan2(300, 562.5) / DEG, 6)
  // A wall right beside the pig: capped at 67.5° down.
  const wall: GroundAt = (x, z) => (Math.hypot(x, z) >= 100 ? 5000 : 0)
  expect(pressClimb(LOOK, from, 0, wall)).toBeCloseTo(PRESS_STEEPEST, 9)

  // The camera that settles behind such a bank looks down onto the pig at
  // least as steeply as the top of the bank does.
  const { at } = settle(behind(3500, 692), bank)
  expect(measure(at).down).toBeGreaterThan(Math.atan2(300, 562.5) / DEG - 1)
})

test('R4: inside a building or vehicle the distance is doubled', { tag: '@nodata' }, () => {
  // exe: § The press's branch step 3 — while `[pig+0x170]` is set the 1500
  // counts twice (0x4A0991..0x4A09C9).
  const outside = settle(behind(3500, 692)).at
  const inside = settle(behind(3500, 692), flatGround, true).at
  const from = (at: Spot): number => Math.hypot(at.x - LOOK.x, at.y - LOOK.y, at.z - LOOK.z)
  expect(from(inside)).toBeGreaterThan(2 * PRESS_RANGE - 100)
  expect(from(inside)).toBeGreaterThan(from(outside) * 1.6)
  expect(measure(inside).round).toBeGreaterThan(112)
})
