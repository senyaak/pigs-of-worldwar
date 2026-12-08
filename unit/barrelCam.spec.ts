// PHASE 002 (domain) — THE BARREL CAM, camera mode 0x11: where it stands, how
// it glides, turns and tilts, and the ground under it. Pure, no Electron.
// lib/game/barrelCam.ts.
//
// Every number is the disasm repo's `weapons/fire/barrel-cam.md`: the handler
// 0x4A3EF0, its eased branch 0x4A4181..0x4A43BF (the aim view's
// `0x49F740(0x11, 0)`, 0x492EC8), and the barrel's rows in
// `objects/barrels.md` (0x4C2D60).

import { test, expect } from '@playwright/test'

import {
  BARREL_CAM_AHEAD,
  BARREL_CAM_BOUND,
  barrelCamFor,
  barrelCamRest,
  barrelCamSpot,
  barrelCamStep
} from '../src/lib/game/barrelCam'
import type { BarrelCamPose } from '../src/lib/game/barrelCam'
import { barrelHinge, barrelOf, barrelTip, carrierHeading } from '../src/lib/game/barrel'
import { levelLean } from '../src/lib/game/hullLean'
import type { Obstacle } from '../src/lib/game/obstacles'
import type { GroundAt, Spot } from '../src/lib/game/pressCamera'

const UNIT = (2 * Math.PI) / 4096
const flat: GroundAt = () => 0
/** A hinge 600 over flat ground at the origin. */
const HINGE: Spot = { x: 0, y: 600, z: 0 }

/** The camera resting on its spot, facing +z along a level aim. */
const rested = (heading = 0): BarrelCamPose => barrelCamRest(HINGE, heading, 0, flat)

test('skills 45 and 46, and nothing else, are aimed from the barrel cam', { tag: '@nodata' }, () => {
  // exe: weapons/fire/barrel-cam.md, the aim branch's second arm tests 0x2D and
  // 0x2E alone (0x492E46..0x492E54).
  expect(barrelCamFor(45)).toBe(true)
  expect(barrelCamFor(46)).toBe(true)
  for (const other of [null, 7, 10, 29, 39, 47, 48]) expect(barrelCamFor(other)).toBe(false)
})

test('its spot is 160 in front of the hinge along the facing, at the hinge height', { tag: '@nodata' }, () => {
  // exe: barrel-cam.md — 0x44E620(0xA0, yaw) added to the barrel's position,
  // its height kept (0x4A419E..0x4A41B8).
  expect(BARREL_CAM_AHEAD).toBe(160)
  const ahead = barrelCamSpot(HINGE, 0)
  expect(ahead.x).toBeCloseTo(0, 9)
  expect(ahead.y).toBe(600)
  expect(ahead.z).toBeCloseTo(160, 9)
  const round = barrelCamSpot(HINGE, Math.PI / 2)
  expect(round.x).toBeCloseTo(160, 9)
  expect(round.z).toBeCloseTo(0, 9)
})

test("in a pillbox it lands just past a level barrel's muzzle, outside the wall", { tag: '@nodata' }, () => {
  // exe: objects/barrels.md — PILLBAR, row 2 at 0x4C2D60: hinge 320 forward
  // and 96 up, tip 150 down the barrel; the wall at 450. The pig inside faces
  // the building's way (0x4401AB), so the spot is 480 out along the barrel.
  const box: Obstacle = {
    id: 1,
    x: 1000,
    z: -2000,
    top: -1200,
    bottom: -800,
    halfX: 448,
    halfZ: 448,
    turn: 0.7,
    sloped: false,
    surface: null
  }
  const centre = { x: box.x, y: -1000, z: box.z }
  const row = barrelOf('building', 4)
  if (row === null) throw new Error('a pillbox carries a barrel')
  const hinge = barrelHinge(centre, box.turn, row, levelLean())
  // Y-down in the game, height up in the camera's frame.
  const spot = barrelCamSpot({ x: hinge.x, y: -hinge.y, z: hinge.z }, carrierHeading(box))
  expect(Math.hypot(spot.x - centre.x, spot.z - centre.z)).toBeCloseTo(480, 6)
  expect(spot.y).toBeCloseTo(1000 + 96, 6)
  const tip = barrelTip(centre, box.turn, row, 0, levelLean())
  // …10 past the level tip, on its line.
  expect(Math.hypot(spot.x - tip.x, spot.z - tip.z)).toBeCloseTo(10, 6)
  expect(Math.hypot(spot.x - centre.x, spot.z - centre.z)).toBeGreaterThan(450)
})

