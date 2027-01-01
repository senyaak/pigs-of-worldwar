// THE RIDE ROUND A THROWN WEAPON, camera mode 0x0D: what every shot that asks
// for the flight view is watched from (lib/game/shotCamera.ts says which).
//
// `weapons/fire/shot-camera-modes.md` § Mode 0x0D and § …and the AIM POINT in
// the disasm repo; the handler is 0x4A3A20, its entry the arm 0x49F912. Play
// named it before it was read: "камера там ещё будто едет по кругу вокруг".
//
// **It looks at a POINT OF ITS OWN and never at the shot.** The point starts
// where the view before looked (the arm does not write it, and neither does
// handing the camera a projectile, 0x49ECB4..0x49ECE1), and trails the shot: a
// third of the way a frame on the flat, a sixth in height, toward a height only
// a third of the way up from the ground under the shot. So a high lob climbs out
// of the top of the picture while the camera pans up behind it.
//
// **First the LINE-UP.** The camera wants the place it would have if it were
// turned about the point until it looked the way the ACTING PIG faces, whatever
// way the shot is going. Within 0x10 of 4096 of that it is lined up, and the
// distance it has from the point is kept.
//
// **Then the CIRCLE** about the point, from straight behind the pig: ten of 4096
// a frame, one way, up to 67.5°. The camera slides to its left and looks round to
// its right. The radius is two thirds of the pig's distance from the point, so it
// widens as the shot leaves the pig.
//
// **Its height is the elevation's**, in both: each frame the wanted place is
// swung about the point, up or down, by what the view's pitch is off 17.6° down —
// or steeper, up to 67.5°, where ground rises between the point and the camera.
// The view rests 0x46 above the point, and the pitch has that in it, so on open
// ground the camera comes to stand 23.7° over the point, from above and from below
// alike, and the point is under the middle of the picture. While the circle widens
// it lags a few degrees lower.
//
// The frame of lib/game/pressCamera.ts: x and z the game's ground plane, y
// HEIGHT, up-positive; a heading is the remake's, forward (sin h, cos h). Pure:
// numbers in, numbers out.

import { probeElevation, wholeSpot } from './cameraProbe'
import type { ProbeMemo } from './cameraProbe'
import { CHASE_LOOK, HAND_LOOK, drawnLook, easeLook, lookRadians, restingLook } from './handLook'
import type { Look } from './handLook'
import type { GroundAt, Spot } from './pressCamera'
import { turn } from './targetView'

/** The point's share of the way to the shot a frame, on the flat (`[0x4BD6C8]`,
 * 0x4A3BF0, 0x4A3C17)… */
export const LOOK_FLAT = 1 / 3
/** …and in height (`[0x4BD6A8]`, 0x4A3BC2)… */
export const LOOK_RISE = 1 / 6
/** …toward this much of the shot's height over its ground (`[0x4BD698]`,
 * 0x4A3BA8). */
export const LOOK_LIFT = 1 / 3

/** It is lined up within this (0x4A3D3A). */
export const LINED_UP = lookRadians(0x10)
/** The circle's turn a frame (0x4A3D88). The exe takes it off its yaw; a remake
 * heading runs the other way (lib/game/pressCamera.ts, `PRESS_TURN`,
 * `library/handedness.md`), so here it is added. */
export const CIRCLE_TURN = lookRadians(10)
/** …and how far round it goes (0x4A3DB2). */
export const CIRCLE_SWING = lookRadians(0x300)
/** The radius, of the pig's distance from the point (`[0x4BD6D0]`, 0x4A3CD8)… */
export const CIRCLE_SHARE = 2 / 3
/** …and at the most (0x4A3D71). */
export const CIRCLE_FAR = 10000
/** The circle's place is held this near the map's middle in x and in z
 * (0x49F77A, 0x49F783, 0x4A3E21..0x4A3E5E). */
export const CIRCLE_BOUND = 0x3000

/** The mode's row, 0x4D9576: a distance only the climb's probe reads… */
export const RIDE_RANGE = 3000
/** …and the elevation's column, 17.6° down in the frame where 0x400 is level. */
export const RIDE_COLUMN = 824
/** The steepest the elevation goes, 67.5° down in that frame (0x4A0936). */
const RIDE_STEEPEST = 0x100
/** The view rests this far above the point, 4096ths (0x49F912): the same number
 * as mode 0's. */
export const RIDE_LOOK = CHASE_LOOK

/** The camera is held this far over the ground (0x4A0C12). */
const CLEARANCE = 0x300
/** What it closes a frame of the gap to its place: in x and z (`[0x4BD698]`,
 * 0x4A0C96, 0x4A0CE8)… */
