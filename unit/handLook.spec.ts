// PHASE 002 (domain) — mode 4's look above its subject, where the lob view
// aims, and how the press view fades the old look out (#578).
// lib/game/handLook.ts, three/chase.ts.
//
// Every number is the disasm repo's: `weapons/fire/targeting-camera.md` item 5
// (`[cam+0x7C]`, mode 4's 0xAC at 0x49FCED) and `weapons/fire/press-camera.md`
// § the tail (the ease 0x4A0DC7..0x4A0E35), and
// `weapons/fire/weapon-in-hand-stamp.md` (both of mode 4's branches aim at the
// subject's own position; the thrown branch's 1536 ahead is discarded,
// 0x4A230C). The rig is driven headless: a camera, a flat map, `follow`.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import {
  HAND_LOOK,
  LOOK_SHARE,
  LOOK_STILL,
  drawnLook,
  easeLook,
  lookRadians,
  restingLook,
  stepLook
} from '../src/lib/game/handLook'
import { HAND_ROWS, HandRow, elevationOfColumn } from '../src/lib/game/handRow'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { PRESS_LOOK_RISE } from '../src/lib/game/pressCamera'
import { createChase } from '../src/renderer/src/three/chase'
import type { View } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** The pig, standing on flat ground at the origin facing game +z (the rig's
 * −z), its body origin
 * (the hip) 150 over its soles. Game space is Y-down. */
const PIG = { x: 0, y: 0, z: 0, heading: 0, swimming: false }
const ORIGIN_Y = -150
/** …and that origin in the rig's Y-up space. */
const SUBJECT = new THREE.Vector3(0, 150, 0)

const rig = (): { camera: THREE.PerspectiveCamera; chase: ReturnType<typeof createChase> } => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  return { camera, chase: createChase(camera, terrain(() => 0)) }
}

const follow = (chase: ReturnType<typeof createChase>, view: View, delta: number | null): void =>
  chase.follow(PIG, ORIGIN_Y, 0, delta, view)

/** How far above the line to `point` (the subject's origin unless said) the
 * camera's axis points, radians, in the vertical plane through both; and how
 * far round from it, to ±π. */
const lookOff = (
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3 = SUBJECT
): { above: number; round: number } => {
  const forward = camera.getWorldDirection(new THREE.Vector3())
  const to = point.clone().sub(camera.position).normalize()
  const round = Math.atan2(forward.x, forward.z) - Math.atan2(to.x, to.z)
  return {
    above: Math.asin(forward.y) - Math.asin(to.y),
    round: round - 2 * Math.PI * Math.round(round / (2 * Math.PI))
  }
}

/** Where on the vertical through the pig the camera's axis crosses it. */
const aimedAt = (camera: THREE.PerspectiveCamera): THREE.Vector3 => {
  const forward = camera.getWorldDirection(new THREE.Vector3())
  const flat = Math.hypot(camera.position.x, camera.position.z)
  return new THREE.Vector3(0, camera.position.y + (forward.y / Math.hypot(forward.x, forward.z)) * flat, 0)
}

test('R1: one frame of the tail closes 0.333 of the gap, truncated', { tag: '@nodata' }, () => {
  // exe: weapons/fire/targeting-camera.md, 0x49FCED — mode 4's look above the
  // subject is 0xAC 4096ths.
  expect(HAND_LOOK).toBe(0xac)
  // exe: weapons/fire/press-camera.md, 0x4A0C60 / 0x4A0DE6 — the float
  // 0x3EAA7EFA, multiplied into the gap and `ftol`-truncated (0x4AE390).
  expect(LOOK_SHARE).toBe(new Float32Array(new Uint32Array([0x3eaa7efa]).buffer)[0])
  // From mode 0's 0x46 (0x49FCF8, which `SetMode` copies into the tilt,
  // 0x49F78C): a gap of 102, and 33.97 truncates to 33.
  expect(stepLook(0x46, HAND_LOOK)).toBe(0x46 + 33)
  // …and from none: 172 × 0.333 = 57.28, so 57.
  expect(stepLook(0, HAND_LOOK)).toBe(57)
})

test('R1: the look rises to 3 short of 0xAC and stays there', { tag: '@nodata' }, () => {
  let tilt = 0x46
  const seen: number[] = []
  for (let frame = 0; frame < 30; frame++) {
    tilt = stepLook(tilt, HAND_LOOK)
    seen.push(tilt)
  }
  // Every frame moves it up, never past.
  for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1])
  expect(Math.max(...seen)).toBeLessThan(HAND_LOOK)
  // exe: 0x4A0DDD — a gap over 2 is stepped, but a gap of 3 steps
  // trunc(3 × 0.333) = trunc(0.999) = 0: it rests at 0xA9, which is "a third of
  // the gap a frame while it is over 3".
  expect(seen[seen.length - 1]).toBe(HAND_LOOK - 3)
  // exe: 0x4A0DDD `cmp eax, 2; jle` — a gap of 2 is not touched at all.
  expect(LOOK_STILL).toBe(2)
  expect(stepLook(HAND_LOOK - 2, HAND_LOOK)).toBe(HAND_LOOK - 2)
})

