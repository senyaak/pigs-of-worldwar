// PHASE 002 (domain) — the ride round a thrown weapon, camera mode 0x0D: it
// lines up with the way the THROWING PIG faces, circles the point it looks at,
// and its circle widens as the shot leaves the pig. three/chase.ts (`pursue`).
//
// Every rule asserted, but the height over the point (marked `[gap]`), is the
// disasm repo's `weapons/fire/shot-camera-modes.md` § Mode 0x0D and § …and the
// AIM POINT; how the camera closes on the place it wants is
// `frontend/pause-camera.md` § What every mode gets. The rig is driven
// headless: a camera, a flat map, `seat` to stand the camera somewhere, then
// one exe frame at a time, with the exe's point carried beside it.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

/** A place over the ground: x and z the game's, `up` its height. */
interface Place {
  x: number
  up: number
  z: number
}

/** The ground is at 0 where the pig stands, and it stands on it at the origin,
 * facing game +z. The middle of its box, which is its body's place, is 160 over
 * its feet (exe: movement/collision-box.md, 0x479860). */
const PIG = { x: 0, y: 0, z: 0, heading: 0 }
const MIDDLE: Place = { x: 0, up: 160, z: 0 }

const gameOf = (p: Place): { x: number; y: number; z: number } => ({ x: p.x, y: -p.up, z: p.z })
const apart = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.up - b.up, a.z - b.z)
const flatly = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.z - b.z)
/** How far `a` is from the bearing `b`, radians, the short way. */
const between = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

const UNIT = (2 * Math.PI) / 4096

interface Frame {
  /** The exe's point after this frame. */
  aim: Place
  /** Where the camera stood before the frame, and after it. */
  from: Place
  to: Place
}

/** Ride a shot for `frames` exe frames, the camera stood at `seat` first and
 * looking at the shot, over ground at 0 unless told otherwise. */
const ride = (
  seat: Place,
  shotAt: (frame: number) => Place,
  frames: number,
  ground: (x: number, z: number) => number = () => 0
): Frame[] => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(ground))
  const stands = (): Place => ({ x: camera.position.x, up: camera.position.y, z: -camera.position.z })
  const pursue = (frame: number, delta: number | null): void => {
    chase.pursue(gameOf(shotAt(frame)), PIG, delta)
  }
  chase.seat(gameOf(seat), gameOf(shotAt(0)), null)
  // The mode is entered where the camera stands, its point on the shot.
  pursue(0, null)
  const aim = { ...shotAt(0) }
  const seen: Frame[] = []
  for (let frame = 1; frame <= frames; frame++) {
    const from = stands()
    pursue(frame, FRAME_SECONDS)
    const shot = shotAt(frame)
    // exe: weapons/fire/shot-camera-modes.md, 0x4a3bf0, 0x4a3c17 — the point's x
    // and z a third of the way to the shot a frame…
    aim.x += (shot.x - aim.x) / 3
    aim.z += (shot.z - aim.z) / 3
    // …0x4a3b69, 0x4a3ba8, 0x4a3bc2 — its height a sixth of the way to a third
    // of the way up to the shot from the ground under it.
    const under = ground(shot.x, shot.z)
    aim.up += (under + (shot.up - under) / 3 - aim.up) / 6
    seen.push({ aim: { ...aim }, from, to: stands() })
  }
  return seen
}

/**
 * Where the frame wanted the camera, told from how far the camera went.
 *
 * exe: frontend/pause-camera.md § What every mode gets, 0x4A0C54..0x4A0D6C — in
 * mode 0x0D the camera closes 0.333 of the gap a frame in x and z ([0x4BD698])
 * and 0.2 of it in height ([0x4BD6A0]).
 */
const wantedOf = ({ from, to }: Frame): Place => ({
  x: from.x + (to.x - from.x) / 0.333,
  up: from.up + (to.up - from.up) / 0.2,
  z: from.z + (to.z - from.z) / 0.333
})

/** A shot hanging in the air: its point comes to rest under it. */
const hanging = (at: Place) => (): Place => at

/** Long enough for the turn's 0x300 at 10 a frame, 77 frames, and the camera's
 * coming to rest after it. */
