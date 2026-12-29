// PHASE 002 (domain) — CAMERA MODE 3, the turn end's camera on a hurt or dying
// pig: the cut in front of it, and the backing off from a dead one.
// lib/game/passCamera.ts, and three/chase.ts `visit` driven headless.
//
// Every number is the disasm repo's `damage/dying-camera.md`: the cut
// 0x4A1AB9..0x4A1C7F, the settled branch 0x4A1E5F..0x4A2093, the tail 0x4A0B50,
// and the table its script `damage/dying-camera.py` prints, replaying the
// handler in the exe's integers on flat ground with a body 160 up.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { cutAgain, openPassCamera, stepPassCamera } from '../src/lib/game/passCamera'
import type { PassCamera, PassSubject, Visited } from '../src/lib/game/passCamera'
import type { GroundAt } from '../src/lib/game/pressCamera'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

const flat: GroundAt = () => 0

/** The replay's pig: its body 160 over the ground (0x479860), facing +x. */
const CORPSE: PassSubject = { body: { x: 0, y: 160, z: 0 }, heading: Math.PI / 2, fallen: true, inside: false }

const out = (view: PassCamera, subject: PassSubject): number =>
  Math.round(Math.hypot(view.camera.x - subject.body.x, view.camera.z - subject.body.z))

/** Degrees the camera looks down. */
const down = (pitch: number): number => ((4096 - pitch) * 360) / 4096

const after = (steps: number, subject: PassSubject, ground: GroundAt = flat): PassCamera => {
  const view = openPassCamera(subject, ground, 0)
  for (let at = 0; at < steps; at++) stepPassCamera(view, subject, ground)
  return view
}

test('R1 the camera is put 1000 out in front of the pig, 768 over the ground, looking down at its body', { tag: '@nodata' }, () => {
  const view = openPassCamera(CORPSE, flat, 0)
  // exe: damage/dying-camera.md § The cut, 0x4A1AB9..0x4A1C7F.
  expect(view.camera).toEqual({ x: 1000, y: 768, z: 0 })
  // exe: 0x4A1C11 — aimed at the body, back along its heading: yaw half a turn
  // from the pig's 0, one 4096th short (0x44E8A0 and its double 0x4BC720), and
  // 31.3° down.
  expect(view.yaw).toBe(0x7ff)
  expect(down(view.pitch)).toBeCloseTo(31.3, 1)
})

test('R1 over a body on a hill the cut is 300 above it', { tag: '@nodata' }, () => {
  // exe: 0x4A1B97 — 0x12C above the body where that clears the floor.
  expect(openPassCamera({ ...CORPSE, body: { x: 0, y: 2000, z: 0 } }, flat, 0).camera.y).toBe(2300)
})

test('R2 from a dying pig it backs off as the replay has it, at the cut’s height', { tag: '@nodata' }, () => {
  // exe: damage/dying-camera.py — step, distance out on the flat, degrees down.
  // 0x4A1FAF is the 20 a step; the first steps stand in the tail's dead zone of
  // 20 (0x4A0C6D) and behind its sixth of the way (0x4BD6A8).
  const replay = [
    [1, 992, 31.5],
    [2, 992, 31.5],
    [3, 992, 31.5],
    [5, 1009, 31.1],
    [10, 1087, 29.2],
    [20, 1287, 25.3],
    [40, 1693, 19.8],
    [69, 2274, 15.0],
    [101, 2914, 11.8]
  ]
  const view = openPassCamera(CORPSE, flat, 0)
  let step = 0
  for (const [at, distance, degrees] of replay) {
    for (; step < at; step++) stepPassCamera(view, CORPSE, flat)
    expect(out(view, CORPSE), `out at step ${at}`).toBe(distance)
    expect(view.camera.y, `up at step ${at}`).toBe(768)
    // The pitch is whole 4096ths, 0.09° each.
    expect(Math.abs(down(view.pitch) - degrees), `down at step ${at}`).toBeLessThan(0.15)
  }
})

