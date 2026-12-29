// PHASE 002 (domain) — where the camera rests while the pig can be moved:
// mode 4 on the row stamped last, never the chase; and mode 0's own look on
// a crate it watches. three/chase.ts (`HAND_VIEW`, `follow`, `ride`),
// lib/game/handRow.ts, lib/game/handLook.ts.
//
// Every number is the disasm repo's: `weapons/fire/empty-hand-camera.md`
// (every turn opens in mode 4 on the blade row, 0x48FB2E, 0x48FB51; the four
// calls that take mode 0 each hand back to mode 4), `weapons/fire/
// weapon-in-hand-stamp.md` (the rows, 0x49F6F0; the put-away's stamp,
// 0x493D2A), `weapons/fire/targeting-camera.md` item 5 (mode 0 looks 0x46
// above its subject, 0x49FCF8, mode 4 0xAC, 0x49FCED; `SetMode` starts the
// tilt at the old mode's look, 0x49F78C..0x49F790), and
// `scanner/plates-up.md` § Which camera modes run the tail (modes 0 and 4
// both end in the tail that eases the tilt, 0x4A10CF, 0x4A11C3, 0x4A2263,
// 0x4A24FB). The rig is driven headless: a camera, a flat map, `follow`.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { CHASE_LOOK, HAND_LOOK, lookRadians } from '../src/lib/game/handLook'
import { HAND_ROWS, HandRow, TURN_ROW, drawnRow, elevationOfColumn, putAwayRow } from '../src/lib/game/handRow'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HAND_VIEW, createChase } from '../src/renderer/src/three/chase'
import type { View } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** The pig, facing game +z (the rig's −z), stood 2150 up over flat ground at
 * 0 — high enough that the common tail's 768 over the ground never lifts the
 * blade row's camera, which is not what these specs are about. Game space is
 * Y-down. */
const PIG = { x: 0, y: -2150, z: 0, heading: 0, swimming: false }
const NODE_Y = -2150
/** …and where the rig aims at him, Y-up: mode 4 aims at the subject itself. */
const SUBJECT = new THREE.Vector3(0, 2150, 0)
/** A crate coming down 3000 ahead of him, game space, and in the rig's. */
const CRATE = { x: 0, y: -2000, z: 3000 }
const CRATE_RIG = new THREE.Vector3(CRATE.x, -CRATE.y, -CRATE.z)

const rig = (): { camera: THREE.PerspectiveCamera; chase: ReturnType<typeof createChase> } => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  return { camera, chase: createChase(camera, terrain(() => 0)) }
}

const follow = (chase: ReturnType<typeof createChase>, view: View, delta: number | null): void =>
  chase.follow(PIG, NODE_Y, 0, delta, view)

/** How far above the line to `point` the camera's axis points, radians, in
 * the vertical plane through both. */
const lookAbove = (camera: THREE.PerspectiveCamera, point: THREE.Vector3): number => {
  const forward = camera.getWorldDirection(new THREE.Vector3())
  const to = point.clone().sub(camera.position).normalize()
  return Math.asin(forward.y) - Math.asin(to.y)
}

test('R1: the turn opens in mode 4 on the blade row, 1500 out at 19.7°, looking 0xAC above the pig', { tag: '@nodata' }, () => {
  // exe: weapons/fire/empty-hand-camera.md, 0x48FB2E — `NextTurn` stamps the
  // blade row and calls `SetMode(4, 1)` (0x48FB51): the turn opens on mode 4's
  // blade row, never the chase.
  expect(TURN_ROW).toBe(HandRow.Blade)
  expect(HAND_VIEW[TURN_ROW]).toBe('blade')
  // …and empty hands, or a gun taken, stamp nothing: still the blade row
  // (weapon-in-hand-stamp.md — 0x493BB0 skips the guns; an empty hand puts
  // nothing away, 0x493BBC).
  expect(HAND_VIEW[drawnRow(6, TURN_ROW)]).toBe('blade')
  expect(HAND_VIEW[putAwayRow(null, TURN_ROW)]).toBe('blade')

  const { camera, chase } = rig()
  follow(chase, HAND_VIEW[TURN_ROW], null)
  const out = camera.position.clone().sub(SUBJECT)
  // exe: weapons/fire/weapon-in-hand-stamp.md, 0x49F6F0 — the blade row is
  // 1500 under the ceiling 800, held to the pig himself…
  expect(HAND_ROWS[HandRow.Blade].distance).toBe(1500)
  expect(HAND_ROWS[HandRow.Blade].column).toBe(800)
  expect(out.length()).toBeCloseTo(1500, 6)
  // …at 19.7° above level (column 800, 0x4A0900)…
  expect(Math.asin(out.y / out.length())).toBeCloseTo(elevationOfColumn(800), 9)
  // …straight behind him.
  expect(Math.atan2(out.x, out.z)).toBeCloseTo(0, 9)
  // exe: targeting-camera.md item 5, 0x49FCED — mode 4 looks 0xAC above the
  // subject, and the tail leaves it within 3 of that (0x4A0DDD).
  expect(HAND_LOOK).toBe(0xac)
  for (let frame = 0; frame < 40; frame++) follow(chase, HAND_VIEW[TURN_ROW], FRAME_SECONDS)
  const above = lookAbove(camera, SUBJECT)
  expect(above).toBeGreaterThanOrEqual(lookRadians(HAND_LOOK - 3) - 1e-9)
  expect(above).toBeLessThanOrEqual(lookRadians(HAND_LOOK) + 1e-9)
})