const RESTED = 160
/** exe: frontend/pause-camera.md, 0x4A0C6D — within 20 of its place the camera
 * is left where it is. */
const STILL = 20

test('R1: the camera lines up behind the way the throwing pig faces, not the way the flight goes', { tag: '@nodata' }, () => {
  // The shot creeps along game −x, a quarter turn off the way the pig faces, and
  // the camera starts 60° round from behind the pig, on the side away from
  // "behind the flight": the way to that never passes behind the pig.
  const start: Place = { x: 0, up: 600, z: 3000 }
  const round = Math.PI - Math.PI / 3
  const seat = { x: start.x + 1500 * Math.sin(round), up: 1200, z: start.z + 1500 * Math.cos(round) }
  const seen = ride(seat, (frame) => ({ ...start, x: -frame }), 60)
  const behind = PIG.heading + Math.PI
  const off = seen.map(({ aim, to }) => between(Math.atan2(to.x - aim.x, to.z - aim.z), behind))
  // exe: weapons/fire/shot-camera-modes.md § Mode 0x0D, 0x4A3C40,
  // 0x4A3CEC..0x4A3D3A — turned about its point to the acting pig's facing, and
  // lined up within 0x10 of 4096.
  expect(Math.min(...off) / UNIT, 'never lined up behind the pig, 4096ths').toBeLessThanOrEqual(0x10)
})

test('R2: lined up, it circles the point it looks at', { tag: '@nodata' }, () => {
  // A shot going off at 120 a frame and climbing at 60, from a camera 1500
  // straight behind it: lined up at once, and the point falls well behind the
  // shot, on the flat and in height.
  const shotAt = (frame: number): Place => ({ x: 0, up: 1000 + frame * 60, z: 200 + frame * 120 })
  const seat = { x: 0, up: 1000, z: -1300 }
  const seen = ride(seat, shotAt, 60)
  for (const [i, frame] of seen.entries()) {
    const wanted = wantedOf(frame)
    // exe: weapons/fire/shot-camera-modes.md, 0x4A3E04, 0x4A3E09 — the place is
    // the circle's about the point; 0x4A3CD8, 0x4A3D53 — its radius two thirds
    // of the pig's distance from the point, no less than the 1500 it lined up at.
    const radius = Math.max(1500, (apart(MIDDLE, frame.aim) * 2) / 3)
    expect(flatly(wanted, frame.aim) / radius, `frame ${i + 1}: off the circle about the point`).toBeCloseTo(1, 2)
  }
  const last = seen[seen.length - 1]
  expect((apart(MIDDLE, last.aim) * 2) / 3, 'the shot went far enough to widen the circle').toBeGreaterThan(3000)
})

test('R2: its height is over the point it looks at', { tag: '@nodata' }, () => {
  const shot: Place = { x: 0, up: 3000, z: 1500 }
  const seen = ride({ x: 0, up: 3000, z: -500 }, hanging(shot), RESTED)
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md § Mode 0x0D, 0x4A3ED1 — it looks at
  // the POINT, which hangs a third of the way up to the shot: 1000 and not 3000.
  // [gap] How high over it is the remake's, 17.6° always
  // (senyaak/pigs-of-worldwar#1837, R2).
  const rise = flatly(to, aim) * Math.tan((0x400 - 824) * UNIT)
  expect(Math.abs(to.up - (1000 + rise)), 'not at its height over the point').toBeLessThanOrEqual(STILL)
})

test('R2: the point hangs over the ground under the shot, wherever that is on the map', { tag: '@nodata' }, () => {
  // Ground at 1200 on the half of the map the shot hangs over, at 0 on the other.
  const shot: Place = { x: 0, up: 1800, z: 6000 }
  const seen = ride({ x: 0, up: 1800, z: 4000 }, hanging(shot), RESTED, (_, z) => (z > 3000 ? 1200 : 0))
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md § …and the AIM POINT, 0x4a3b69,
  // 0x4a3ba8 — a third of the way up from the ground under the shot: 1400.
  expect(aim.up).toBeCloseTo(1400, 0)
  // [gap] the remake's height over the point, as above (#1837).
  const rise = flatly(to, aim) * Math.tan((0x400 - 824) * UNIT)
  expect(Math.abs(to.up - (aim.up + rise)), 'not at its height over the point').toBeLessThanOrEqual(STILL)
})