test('R2 whichever way the pig faces, it backs off in front of it', { tag: '@nodata' }, () => {
  for (const heading of [0, 1, 2.5, -2]) {
    const subject = { ...CORPSE, heading }
    const view = after(101, subject)
    // exe: 0x4A1FF9..0x4A2029 — held to the pig's heading less half a turn.
    expect(Math.abs(out(view, subject) - 2914)).toBeLessThan(25)
    expect(view.camera.x / out(view, subject)).toBeCloseTo(Math.sin(heading), 1)
    expect(view.camera.z / out(view, subject)).toBeCloseTo(Math.cos(heading), 1)
  }
})

test('R2 the look point goes a third of the way to a body that moves', { tag: '@nodata' }, () => {
  const view = openPassCamera(CORPSE, flat, 0)
  stepPassCamera(view, { ...CORPSE, body: { x: 0, y: 160, z: 300 } }, flat)
  // exe: 0x4A0A70 at 0x4A1F9D — 0.333 of what is left, truncated.
  expect(view.look.z).toBe(99)
})

test('R2 with the acting pig in a building the distance spring asks for twice the 1000', { tag: '@nodata' }, () => {
  // exe: 0x4A0991..0x4A09C9 — row 3's distance doubled, the extra not.
  expect(out(after(101, { ...CORPSE, inside: true }), CORPSE) - out(after(101, CORPSE), CORPSE)).toBeGreaterThan(900)
})

test('R2 ground that stands in the way lifts the camera over it', { tag: '@nodata' }, () => {
  // A ridge across the line, up to 900, 600 to 1400 out from the body.
  const ridge: GroundAt = (x) => (x > 600 && x < 1400 ? 900 : 0)
  const view = after(80, CORPSE, ridge)
  // exe: 0x4A2046 → 0x4A0030, 0x4A207B — the probe's elevation, swung to.
  expect(out(view, CORPSE)).toBeGreaterThan(1500)
  expect(view.camera.y).toBeGreaterThan(after(80, CORPSE).camera.y + 300)
})

test('R2 it is kept 768 over the ground under it as it goes', { tag: '@nodata' }, () => {
  // The ground goes up behind the cut, in front of the pig.
  const step: GroundAt = (x) => (x > 2000 ? 1500 : 0)
  // exe: 0x4A0C12..0x4A0C1B in the tail, eased to a fifth a step (0x4BD6A0).
  expect(after(120, CORPSE, step).camera.y).toBeGreaterThan(1500 + 0x300 - 30)
})

test('R3 it backs off to 9200 from the body and stands there', { tag: '@nodata' }, () => {
  // exe: 0x4A1FA9..0x4A1FB2 — 20 a step while under 0x2000: 8200, on step 410.
  expect(after(409, CORPSE).extra).toBe(8180)
  expect(after(410, CORPSE).extra).toBe(8200)
  const view = after(600, CORPSE)
  expect(view.extra).toBe(8200)
  const far = Math.hypot(out(view, CORPSE), view.camera.y - CORPSE.body.y)
  expect(far).toBeLessThanOrEqual(9200)
  expect(far).toBeGreaterThan(9150)
  expect(after(700, CORPSE).camera).toEqual(view.camera)
})

test('a living pig is cut to again every step', { tag: '@nodata' }, () => {
  const hurt = { ...CORPSE, fallen: false }
  // exe: scanner/plates-up.md § Mode 3's cut, 0x4A1C8D — under state 6 the
  // settled flag stays down: no backing off…
  const view = after(50, hurt)
  expect(view.camera).toEqual({ x: 1000, y: 768, z: 0 })
  // …and once it dies, one cut more and then it goes (0x4A1C7F).
  stepPassCamera(view, CORPSE, flat)
  expect(view.camera.x).toBe(1000)
  for (let at = 0; at < 20; at++) stepPassCamera(view, CORPSE, flat)
  expect(view.camera.x).toBe(1287)
})