test('R2: a blade taken or a skill put away keeps the blade row, and the look does not move', { tag: '@nodata' }, () => {
  // exe: weapons/fire/weapon-in-hand-stamp.md — a blade taken in hand stamps
  // the blade row (0x493BB0's blade arm), and a skill put away stamps it too
  // (`0x49F6F0(0)`, 0x493D2A), from either row.
  expect(HAND_VIEW[drawnRow(1, TURN_ROW)]).toBe('blade')
  expect(HAND_VIEW[drawnRow(1, HandRow.Thrown)]).toBe('blade')
  expect(HAND_VIEW[putAwayRow(19, HandRow.Thrown)]).toBe('blade')
  expect(HAND_VIEW[putAwayRow(1, HandRow.Blade)]).toBe('blade')
  // …and a thrown weapon taken stamps the thrown row: the `lob` view, unchanged.
  expect(HAND_VIEW[drawnRow(19, TURN_ROW)]).toBe('lob')

  const { camera, chase } = rig()
  follow(chase, 'lob', null)
  for (let frame = 0; frame < 40; frame++) follow(chase, 'lob', FRAME_SECONDS)
  const resting = lookAbove(camera, SUBJECT)
  // Put away: mode 4 is already standing, so `SetMode(4, …)` returns at once
  // (0x49F755) and only the row changes — the look stays where it rests.
  follow(chase, HAND_VIEW[putAwayRow(19, HandRow.Thrown)], FRAME_SECONDS)
  expect(lookAbove(camera, SUBJECT)).toBeCloseTo(resting, 9)
  // …and the camera comes in toward the blade row's 1500 from the thrown
  // row's 3500.
  for (let frame = 0; frame < 200; frame++) follow(chase, 'blade', FRAME_SECONDS)
  expect(camera.position.clone().sub(SUBJECT).length()).toBeCloseTo(1500, 0)
})

test('R3: a crate is watched in mode 0, 0x46 above it, and mode 4 eases back up from there', { tag: '@nodata' }, () => {
  // exe: targeting-camera.md item 5, 0x49FCF8 — mode 0 looks 0x46 above its
  // subject.
  expect(CHASE_LOOK).toBe(0x46)
  const { camera, chase } = rig()
  follow(chase, 'blade', null)
  // The camera taken off the pig onto the crate in mode 0: `SetMode` starts
  // the tilt at mode 4's 0xAC (0x49F78C..0x49F790), and one frame of mode 0's
  // tail (0x4A10CF) closes 0.333 of the gap down to 0x46, truncated:
  // 172 − trunc(102 × 0.333) = 139.
  chase.ride(CRATE, 0, false, FRAME_SECONDS)
  expect(lookAbove(camera, CRATE_RIG)).toBeCloseTo(lookRadians(HAND_LOOK - 33), 9)
  // …and it comes to rest 3 short of 0x46, from above: a gap of 3 truncates
  // to nothing (0x4A0DDD).
  for (let frame = 0; frame < 40; frame++) chase.ride(CRATE, 0, false, FRAME_SECONDS)
  expect(lookAbove(camera, CRATE_RIG)).toBeCloseTo(lookRadians(CHASE_LOOK + 3), 9)
  // The crate still: the turn hands the camera back to mode 4 on the acting
  // pig (empty-hand-camera.md, 0x494614..0x494622, 0x49474F..0x49475E). Its
  // tilt starts at mode 0's 0x46 and one frame closes 0.333 of the gap up to
  // 0xAC: 70 + trunc(102 × 0.333) = 103.
  follow(chase, HAND_VIEW[TURN_ROW], FRAME_SECONDS)
  expect(lookAbove(camera, SUBJECT)).toBeCloseTo(lookRadians(CHASE_LOOK + 33), 9)
})