const GLIDE = 0.333
/** …in height (`[0x4BD6A0]`, 0x4A0CBF)… */
const RISE = 0.2
/** …and nothing this near it (0x4A0C6D). */
const STILL = 20

/** The acting pig, as the ride is measured by it. */
export interface RidePig {
  /** The middle of its box. */
  middle: Spot
  heading: number
}

/** The ground, height up: `solid` the collision ground, `surface` the same with
 * the water's top over it (lib/game/terrain.ts). */
export interface RideGround {
  solid: GroundAt
  surface: GroundAt
}

/** The ride's camera as a frame leaves it. */
export interface RideView extends ProbeMemo {
  camera: Spot
  /** The point it looks at, `[cam+0x64]`. */
  look: Spot
  /** The way the last frame left it looking: its heading, and radians above level
   * with the look above the point in them. */
  heading: number
  pitch: number
  /** The look above the point, `[cam+0x6C]`. */
  tilt: Look
  /** Lined up, and on the circle (`[cam+0x5C]`). */
  lined: boolean
  /** Which way from the point its place on the circle is (`[cam+0x78]`), and the
   * way it started from (`[cam+0xB6]`). */
  bearing: number
  origin: number
  /** `[cam+0x7A]`: how far the camera was from the pig as the ride began, and from
   * the point as it lined up. */
  kept: number
}

/**
 * The ride, stepped in the exe's frames whatever the screen draws at: each frame
 * goes by the angles the one before left, so a frame cut in pieces would end
 * elsewhere. The part of a frame the picture is into is worked out from the last
 * whole one, and kept only to be drawn.
 */
export interface Ride {
  whole: RideView
  drawn: RideView
  /** How far into the next frame the picture is, 0 to 1. */
  clock: number
  /** Where the shot was at the last picture. */
  shot: Spot | null
}

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** To ±π, the short way round. */
const wrap = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))
const held = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
/** A share a frame, over `frames` of them. */
const over = (share: number, frames: number): number => 1 - (1 - share) ** frames

const copyOf = (view: RideView): RideView => ({ ...view, camera: { ...view.camera }, look: { ...view.look } })

/**
 * The ride started over from where the camera stands and looks: the mode asked
 * for again (0x49F912). The point it looks at stays where it was; the line-up
 * runs again, behind the way the pig faces NOW, and the circle has its whole turn
 * again.
 */
export const startOver = (ride: Ride, pig: RidePig): void => {
  const view = copyOf(ride.drawn)
  view.lined = false
  view.origin = pig.heading + Math.PI
  view.bearing = view.origin
  view.kept = apart(view.camera, pig.middle)
  // The look in use becomes the one the old mode was going to (0x49F78C).
  view.tilt = restingLook(view.tilt.wanted)
  ride.whole = view
  ride.drawn = view
  ride.clock = 0
}

/** The ride begun from another view: where its camera stands, the way it looks and
 * the point it looked at, and the look it had above that. */
export const openRide = (from: Pick<RideView, 'camera' | 'look' | 'heading' | 'pitch' | 'tilt'>, pig: RidePig): Ride => {
  // A projectile handed to mode 4 lowers its look first (0x49ECC3..0x49ECD0).
  const tilt = from.tilt.wanted === HAND_LOOK ? { ...from.tilt, wanted: CHASE_LOOK } : from.tilt
  const view: RideView = { ...from, tilt, lined: false, bearing: 0, origin: 0, kept: 0, memo: 0 }
  const ride: Ride = { whole: view, drawn: view, clock: 0, shot: null }
  startOver(ride, pig)
  return ride
}

/** A blast's shake has thrown the camera by `by` (lib/game/cameraShake.ts): the ride
 * goes on from there. */
export const joltRide = (ride: Ride, by: Spot): void => {
  for (const view of new Set([ride.whole, ride.drawn])) {
    view.camera = { x: view.camera.x + by.x, y: view.camera.y + by.y, z: view.camera.z + by.z }
  }
}

/** `place` swung about `about` by `angle` in the upright plane that runs along
 * `heading` (0x44E800). */
const swing = (place: Spot, about: Spot, heading: number, angle: number): Spot => {
  const ahead = { x: Math.sin(heading), z: Math.cos(heading) }
  const along = (place.x - about.x) * ahead.x + (place.z - about.z) * ahead.z
  const up = place.y - about.y
  const moved = along * Math.cos(angle) - up * Math.sin(angle) - along
  return {
    x: place.x + ahead.x * moved,
    y: about.y + along * Math.sin(angle) + up * Math.cos(angle),
    z: place.z + ahead.z * moved
  }
}

