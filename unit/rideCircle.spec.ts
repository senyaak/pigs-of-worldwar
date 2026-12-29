// PHASE 002 (domain) — the ride round a thrown weapon, camera mode 0x0D: it
// lines up with the way the THROWING PIG faces, circles the point it looks at,
// and its circle widens as the shot leaves the pig. lib/game/rideCamera.ts.
//
// Every rule asserted is the disasm repo's `weapons/fire/shot-camera-modes.md`
// § Mode 0x0D and § …and the AIM POINT; how the camera closes on the place it
// wants is `frontend/pause-camera.md` § What every mode gets. The rig is
// unit/rideRig.ts; the way round, the height, the start and the limits are
// unit/rideView.spec.ts.

import { test, expect } from '@playwright/test'

import { PIG, RESTED, UNIT, apart, flatly, hanging, headingTo, ride, turned, wantedOf } from './rideRig'
import type { Place } from './rideRig'

/** The middle of the pig's box, which is its body's place, is 160 over its feet
 * (exe: movement/collision-box.md, 0x479860). */
const MIDDLE: Place = { x: 0, up: 160, z: 0 }

/** exe: frontend/pause-camera.md, 0x4A0C6D — within 20 of its place the camera
 * is left where it is. Its height is short by as much, and its elevation by that. */
const STILL = 20
const RESTS = 2 * STILL

/** How far the frame wanted the camera from the point, in space. The place on the
 * circle is taken at the height the camera has and then swung about the point
 * (0x4A3E04..0x4A3E9C, 0x4A3EC1), which leaves this as it was. */
const reachOf = (radius: number, from: Place, aim: Place): number => Math.hypot(radius, from.up - aim.up)

test('R1: the camera lines up behind the way the throwing pig faces, not the way the flight goes', { tag: '@nodata' }, () => {
  // The shot creeps along game −x, a quarter turn off the way the pig faces, and
  // the camera starts 60° round from behind the pig, on the side away from
  // "behind the flight": the way to that never passes behind the pig.
  const start: Place = { x: 0, up: 600, z: 3000 }
  const round = Math.PI - Math.PI / 3
  const seat = { x: start.x + 1500 * Math.sin(round), up: 1200, z: start.z + 1500 * Math.cos(round) }
  const seen = ride({ seat, shotAt: (frame) => ({ ...start, x: -frame }), frames: 60 })
  const behind = PIG.heading + Math.PI
  const off = seen.map(({ aim, to }) => Math.abs(turned(headingTo(aim, to), behind)))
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
  const seen = ride({ seat, shotAt, frames: 60 })
  // The first frame lines it up and stamps the distance it has.
  const kept = apart(seat, seen[0].aim)
  for (const [i, frame] of seen.entries()) {
    if (i === 0) continue
    const wanted = wantedOf(frame)
    // exe: weapons/fire/shot-camera-modes.md, 0x4A3E04, 0x4A3E09 — the place is
    // the circle's about the point; 0x4A3CD8, 0x4A3D53 — its radius two thirds
    // of the pig's distance from the point, no less than the distance it lined up at.
    const radius = Math.max(kept, (apart(MIDDLE, frame.aim) * 2) / 3)
    expect(apart(wanted, frame.aim) / reachOf(radius, frame.from, frame.aim), `frame ${i + 1}: off the circle about the point`).toBeCloseTo(1, 2)
  }
  const last = seen[seen.length - 1]
  expect((apart(MIDDLE, last.aim) * 2) / 3, 'the shot went far enough to widen the circle').toBeGreaterThan(3000)
})

test('R2: the point hangs over the ground under the shot, wherever that is on the map', { tag: '@nodata' }, () => {
  // Ground at 1200 on the half of the map the shot hangs over, at 0 on the other.
  const shot: Place = { x: 0, up: 1800, z: 6000 }
  const seen = ride({
    seat: { x: 0, up: 1800, z: 4000 },
    shotAt: hanging(shot),
    frames: RESTED,
    ground: (_, z) => (z > 3000 ? 1200 : 0)
  })
  const { aim, to, pitch } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md § …and the AIM POINT, 0x4a3b69,
  // 0x4a3ba8 — a third of the way up from the ground under the shot: 1400.
  expect(aim.up).toBeCloseTo(1400, 0)
  // exe: 0x4A3ED1 — and that is what it looks at, 67..70 of 4096 above it
  // (0x49F912, 0x4A0DDD).
  const above = pitch - Math.atan2(aim.up - to.up, flatly(to, aim))
  expect(Math.abs(above / UNIT - 68.5), 'it does not look at its point').toBeLessThan(2)
})

