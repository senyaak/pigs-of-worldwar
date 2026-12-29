// PHASE 002 (domain) — the flight camera's aim point is the exe's alone, and
// a steep flight climbs out of the top of the frame. three/chase.ts
// (`pursue`, `AIM_CHASE`, `AIM_RISE`, `AIM_LIFT`).
//
// Every rule asserted is the disasm repo's `weapons/fire/shot-camera-modes.md`
// § …and the AIM POINT: mode 0x0D never looks at the flight; it keeps an aim
// point of its own, moved each frame a third of the way to the flight on the
// flat (0x4a3bf0, 0x4a3c17) and a sixth of the way (0x4a3bc2) toward a height
// a third of the way up from the ground under the flight (0x4a3b69, 0x4a3ba8),
// and hands that to the camera as what it looks at (0x4a3ed1). Nothing in the
// mode bounds the aim point vertically (§ Mode 0x0D: its only vertical limits
// are the elevation spring's and the map's ±12288). The rig is driven
// headless: a camera, a flat map, `seat` to put the camera behind the
// launcher, then `pursue` one exe frame at a time.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** The ground everywhere, up-positive: not zero, so "a third of the way up
 * from the GROUND" is told apart from a third of the flight's height. */
const GROUND = 400
/** Where the shot leaves the barrel, game space (Y-down), 600 over the ground. */
const MUZZLE = { x: 0, y: -(GROUND + 600), z: 0 }
/** The test's flight: the bazooka's 500 a frame at full charge
 * (docs/facts/weapons/grenade-launcher.md, `weapons/fire/fire-table-sized.md`)
 * fired 70° up along game +z. The path is this spec's input, not a rule
 * under test. */
const SPEED = 500
const CLIMB = (70 * Math.PI) / 180
/** The pig that fired it, its feet on the ground, facing the way it flies.
 * Heading 0 is game +z, so the camera stood behind it is at game −z. */
const PIG = { x: 0, y: -GROUND, z: 0, heading: 0 }
const FRAMES = 30

const flightAt = (frame: number): { x: number; y: number; z: number } => ({
  x: MUZZLE.x,
  y: MUZZLE.y - frame * SPEED * Math.sin(CLIMB),
  z: MUZZLE.z + frame * SPEED * Math.cos(CLIMB)
})

/** The rig's own space is three's: x through, y and z negated. */
const rigOf = (p: { x: number; y: number; z: number }): THREE.Vector3 => new THREE.Vector3(p.x, -p.y, -p.z)

interface Frame {
  /** Radians between where the lens points and the exe's aim point. */
  offAim: number
  /** The flight's height on the screen, as a fraction of the half-height from
   * the centre: 1 is the top edge, more than 1 is above the frame. */
  onScreen: number
}

/** Fly the shot `FRAMES` exe frames, carrying the exe's aim point alongside
 * the rig, and read each frame's camera against it. */
const fly = (): Frame[] => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(() => GROUND))
  // Stood 1500 behind the launcher and 800 above it, looking at the muzzle:
  // where the throw's own view leaves the camera, which mode 0x0D is entered
  // from without moving it (0x49f912).
  chase.seat({ x: 0, y: MUZZLE.y - 800, z: -1500 }, MUZZLE, null)
  // The entry frame seeds the aim point on the subject (0x49fcfe) and steps
  // nothing.
  chase.pursue(flightAt(0), PIG, null)
  const aim = rigOf(flightAt(0))
  const frames: Frame[] = []
  const half = Math.tan((camera.fov * Math.PI) / 360)
  for (let frame = 1; frame <= FRAMES; frame++) {
    const shot = flightAt(frame)
    chase.pursue(shot, PIG, FRAME_SECONDS)
    const eye = rigOf(shot)
    // exe: weapons/fire/shot-camera-modes.md, 0x4a3bf0, 0x4a3c17 — x and z a
    // third of the way to the flight a frame…
    aim.x += (eye.x - aim.x) / 3
    aim.z += (eye.z - aim.z) / 3
    // …0x4a3b69, 0x4a3ba8, 0x4a3bc2 — the height a sixth of the way toward a
    // third of the way up from the ground under the flight, and no bound.
    aim.y += (GROUND + (eye.y - GROUND) / 3 - aim.y) / 6
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const toAim = aim.clone().sub(camera.position).normalize()
    const local = eye.clone().applyMatrix4(camera.matrixWorldInverse)
    frames.push({ offAim: forward.angleTo(toAim), onScreen: local.y / -local.z / half })
  }
  return frames
}

test('R1: a steep flight is looked at through the exe\'s aim point alone, a third on the flat and a sixth toward a third of its height', { tag: '@nodata' }, () => {
  const frames = fly()
  // exe: weapons/fire/shot-camera-modes.md, 0x4a3ed1 — the camera looks at
  // the aim point and nothing else, every frame of the climb: no remake rule
  // lifts it.
  for (const [i, frame] of frames.entries()) {
    expect(frame.offAim, `frame ${i + 1}: the lens is off the exe's aim point`).toBeLessThan(1e-6)
  }
})

test('R1: the climb leaves the top of the frame, nothing holds it inside the middle', { tag: '@nodata' }, () => {
  const frames = fly()
  const highest = Math.max(...frames.map((frame) => frame.onScreen))
  // exe: weapons/fire/shot-camera-modes.md § Mode 0x0D — the aim point has no
  // vertical bound, so the flight goes past the top edge (1) and is not held
  // to the middle 60% (0.6) a remake rule used to keep it in.
  expect(highest, 'the flight never left the top of the frame').toBeGreaterThan(1)
})
