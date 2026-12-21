// PHASE 002 (domain) — the shot cameras make only the exe's moves: mode 1
// never moves, however close its subject comes, and mode 0x0D rides at the
// separation it locked at, with nothing added. three/chase.ts (`watch`,
// `pursue`).
//
// Every rule asserted is the disasm repo's `weapons/fire/shot-camera-modes.md`:
// § MODE 1 DOES NOT MOVE THE CAMERA (the handler 0x4a11e0 writes no position;
// the camera code has no collision query), and § Mode 0x0D, phase two (the
// radius is the separation it had when it got behind the flight, clamped
// between that and 10000 at 0x4a3d65, and the camera is put at the subject
// plus that radius at 0x4a3e09). The rig is driven headless: a camera, a flat
// map, `seat` to stand the camera somewhere, then one exe frame at a time.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** The rig's own space is three's: x through, y and z negated. */
const rigOf = (p: { x: number; y: number; z: number }): THREE.Vector3 => new THREE.Vector3(p.x, -p.y, -p.z)

const rig = (): { camera: THREE.PerspectiveCamera; chase: ReturnType<typeof createChase> } => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  return { camera, chase: createChase(camera, terrain(() => 0)) }
}

test('R2: mode 1 does not move the camera when its subject flies at the lens', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  // Where the view before it left the camera: 500 over flat ground, game
  // space (Y-down).
  const eye = { x: 0, y: -500, z: 0 }
  chase.seat(eye, { x: 0, y: -500, z: 3000 }, null)
  const stood = rigOf(eye)
  // The test's subject: a body flying straight at the camera at its own
  // height, passing 100 to one side of the lens — well inside the 640 the
  // remake used to rise by. The path is this spec's input, not a rule.
  for (let frame = 0; frame <= 60; frame++) {
    const subject = { x: 100, y: -500, z: 3000 - frame * 100 }
    chase.watch(subject, FRAME_SECONDS)
    // exe: weapons/fire/shot-camera-modes.md, 0x4a11e0 — mode 1 writes no
    // position, and the camera code has no collision query: the camera stands
    // where the last mode left it…
    expect(camera.position.distanceTo(stood), `frame ${frame}: the camera moved`).toBeLessThan(1e-6)
    // …0x4a12f6, 0x4a1310 — and turns along the line to the subject.
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const to = rigOf(subject).sub(camera.position).normalize()
    expect(forward.angleTo(to), `frame ${frame}: the camera is not on the subject`).toBeLessThan(1e-6)
  }
})

test('R3: mode 0x0D rides a grenade at the separation it locked at, with nothing added', { tag: '@nodata' }, () => {
  const { camera, chase } = rig()
  // The test's flight: level along game +z (heading 0) at 20 a frame, 400 up.
  // The camera is stood 1500 straight behind it, so it is lined up on the
  // first frame and locks there. The path is this spec's input.
  const flight = (frame: number): { x: number; y: number; z: number } => ({ x: 0, y: -400, z: frame * 20 })
  chase.seat({ x: 0, y: -1200, z: -1500 }, flight(0), null)
  chase.pursue(flight(0), 0, null)
  const flatFrom = (frame: number): number => {
    const at = flight(frame)
    return Math.hypot(camera.position.x - at.x, -camera.position.z - at.z)
  }
  // exe: weapons/fire/shot-camera-modes.md § Mode 0x0D — lined up, it stamps
  // the separation it has at that moment (0x44E850 into [cam+0x7A])…
  const locked = flatFrom(0)
  expect(locked, 'locked 1500 behind the flight').toBeCloseTo(1500, 6)
  for (let frame = 1; frame <= 100; frame++) {
    chase.pursue(flight(frame), 0, FRAME_SECONDS)
    // …0x4a3d65 — the radius is two thirds of the separation, held to no less
    // than the stamp and no more than 10000; a flight this slow never takes
    // two thirds past the stamp, so the radius is the stamp, and 0x4a3e09
    // stands the camera that far from the subject on the flat. No quarter is
    // added.
    expect(flatFrom(frame), `frame ${frame}: the ride is not at the locked separation`).toBeCloseTo(locked, 6)
  }
})