// The rig: the picture, in three's axes.

const rig = (): { camera: THREE.PerspectiveCamera; chase: ReturnType<typeof createChase> } => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  return { camera, chase: createChase(camera, terrain(() => 0)) }
}
const FIRST: Visited = { ...CORPSE, pig: 4, returns: 0, look: 0, lying: false }
const SECOND: Visited = { ...CORPSE, pig: 5, returns: 0, look: 0, lying: false, body: { x: 5000, y: 160, z: 2000 }, heading: 0 }

test('R3 the rig cuts to each dying pig in turn and backs off from it from the start', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  const flatOut = (pig: Visited): number => Math.hypot(camera.position.x - pig.body.x, -camera.position.z - pig.body.z)
  expect(chase.visit(FIRST, FRAME_SECONDS), 'on the cut').toBe('cut')
  expect(flatOut(FIRST)).toBeCloseTo(1000, 6)
  for (let at = 0; at < 70; at++) chase.visit(FIRST, FRAME_SECONDS)
  // The picture is drawn one step behind: between the last two.
  expect(flatOut(FIRST)).toBeGreaterThan(2200)
  // exe: damage/dying-camera.md — the next corpse of the pass: `SetMode(3, 1)`
  // cuts again, the extra distance 0.
  expect(chase.visit(SECOND, FRAME_SECONDS), 'cut again').toBe('cut')
  expect(flatOut(SECOND)).toBeCloseTo(1000, 6)
  expect(camera.position.y).toBeCloseTo(768, 6)
  expect(chase.visit(SECOND, 0)).toBe('cut')
  for (let at = 0; at < 21; at++) chase.visit(SECOND, FRAME_SECONDS)
  expect(flatOut(SECOND)).toBeGreaterThan(1250)
  expect(flatOut(SECOND)).toBeLessThan(1300)
})

test('#779 a pause that ends over a dying pig cuts once more, as far out as the camera was aiming to stand', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  chase.visit(FIRST, FRAME_SECONDS)
  for (let at = 0; at < 70; at++) chase.visit(FIRST, FRAME_SECONDS)
  // The camera trails what it aims at (the tail's sixth of the way, 0x4BD6A8).
  expect(camera.position.x).toBeLessThan(2350)
  const resumed: Visited = { ...FIRST, returns: 1 }
  // exe: frontend/pause-camera.md, 0x491F61 and 0x49219E — `SetMode(3, 1)`; the
  // extra distance comes back with the camera's place (0x49F7E8) and mode 3's
  // zeroing is jumped over (0x49F872), so the cut 0x4A1B61..0x4A1B7F is 1000 and
  // the 20 a step (0x4A1FAF) of the 70 steps before the pause.
  expect(chase.visit(resumed, FRAME_SECONDS), 'on a cut').toBe('cut')
  expect(camera.position.x).toBeCloseTo(1000 + 70 * 20, 6)
  expect(camera.position.y).toBeCloseTo(768, 6)
  // …once, and the backing off goes on from there.
  let last = camera.position.x
  for (let at = 0; at < 60; at++) {
    expect(chase.visit(resumed, FRAME_SECONDS), `step ${at}`).toBe('backOff')
    expect(camera.position.x, `step ${at}`).toBeGreaterThan(last - 10)
    last = camera.position.x
  }
  expect(last).toBeGreaterThan(3300)
})

test('the rig steps whole exe frames whatever the screen does', { tag: '@nodata' }, () => {
  const run = (pictures: number, delta: number): number => {
    const { camera, chase } = rig()
    chase.visit(FIRST, delta)
    for (let at = 0; at < pictures; at++) chase.visit(FIRST, delta)
    return camera.position.x
  }
  // Two seconds at 25 and at 100 pictures a second.
  expect(run(200, FRAME_SECONDS / 4)).toBeCloseTo(run(50, FRAME_SECONDS), 0)
})

