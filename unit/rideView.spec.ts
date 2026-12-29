// PHASE 002 (domain) — the ride round a thrown weapon, camera mode 0x0D: which way
// round it goes, how high it stands and where it looks, where its look starts, the
// piece it starts over on, the map's edge and rising ground (#1837).
// lib/game/rideCamera.ts, carried into the scene by three/chase.ts (`pursue`).
//
// The disasm repo's `weapons/fire/shot-camera-modes.md` § Mode 0x0D; every number
// was read again in the handler, 0x4A3A20. The places marked "the exe's own run"
// are that handler and its entry 0x49F740 run on `tools/xemu.py` with the same
// start, the same shot and the same ground. The circle itself is
// unit/rideCircle.spec.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'
import { PIG, RESTED, UNIT, apart, flatly, hanging, headingTo, ride, riseTo, turned, wantedOf } from './rideRig'
import type { Frame, Place } from './rideRig'

const DEGREE = Math.PI / 180

/** A point at rest 3000 in front of the pig, a third of the way up to the shot
 * that hangs over it. */
const POINT: Place = { x: 0, up: 160, z: 3000 }
const SHOT: Place = { ...POINT, up: 480 }
/** Straight behind that point, as the pig faces. */
const BEHIND: Place = { x: 0, up: 1800, z: -1000 }

const last = (seen: Frame[]): Frame => seen[seen.length - 1]
/** Where the camera stands from its point, less "straight behind the pig", 4096ths:
 * more than none is a larger heading. */
const round = (place: Place, aim: Place, pig = PIG): number => turned(headingTo(aim, place), pig.heading + Math.PI) / UNIT

test.describe('R1 the way round', () => {
  test('the circle starts straight behind the pig and goes 10 of 4096 a frame, to 0x300', { tag: '@nodata' }, () => {
    // A pig that does not face along an axis, and a camera straight behind it.
    const pig = { ...PIG, heading: 0.7 }
    const along = (d: number, up: number): Place => ({ x: Math.sin(0.7) * d, up, z: Math.cos(0.7) * d })
    const seen = ride({
      seat: along(-1000, 1800),
      look: along(3000, 160),
      shotAt: hanging(along(3000, 480)),
      frames: RESTED,
      pig
    })
    // exe: 0x4A3D88 — the first frame lines it up, and each after it takes ten off
    // the exe's yaw, from the pig's facing turned half round (0x49FA72..0x49FA82).
    // The exe's yaw runs against a heading (library/handedness.md).
    for (const frame of [1, 2, 3, 10, 40]) {
      const at = round(wantedOf(seen[frame]), seen[frame].aim, pig)
      expect(Math.abs(at - 10 * frame), `circle frame ${frame}: at ${at.toFixed(1)}`).toBeLessThan(2)
    }
    // exe: 0x4A3D92..0x4A3DEA — held at 0x300 from there.
    expect(Math.abs(round(last(seen).to, last(seen).aim, pig) - 0x300)).toBeLessThan(10)
  })

  test('on the screen: the camera slides to its left, and what is far off goes left', { tag: '@nodata' }, () => {
    const seen = ride({ seat: BEHIND, look: POINT, shotAt: hanging(SHOT), frames: 40 })
    // exe: library/handedness.md — looking along +z, +x is on the right; the exe's
    // yaw goes down, which turns a view to its right.
    const { from, to, heading } = seen[30]
    const right = (to.x - from.x) * Math.cos(heading) - (to.z - from.z) * Math.sin(heading)
    expect(right, 'the camera did not slide to its left').toBeLessThan(-20)
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
    camera.position.set(to.x, to.up, -to.z)
    camera.lookAt(new THREE.Vector3(to.x + Math.sin(heading), to.up, -(to.z + Math.cos(heading))))
    camera.updateMatrixWorld()
    // A landmark dead ahead of the pig, far past the point.
    const landmark = new THREE.Vector3(0, to.up, -12000).project(camera)
    expect(landmark.x, 'the landmark did not go to the left of the picture').toBeLessThan(-0.1)
  })
})