test('the position closes a third of its gap a frame, and stops within 3', { tag: '@nodata' }, () => {
  // exe: barrel-cam.md — ftol((spot − c) · 0.333), the double at 0x4BD6C8
  // (0x4A41BC..0x4A4227), cut toward zero.
  const from: BarrelCamPose = { at: { x: 300, y: 900, z: 160 }, heading: 0, pitch: 0 }
  const next = barrelCamStep(from, HINGE, 0, 0, flat, 1)
  expect(next.at.x).toBeCloseTo(300 - 300 * 0.333, 9)
  expect(next.at.y).toBeCloseTo(900 - 300 * 0.333, 9)
  expect(next.at.z).toBe(160)
  // Within 3 the step truncates to nothing.
  const near = barrelCamStep({ ...from, at: { x: 3, y: 600, z: 160 } }, HINGE, 0, 0, flat, 1)
  expect(near.at.x).toBe(3)
  const off = barrelCamStep({ ...from, at: { x: 4, y: 600, z: 160 } }, HINGE, 0, 0, flat, 1)
  expect(off.at.x).toBeLessThan(4)
})

test('the heading turns a sixth of its gap a frame, the short way round, a unit at least', { tag: '@nodata' }, () => {
  // exe: barrel-cam.md — the wrapped gap times 0.166667, the double at
  // 0x4BD6C0 (0x4A422C..0x4A4282); a step cut to 0 is made ±1 (0x4A428D..0x4A4299).
  const sixth = barrelCamStep(rested(), HINGE, 0.6, 0, flat, 1)
  expect(sixth.heading).toBeCloseTo(0.6 * 0.166667, 9)
  // From 3 rad to −3 rad is 0.28 up through half a turn, not 6 down.
  const round = barrelCamStep({ ...rested(), heading: 3 }, HINGE, -3, 0, flat, 1)
  expect(round.heading).toBeGreaterThan(3)
  expect(round.heading - 3).toBeCloseTo((2 * Math.PI - 6) * 0.166667, 9)
  // Three units off: a sixth is half a unit, so it moves the one unit.
  const least = barrelCamStep(rested(), HINGE, 3 * UNIT, 0, flat, 1)
  expect(least.heading).toBeCloseTo(UNIT, 12)
  // …and never past it.
  const last = barrelCamStep(rested(), HINGE, 0.5 * UNIT, 0, flat, 1)
  expect(last.heading).toBeCloseTo(0.5 * UNIT, 12)
})

test('the pitch tilts a sixth of the way to the aim a frame and the camera does not rise', { tag: '@nodata' }, () => {
  // exe: barrel-cam.md — the gap to 0x46A960, the barrel's elevation, times
  // 0.166667 with a least step of one (0x4A42A7..0x4A42FE); the spot keeps the
  // hinge's height whatever the tilt (0x4A41F5).
  const up = barrelCamStep(rested(), HINGE, 0, 512, flat, 1)
  expect(up.pitch).toBeCloseTo(512 * 0.166667, 6)
  expect(up.at.y).toBe(600)
  const least = barrelCamStep(rested(), HINGE, 0, 3, flat, 1)
  expect(least.pitch).toBeCloseTo(1, 9)
  const down = barrelCamStep(rested(), HINGE, 0, -512, flat, 1)
  expect(down.pitch).toBeCloseTo(-512 * 0.166667, 6)
})

test('it is held no lower than the ground, with no clearance, inside 15000', { tag: '@nodata' }, () => {
  // exe: barrel-cam.md — Map::SampleHeight 0x4A5140 at the eased x, z, the y
  // raised to it outright (0x4A430C..0x4A4356), only for −15000 < x, z < 15000.
  const hill: GroundAt = () => 800
  const held = barrelCamStep(rested(), HINGE, 0, 0, hill, 1)
  expect(held.at.y).toBe(800)
  expect(barrelCamRest(HINGE, 0, 0, hill).at.y).toBe(800)
  expect(BARREL_CAM_BOUND).toBe(15000)
  const far: Spot = { x: 15100, y: 600, z: 0 }
  const outside = barrelCamStep(barrelCamRest(far, 0, 0, flat), far, 0, 0, hill, 1)
  expect(outside.at.y).toBe(600)
})

test('a renderer frame moves it as far as that share of an exe frame', { tag: '@nodata' }, () => {
  // Two half frames land where one whole frame does (the share raised to the
  // frames, as lib/game/pressCamera.ts does).
  const from: BarrelCamPose = { at: { x: 300, y: 600, z: 160 }, heading: 0, pitch: 0 }
  const whole = barrelCamStep(from, HINGE, 0.6, 400, flat, 1)
  const halves = barrelCamStep(barrelCamStep(from, HINGE, 0.6, 400, flat, 0.5), HINGE, 0.6, 400, flat, 0.5)
  expect(halves.at.x).toBeCloseTo(whole.at.x, 9)
  expect(halves.heading).toBeCloseTo(whole.heading, 9)
  expect(halves.pitch).toBeCloseTo(whole.pitch, 9)
})