test('R1: a renderer frame shorter than the exe\'s draws between two exe frames', { tag: '@nodata' }, () => {
  const start = { tilt: 0, clock: 0, wanted: HAND_LOOK }
  const half = easeLook(start, HAND_LOOK, 0.5)
  // Half a frame in: halfway to the exe's first step (57, above).
  expect(drawnLook(half)).toBeCloseTo(57 / 2, 9)
  // Two halves are one whole frame, exactly the exe's step.
  const whole = easeLook(half, HAND_LOOK, 0.5)
  expect(whole.tilt).toBe(57)
  expect(drawnLook(whole)).toBe(57)
})

test('R1: a change of mode eases from the old mode\'s look, not the tilt in use', { tag: '@nodata' }, () => {
  // exe: weapons/fire/targeting-camera.md, 0x49F78C..0x49F790 — `SetMode`
  // puts the OLD `[cam+0x7C]` in `[cam+0x6C]`. Mid-ease at 100 toward 0xAC,
  // a mode whose look is none starts from 0xAC: 172 − trunc(172 × 0.333).
  const next = easeLook({ tilt: 100, clock: 0, wanted: HAND_LOOK }, 0, 1)
  expect(next.tilt).toBe(HAND_LOOK - 57)
  expect(restingLook(HAND_LOOK)).toEqual({ tilt: HAND_LOOK, clock: 0, wanted: HAND_LOOK })
})

test('R1: the lob view\'s axis rises off the pig toward 0xAC above him', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  follow(chase, 'chase', null)
  // The chase builds no look of its own: its axis is on the point it frames
  // (the remake's own gaze over the pig), whatever it was.
  const gaze = aimedAt(camera)
  // One exe frame of mode 4: the first step from none, 57 of 4096 (above).
  follow(chase, 'lob', FRAME_SECONDS)
  expect(lookOff(camera).above).toBeCloseTo(lookRadians(57), 9)
  expect(lookOff(camera).round).toBeCloseTo(0, 9)
  // …and at rest 3 short of 0xAC (0x4A0DDD, the truncation above): 14.9°.
  for (let frame = 0; frame < 40; frame++) follow(chase, 'lob', FRAME_SECONDS)
  expect(lookOff(camera).above).toBeCloseTo(lookRadians(HAND_LOOK - 3), 9)
  // Back to the chase: it starts from mode 4's 0xAC, not the 0xA9 in use
  // (0x49F78C), and eases down: 172 − 57 above the chase's own point.
  follow(chase, 'chase', FRAME_SECONDS)
  expect(lookOff(camera, gaze).above).toBeCloseTo(lookRadians(HAND_LOOK - 57), 9)
})

test('R1: the ridden missile looks 0xAC above it too, on both rows', { tag: '@nodata' }, () => {
  for (const view of ['rideBlade', 'rideThrown'] as const) {
    const { camera, chase } = rig()
    follow(chase, 'chase', null)
    for (let frame = 0; frame < 40; frame++) follow(chase, view, FRAME_SECONDS)
    // exe: 0x47ABF3 — the missile is ridden in mode 4, whose look is 0xAC.
    expect(lookOff(camera).above, view).toBeCloseTo(lookRadians(HAND_LOOK - 3), 9)
  }
})

test('R2: a pig\'s lob is watched aimed at the pig itself, no look-ahead', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  follow(chase, 'lob', null)
  const out = camera.position.clone().sub(SUBJECT)
  // exe: weapons/fire/weapon-in-hand-stamp.md, 0x4A230C — the thrown branch's
  // 1536 ahead is computed and discarded; the target is the subject's own x,
  // y and z (0x4A2281, 0x4A2311..0x4A2366). So the row's 3500 is held to the
  // pig himself (0x49F71D), not to a point past him…
  expect(out.length()).toBeCloseTo(HAND_ROWS[HandRow.Thrown].distance, 6)
  // …at the thrown row's 29.2° (column 692, 0x4A0900)…
  expect(Math.asin(out.y / out.length())).toBeCloseTo(elevationOfColumn(692), 9)
  // …straight behind him, and the axis turned at him, not past or round him.
  expect(Math.atan2(out.x, out.z)).toBeCloseTo(0, 9)
  expect(lookOff(camera).round).toBeCloseTo(0, 9)
})

/** The press view's own look above the pig: none, the 0 every `SetMode`
 * writes first (0x49F794), which mode 0x10's arm leaves standing. */
const PRESS_LOOK = 0