test.describe('R2 its height and its look', () => {
  // exe: 0x4A0900 — it is the pitch WANTED that is held between 824 and 0x100, and
  // the camera's own is then taken all of the way to it (0x4A0942, 0x4A3EC1). So a
  // camera comes to the same height from above and from below.
  const STARTS: { name: string; seat: Place; run: Record<number, Place> }[] = [
    {
      name: 'above',
      seat: { x: 0, up: 4000, z: 1000 },
      // The exe's own run, by frames.
      run: {
        1: { x: 0, up: 3495, z: 294 },
        2: { x: -21, up: 2950, z: -612 },
        6: { x: -217, up: 2349, z: -1401 },
        11: { x: -533, up: 2181, z: -1360 },
        41: { x: -2378, up: 2044, z: -613 },
        151: { x: -3990, up: 2044, z: 1327 }
      }
    },
    {
      name: 'below',
      seat: { x: 0, up: 900, z: -500 },
      run: {
        1: { x: 0, up: 968, z: -469 },
        2: { x: -16, up: 1047, z: -465 },
        6: { x: -172, up: 1332, z: -452 },
        11: { x: -430, up: 1533, z: -464 },
        41: { x: -1960, up: 1703, z: 21 },
        151: { x: -3289, up: 1703, z: 1620 }
      }
    }
  ]
  for (const { name, seat, run } of STARTS) {
    test(`from ${name} it comes to 23.7 degrees over the point, looking 17.6 down`, { tag: '@nodata' }, () => {
      const seen = ride({ seat, look: POINT, shotAt: hanging(SHOT), frames: 151 })
      const { aim, to, pitch } = last(seen)
      // exe: 0x4D9578, 0x4A0E14..0x4A0E35 — 824 where 0x400 is level: 200 of 4096.
      // The tilt of 0x46 is in the pitch, resting up to 3 short (0x4A0DDD).
      expect(Math.abs(pitch / DEGREE + 17.6), 'not looking 17.6 degrees down').toBeLessThan(0.3)
      expect(Math.abs(-riseTo(to, aim) / DEGREE - 23.6), 'not 23.7 degrees over the point').toBeLessThan(0.4)
      for (const [frame, place] of Object.entries(run)) {
        const off = apart(seen[Number(frame) - 1].to, place)
        expect(off, `frame ${frame}: ${off.toFixed(0)} from the exe's place`).toBeLessThan(25)
      }
    })
  }

  test('the point it looks at is under the middle of the picture', { tag: '@nodata' }, () => {
    const seen = ride({ seat: BEHIND, look: POINT, shotAt: hanging(SHOT), frames: RESTED })
    const { aim, to, heading, pitch } = last(seen)
    expect(Math.abs(turned(heading, headingTo(to, aim)))).toBeLessThan(1e-6)
    // exe: 0x49F912, 0x4A0DC7..0x4A0E35 — the mode's 0x46, 3 short of it at rest.
    expect((pitch - riseTo(to, aim)) / UNIT).toBeCloseTo(67, 3)
  })

  test('the same whatever the screen draws at', { tag: '@nodata' }, () => {
    const setup = { seat: { x: 2500, up: 1200, z: 2500 }, look: POINT, shotAt: (f: number) => ({ x: 0, up: 480, z: 3000 + f * 60 }), frames: 40 }
    const once = ride(setup)
    const often = ride({ ...setup, pictures: 4 })
    for (const [i, frame] of once.entries()) expect(apart(frame.to, often[i].to), `frame ${i + 1}`).toBeLessThan(1)
  })
})

test.describe('R3 where its look starts', () => {
  test('the look starts where the view before it looked, and trails to the shot from there', { tag: '@nodata' }, () => {
    // The view before looked at a place well off to the side of the shot.
    const seen = ride({
      seat: { x: 0, up: 1500, z: -3000 },
      look: { x: 1500, up: 160, z: 0 },
      shotAt: (frame) => ({ x: 0, up: 600 + frame * 40, z: 1000 + frame * 200 }),
      frames: 20
    })
    // exe: 0x49F912..0x49FAF4 — the entry writes no look point, nor does handing the
    // camera a projectile (0x49ECB4..0x49ECE1); 0x4A3BDE — a third of the way a frame.
    for (const [i, { aim, to, heading }] of seen.entries())
      expect(Math.abs(turned(heading, headingTo(to, aim))), `frame ${i + 1}: not looking at the trailing point`).toBeLessThan(1e-6)
    expect(seen[0].aim.x, 'the point is on the shot at once').toBeCloseTo(1000, 6)
  })

  test('with a weapon in hand that is the pig', { tag: '@nodata' }, () => {
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
    const chase = createChase(camera, terrain(() => 0))
    const stance = { ...PIG, x: 700, swimming: false }
    chase.follow(stance, stance.y, 0, null, 'lob')
    // The shot straight off to the pig's side, 6000 away.
    chase.pursue({ x: 6700, y: -600, z: 0 }, stance, 1, FRAME_SECONDS)
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const { x, z } = camera.position
    // exe: 0x4A2391, 0x4A3BDE — a third of the way from the pig to the shot.
    const wanted = Math.atan2(2700 - x, 0 + z)
    expect(Math.abs(turned(Math.atan2(forward.x, -forward.z), wanted))).toBeLessThan(1e-6)
  })
})