/** How far the view is to look up or down, radians: 17.6° down, or as steeply as
 * the ground between the point and the place asks (0x4A0030, 0x4A0900). */
const elevation = (ride: RideView, place: Spot, solid: GroundAt): number => {
  const units = turn(Math.round((ride.pitch * 4096) / (2 * Math.PI)))
  const asked = probeElevation(ride, RIDE_RANGE + ride.kept, units, wholeSpot(place), wholeSpot(ride.look), solid)
  return lookRadians(held(turn(asked + 0x400), RIDE_STEEPEST, RIDE_COLUMN) - 0x400)
}

/** A frame of the ride, or `frames` of one. */
const step = (ride: RideView, shot: Spot, pig: RidePig, ground: RideGround, frames: number): void => {
  const { camera, look } = ride
  // 1. The point trails the shot.
  const under = ground.surface(shot.x, shot.z)
  look.x += (shot.x - look.x) * over(LOOK_FLAT, frames)
  look.z += (shot.z - look.z) * over(LOOK_FLAT, frames)
  look.y += (under + (shot.y - under) * LOOK_LIFT - look.y) * over(LOOK_RISE, frames)
  // 2. The place wanted, at the height the camera has: the line-up's, or the
  // circle's.
  const at = (bearing: number, reach: number): Spot => ({
    x: look.x + Math.sin(bearing) * reach,
    y: camera.y,
    z: look.z + Math.cos(bearing) * reach
  })
  let place: Spot
  if (ride.lined) {
    ride.bearing = Math.min(ride.bearing + CIRCLE_TURN * frames, ride.origin + CIRCLE_SWING)
    const share = apart(pig.middle, look) * CIRCLE_SHARE
    // The distance it lined up at is not itself held to the bound (0x4A3D6D).
    const radius = share < ride.kept ? ride.kept : Math.min(CIRCLE_FAR, share)
    place = at(ride.bearing, radius)
    place.x = held(place.x, -CIRCLE_BOUND, CIRCLE_BOUND)
    place.z = held(place.z, -CIRCLE_BOUND, CIRCLE_BOUND)
  } else {
    const left = wrap(pig.heading - ride.heading)
    const from = Math.atan2(camera.x - look.x, camera.z - look.z)
    place = at(from + left, Math.hypot(camera.x - look.x, camera.z - look.z))
    if (Math.abs(left) <= LINED_UP) {
      ride.kept = apart(place, look)
      ride.lined = true
    }
  }
  // 3. Its height, and never under the ground's.
  place = swing(place, look, ride.heading, elevation(ride, place, ground.solid) - ride.pitch)
  place.y = Math.max(place.y, ground.surface(place.x, place.z) + CLEARANCE)
  // 4. The camera closes on it.
  if (apart(camera, place) > STILL) {
    camera.x += (place.x - camera.x) * over(GLIDE, frames)
    camera.z += (place.z - camera.z) * over(GLIDE, frames)
    camera.y += (place.y - camera.y) * over(RISE, frames)
  }
  // 5. …and looks above the point.
  ride.tilt = easeLook(ride.tilt, RIDE_LOOK, frames)
  ride.heading = Math.atan2(look.x - camera.x, look.z - camera.z)
  ride.pitch =
    Math.atan2(look.y - camera.y, Math.hypot(look.x - camera.x, look.z - camera.z)) + lookRadians(drawnLook(ride.tilt))
}

/** `frames` more of the exe's, which may be a fraction, on a shot now at `shot`:
 * `drawn` is where that leaves the camera. */
export const rideOn = (ride: Ride, shot: Spot, pig: RidePig, ground: RideGround, frames: number): void => {
  const from = ride.shot ?? shot
  /** The shot this far into the time since the last picture, 0 to 1. */
  const shotAt = (part: number): Spot => ({
    x: from.x + (shot.x - from.x) * part,
    y: from.y + (shot.y - from.y) * part,
    z: from.z + (shot.z - from.z) * part
  })
  const whole = copyOf(ride.whole)
  const until = ride.clock + frames
  for (let frame = 1; frame <= until; frame++) step(whole, shotAt((frame - ride.clock) / frames), pig, ground, 1)
  ride.whole = whole
  ride.clock = until % 1
  ride.shot = { ...shot }
  ride.drawn = copyOf(whole)
  if (ride.clock > 0) step(ride.drawn, shot, pig, ground, ride.clock)
}