test('#578 R2: the press view fades mode 4\'s look a third a frame, truncated, and it rests 3 above the pig', { tag: '@nodata' }, () => {
  // `SetMode(0x10)` puts mode 4's 0xAC in the tilt (0x49F78C..0x49F790); the
  // tail steps it toward none by trunc(gap × 0.333) while the gap is over 2
  // (0x4A0DC7..0x4A0DF1).
  let look = restingLook(HAND_LOOK)
  const seen: number[] = []
  for (let frame = 0; frame < 20; frame++) {
    look = easeLook(look, PRESS_LOOK, 1)
    seen.push(look.tilt)
  }
  // measured: weapons/fire/press-camera.py, the tilt column of the replay from
  // mode 4 — 115, 77, 52, 35, 24, 17, 12, 9, 7, 5, 4, 3, and 3 from then on.
  expect(seen.slice(0, 12)).toEqual([115, 77, 52, 35, 24, 17, 12, 9, 7, 5, 4, 3])
  // exe: 0x4A0DDD with 0x4A0DE6 — a gap of 3 is stepped, but trunc(3 × 0.333)
  // is 0: the look stops at 3, not within 2.
  expect(seen.slice(11)).toEqual(Array(9).fill(3))
})

test('#578 R2: on the rig, the press view\'s axis comes down off mode 4\'s look and rests 3 above the pig', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  follow(chase, 'chase', null)
  for (let frame = 0; frame < 40; frame++) follow(chase, 'lob', FRAME_SECONDS)
  // The press view is handed the pig's feet and looks at the middle of its
  // box above them (lib/game/pressCamera.ts, `pressLook`).
  const feet = { x: PIG.x, y: PIG.y, z: PIG.z }
  const press = (delta: number | null): void => chase.press(feet, 0, false, delta)
  // exe: weapons/fire/press-camera.md § The press's branch step 1 — the
  // middle of the pig's box, 160 over the ground (0x479897).
  const middle = new THREE.Vector3(0, PRESS_LOOK_RISE, 0)
  // exe: 0x49F78C..0x49F790 — the first frame starts from mode 4's 0xAC, not
  // the 0xA9 in use, and steps it once: 172 − trunc(172 × 0.333) = 115.
  press(FRAME_SECONDS)
  expect(lookOff(camera, middle).above).toBeCloseTo(lookRadians(115), 9)
  // exe: 0x4A0DDD, 0x4A0DE6 — at rest 3 above the pig, 0.26°.
  for (let frame = 0; frame < 40; frame++) press(FRAME_SECONDS)
  expect(lookOff(camera, middle).above).toBeCloseTo(lookRadians(3), 9)
  // A press view with nothing to glide from has no old look: on the pig.
  const fresh = rig()
  fresh.chase.press(feet, 0, false, null)
  expect(lookOff(fresh.camera, middle).above).toBeCloseTo(0, 9)
})

test('#782 R1: a charge the clock ran out over fades 0x46 out, not mode 4\'s look, from where the camera stood', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  follow(chase, 'chase', null)
  for (let frame = 0; frame < 40; frame++) follow(chase, 'blade', FRAME_SECONDS)
  const from = camera.position.clone()
  // A TNT's middle, game space, 600 in front of the pig; and a landed charge's
  // turn, none: this engine's quarter turn (lib/game/targeting.ts).
  const middle = { x: 0, y: -32, z: 600 }
  const point = new THREE.Vector3(0, 32, -600)
  const charge = (): void => chase.charge(middle, Math.PI / 2, false, FRAME_SECONDS)
  charge()
  // exe: 0x4A0CFD..0x4A0D67 — no cut: a fifth of the way at the most, and
  // nowhere it could be sent, 1500 round the charge, is further off than 3400.
  expect(camera.position.distanceTo(from)).toBeLessThan(3400 / 5)
  // exe: 0x49ECC3 — `SetSubject` on a shot in mode 4 writes 0x46 for the look
  // `SetMode` then starts from: 70 − trunc(70 × 0.333) = 47.
  expect(lookOff(camera, point).above).toBeCloseTo(lookRadians(47), 9)
  for (let frame = 0; frame < 120; frame++) charge()
  expect(lookOff(camera, point).above).toBeCloseTo(lookRadians(3), 9)
  // exe: weapons/fire/press-camera.md § Where it settles — about 1470 out.
  expect(camera.position.distanceTo(point)).toBeGreaterThan(1450)
  expect(camera.position.distanceTo(point)).toBeLessThan(1700)
  // exe: 0x4A3965..0x4A3976 — opposite a look along 0 less 0x300: 67.5° short
  // of the map's +x, in the exe's yaw, whichever way the pig faced.
  const yaw = Math.atan2(-(point.z - camera.position.z), point.x - camera.position.x)
  expect(yaw).toBeCloseTo((-0x300 * 2 * Math.PI) / 4096, 1)
})

test('#782 R2: the lens the battle is told is the one drawn', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  follow(chase, 'chase', null)
  for (let frame = 0; frame < 10; frame++) follow(chase, 'lob', FRAME_SECONDS)
  const at = camera.position.clone()
  const forward = camera.getWorldDirection(new THREE.Vector3())
  chase.target(chase.lens(), FRAME_SECONDS)
  // Put back where it said it stood, it has not moved, nor turned by more than
  // the 4096th the angles are whole in.
  expect(camera.position.distanceTo(at)).toBeCloseTo(0, 9)
  expect(camera.getWorldDirection(new THREE.Vector3()).angleTo(forward)).toBeLessThan(lookRadians(1))
})