test('R4 a piece it goes on with starts the ride over: behind the pig, then round again', { tag: '@nodata' }, () => {
  const burst = 121
  const setup = { seat: BEHIND, look: POINT, shotAt: hanging(SHOT), frames: burst + RESTED }
  const seen = ride({ ...setup, pieceFrom: burst })
  const at = seen.map(({ to, aim }) => round(to, aim))
  expect(Math.abs(at[burst - 2] - 0x300), 'the first ride had not gone round').toBeLessThan(10)
  // exe: 0x432BDA, 0x49F753..0x49F7A5 — mode 0x0B asked for in mode 0x0D is a new
  // entry: the line-up again (0x49F798)…
  const after = at.slice(burst - 1)
  expect(Math.min(...after), 'it did not come back behind the pig').toBeLessThan(0x80)
  // …and the whole of the circle's turn after it.
  expect(Math.abs(after[after.length - 1] - 0x300), 'it did not go round again').toBeLessThan(10)
  // The same shot goes on with the ride it has.
  const same = ride(setup).slice(burst - 1)
  expect(Math.min(...same.map(({ to, aim }) => round(to, aim)))).toBeGreaterThan(0x2f0)
})

test.describe('R5 the edge of the map', () => {
  // exe: 0x49F77A, 0x49F783, 0x4A3E21..0x4A3E5E — the place is held within 12288 in
  // x and in z. The points are 9000 from the pig, so the circle is 6000, and its end
  // is over the edge.
  test('in x', { tag: '@nodata' }, () => {
    const point: Place = { x: -9000, up: 160, z: 0 }
    const seen = ride({
      seat: { x: -9000, up: 1500, z: -3000 },
      look: point,
      shotAt: hanging({ ...point, up: 480 }),
      frames: RESTED
    })
    const { to, aim } = last(seen)
    expect(Math.abs(to.x + 12288), `x ${to.x.toFixed(0)}`).toBeLessThan(40)
    // Only that axis: in z it is where the circle has it.
    expect(Math.abs(to.z - (aim.z - 6000 * Math.cos(0x300 * UNIT))), `z ${to.z.toFixed(0)}`).toBeLessThan(40)
  })

  test('in z', { tag: '@nodata' }, () => {
    const pig = { ...PIG, heading: Math.PI / 2 }
    const point: Place = { x: 0, up: 160, z: 9000 }
    const seen = ride({
      seat: { x: -3000, up: 1500, z: 9000 },
      look: point,
      shotAt: hanging({ ...point, up: 480 }),
      frames: RESTED,
      pig
    })
    const { to, aim } = last(seen)
    expect(Math.abs(to.z - 12288), `z ${to.z.toFixed(0)}`).toBeLessThan(40)
    expect(Math.abs(to.x - (aim.x - 6000 * Math.cos(0x300 * UNIT))), `x ${to.x.toFixed(0)}`).toBeLessThan(40)
  })
})

test('R6 it climbs over ground that rises between the point and the camera', { tag: '@nodata' }, () => {
  // A ridge 1200 high across the way, its foot 1024 wide; the ground is flat under
  // the point and under the camera.
  const ridge = (_: number, z: number): number => Math.max(0, 1200 * (1 - Math.abs(z - 2048) / 512))
  const setup = { seat: BEHIND, look: POINT, shotAt: hanging(SHOT), frames: 151 }
  const seen = ride({ ...setup, ground: ridge })
  // exe: 0x4A0030 — sampled at eight steps back from the point, the steepest look
  // down past what rises; 0x4A0900 — the view is taken to it. The exe's own run.
  const run: Record<number, Place> = {
    2: { x: -20, up: 2298, z: -670 },
    6: { x: -200, up: 2952, z: -750 },
    11: { x: -500, up: 3391, z: -940 },
    21: { x: -1163, up: 3660, z: -1096 },
    41: { x: -2457, up: 3055, z: -747 },
    151: { x: -3990, up: 2367, z: 1332 }
  }
  for (const [frame, place] of Object.entries(run)) {
    const off = apart(seen[Number(frame) - 1].to, place)
    expect(off, `frame ${frame}: ${off.toFixed(0)} from the exe's place`).toBeLessThan(40)
  }
  const flat = ride(setup)
  expect(seen[20].to.up - flat[20].to.up, 'the ridge did not raise it').toBeGreaterThan(1000)
  expect(flatly(seen[20].to, POINT), 'the camera stands on the ridge').toBeGreaterThan(1500)
})