test('R3: the circle is two thirds of the pig\'s distance from the point: 9000 off, 6000', { tag: '@nodata' }, () => {
  // The point comes to rest at the pig's own middle height, 9000 down the field.
  const seen = ride({ seat: { x: 0, up: 1000, z: 7500 }, shotAt: hanging({ x: 0, up: 480, z: 9000 }), frames: RESTED })
  const { aim, to } = seen[seen.length - 1]
  expect(apart(MIDDLE, aim), 'the point is 9000 from the pig').toBeCloseTo(9000, 0)
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3CCB, 0x4A3CD8 — two thirds of
  // 9000, over the 1500 it lined up at.
  expect(Math.abs(flatly(to, aim) - 6000), 'the circle is not 6000').toBeLessThanOrEqual(STILL)
})

test('R3: the pig\'s distance is in space, its height included', { tag: '@nodata' }, () => {
  // 7200 along the ground and 5400 up from the pig's middle: 9000 in space.
  const up = 3 * (MIDDLE.up + 5400)
  const seen = ride({ seat: { x: 0, up, z: 5700 }, shotAt: hanging({ x: 0, up, z: 7200 }), frames: RESTED })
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
  const point: Place = { x: 0, up: 160, z: 1500 }
  const seen = ride({ seat: { x: 0, up: 160 + 1200, z: -100 }, look: point, shotAt: hanging(shot), frames: RESTED })
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3D53, 0x4A3D65 — the stamp, a
  // distance in space.
  expect(Math.abs(flatly(to, aim) - 2000), 'the circle is not the distance it lined up at').toBeLessThanOrEqual(RESTS)
})

test('R4: never wider than 10000', { tag: '@nodata' }, () => {
  // The point 18000 from the pig, most of it height: the circle stays on the map.
  const point: Place = { x: 0, up: 160 + 15588, z: 9000 }
  const seen = ride({
    seat: { ...point, up: point.up + 1000, z: 7500 },
    look: point,
    shotAt: hanging({ ...point, up: point.up * 3 }),
    frames: RESTED
  })
  const { aim, to } = seen[seen.length - 1]
  // exe: weapons/fire/shot-camera-modes.md, 0x4A3D71 — two thirds of 18000 are
  // 12000, held to 0x2710.
  expect(Math.abs(flatly(to, aim) - 10000), 'the circle is not 10000').toBeLessThanOrEqual(RESTS)
})

test('it closes on its place a third a frame on the flat and a fifth in height, and stops 20 short', { tag: '@nodata' }, () => {
  // The camera starts high over its place, straight behind; the point is at rest.
  const point: Place = { x: 0, up: 160, z: 1500 }
  const seat: Place = { x: 0, up: 3160, z: 1500 - 4000 }
  const seen = ride({ seat, look: point, shotAt: hanging({ ...point, up: 480 }), frames: RESTED })
  // 5000 in space at the line-up, the radius of the whole ride.
  for (const [i, frame] of seen.slice(1, 30).entries()) {
    // exe: frontend/pause-camera.md § What every mode gets, 0x4A0C54..0x4A0D6C —
    // the shares `wantedOf` undoes; the place they lead to is the ride's.
    const off = apart(wantedOf(frame), frame.aim) - reachOf(5000, frame.from, frame.aim)
    expect(Math.abs(off), `frame ${i + 2}: not its share of the way`).toBeLessThan(1)
  }
  // exe: 0x4A0C6D — at the turn's end it is left standing, near its place and
  // not on it.
  const last = seen[seen.length - 1]
  expect(last.to, 'the camera still creeps').toEqual(last.from)
})