test('back on the pig whose turn it is, the next visit is a cut again', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  for (let at = 0; at < 40; at++) chase.visit(FIRST, FRAME_SECONDS)
  chase.reset()
  chase.visit(FIRST, FRAME_SECONDS)
  expect(camera.position.x).toBeCloseTo(1000, 6)
})

/** Mode 4's look above its subject, what a weapon put away by the clock running
 * out leaves (exe: 0x49FCED; turns/crate-turn-camera.md, 0x494466). */
const HAND = 0xac

test('the look the mode before left is no part of the cut, and fades to 3 above as the camera backs off', { tag: '@nodata' }, () => {
  const view = openPassCamera(CORPSE, flat, HAND)
  const plain = openPassCamera(CORPSE, flat, 0)
  // exe: 0x4A1C7F — the cut aims at the body and never reaches the tail.
  expect(view.pitch).toBe(plain.pitch)
  // exe: 0x4A0DC7..0x4A0DF1, damage/dying-camera.md — 0.333 of what is left a
  // step, truncated: it stops at 3.
  const tilts = Array.from({ length: 13 }, () => {
    stepPassCamera(view, CORPSE, flat)
    return view.tilt
  })
  expect(tilts).toEqual([115, 77, 52, 35, 24, 17, 12, 9, 7, 5, 4, 3, 3])
  // exe: 0x4A0E22..0x4A0E35 — added to the pitch the camera then has.
  const bearing = Math.atan2(view.camera.y - view.look.y, Math.hypot(view.camera.x - view.look.x, view.camera.z - view.look.z))
  expect(4096 - view.pitch).toBeCloseTo((bearing * 4096) / (2 * Math.PI) - 3, -0.5)
})

test('a pause cuts to a dying pig with nothing left of the look above it', { tag: '@nodata' }, () => {
  const view = openPassCamera(CORPSE, flat, HAND)
  for (let at = 0; at < 2; at++) stepPassCamera(view, CORPSE, flat)
  expect(view.tilt, 'some of it is left as the pause comes').toBe(77)
  cutAgain(view, CORPSE, flat)
  // exe: 0x49F78C..0x49F790 with 0x4A4D5E — the look in use becomes what MAP
  // VIEW wanted, none, and leaving it (0x49F7C4..0x49F84E) puts back no look.
  expect(view.tilt).toBe(0)
  // …so the backing off from there looks straight at the body.
  stepPassCamera(view, CORPSE, flat)
  expect(view.tilt).toBe(0)
  const bearing = Math.atan2(view.camera.y - view.look.y, Math.hypot(view.camera.x - view.look.x, view.camera.z - view.look.z))
  expect(4096 - view.pitch).toBeCloseTo((bearing * 4096) / (2 * Math.PI), -0.5)
})

test('the look goes on from one dying pig of the pass to the next', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  const pitch = (): number => Math.asin(camera.getWorldDirection(new THREE.Vector3()).y)
  chase.visit({ ...FIRST, look: HAND }, FRAME_SECONDS)
  // Two steps on the first, so 77 is left (above).
  for (let at = 0; at < 2; at++) chase.visit({ ...FIRST, look: HAND }, FRAME_SECONDS)
  chase.visit({ ...SECOND, look: HAND }, FRAME_SECONDS)
  const fresh = rig()
  fresh.chase.visit({ ...SECOND, look: HAND }, FRAME_SECONDS)
  const freshPitch = (): number => Math.asin(fresh.camera.getWorldDirection(new THREE.Vector3()).y)
  // The cut is the same…
  expect(pitch()).toBeCloseTo(freshPitch(), 6)
  for (const one of [chase, fresh.chase]) for (let at = 0; at < 2; at++) one.visit({ ...SECOND, look: HAND }, FRAME_SECONDS)
  // exe: 0x49F755 — …and mode 3 asked for in mode 3 changes nothing: after one
  // step drawn, 52 of the first pig's against a fresh 115.
  expect(((freshPitch() - pitch()) * 4096) / (2 * Math.PI)).toBeCloseTo(115 - 52, -0.5)
})