test('R3: the circle is two thirds of the pig\'s distance from the point: 9000 off, 6000', { tag: '@nodata' }, () => {
  // The point comes to rest at the pig's own middle height, 9000 down the field.
  const seen = ride({ x: 0, up: 1000, z: 7500 }, hanging({ x: 0, up: 480, z: 9000 }), RESTED)
  const { aim, to } = seen[seen.length - 1]
  expect(apart(MIDDLE, aim), 'the point is 9000 from the pig').toBeCloseTo(9000, 0)
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3CCB, 0x4A3CD8 — two thirds of
  // 9000, over the 1500 it lined up at.
  expect(Math.abs(flatly(to, aim) - 6000), 'the circle is not 6000').toBeLessThanOrEqual(STILL)
})

test('R3: the pig\'s distance is in space, its height included', { tag: '@nodata' }, () => {
  // 7200 along the ground and 5400 up from the pig's middle: 9000 in space.
  const up = 3 * (MIDDLE.up + 5400)
  const seen = ride({ x: 0, up, z: 5700 }, hanging({ x: 0, up, z: 7200 }), RESTED)
  const { aim, to } = seen[seen.length - 1]
  expect(apart(MIDDLE, aim), 'the point is 9000 from the pig').toBeCloseTo(9000, 0)
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3CCB (0x44E850, height in it) —
  // laid out flat at 0x4A3E04.
  expect(Math.abs(flatly(to, aim) - 6000), 'the circle is not 6000').toBeLessThanOrEqual(STILL)
})

test('R4: never nearer than the distance it lined up at', { tag: '@nodata' }, () => {
  // The point 1500 from the pig, so two thirds are 1000; lined up 2000 off, of
  // which 1200 are height.
  const shot: Place = { x: 0, up: 480, z: 1500 }
  const seen = ride({ x: 0, up: 480 + 1200, z: -100 }, hanging(shot), RESTED)
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3D53, 0x4A3D65 — the stamp, a
  // distance in space.
  expect(Math.abs(flatly(to, aim) - 2000), 'the circle is not the distance it lined up at').toBeLessThanOrEqual(STILL)
})

test('R4: never wider than 10000', { tag: '@nodata' }, () => {
  const seen = ride({ x: 0, up: 1000, z: 16500 }, hanging({ x: 0, up: 480, z: 18000 }), RESTED)
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3D71 — two thirds of 18000 are
  // 12000, held to 0x2710.
  expect(Math.abs(flatly(to, aim) - 10000), 'the circle is not 10000').toBeLessThanOrEqual(STILL)
})

test('it closes on its place a third a frame on the flat and a fifth in height, and stops 20 short', { tag: '@nodata' }, () => {
  // The camera starts 3000 over its place, straight behind.
  const shot: Place = { x: 0, up: 480, z: 1500 }
  const seen = ride({ x: 0, up: 3480, z: 1500 - 4000 }, hanging(shot), RESTED)
  // 5000 in space at the line-up, the radius of the whole ride. [gap] its height
  // the remake's 17.6° over the point (#1837); the fifth it is closed by is the
  // exe's.
  const rise = 5000 * Math.tan((0x400 - 824) * UNIT)
  for (const [i, frame] of seen.slice(0, 30).entries()) {
    const wanted = wantedOf(frame)
    // exe: frontend/pause-camera.md § What every mode gets, 0x4A0C54..0x4A0D6C —
    // the shares `wantedOf` undoes; the place they lead to is the ride's.
    expect(Math.abs(flatly(wanted, frame.aim) - 5000), `frame ${i + 1}: on the flat`).toBeLessThan(1)
    expect(Math.abs(wanted.up - (frame.aim.up + rise)), `frame ${i + 1}: in height`).toBeLessThan(1)
  }
  // exe: 0x4A0C6D — at the turn's end it is left standing, near its place and
  // not on it.
  const last = seen[seen.length - 1]
  expect(last.to, 'the camera still creeps').toEqual(last.from)
})
