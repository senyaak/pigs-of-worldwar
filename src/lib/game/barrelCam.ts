// THE BARREL CAM, camera mode 0x11: what a pillbox's 45 HEAVY M-GUN and
// 46 FLAME THROWER are aimed from.
//
// Read whole in `weapons/fire/barrel-cam.md` (the handler 0x4A3EF0, its eased
// branch 0x4A4181..0x4A43BF, the one the aim view's `0x49F740(0x11, 0)` takes).
// What the player sees: holding the aim view with either gun, the camera
// leaves the pig and goes out to the barrel — 160 in front of the barrel's
// hinge along the way the pig faces, at the hinge's height, held no lower than
// the ground — gliding a third of the way a frame, turning to the pig's facing
// and tilting to the aim a sixth of the way a frame. The camera does not rise
// or fall with the barrel; only its look does.
//
// Its own frame, the press view's (lib/game/pressCamera.ts): x and z are the
// game's ground plane, **y is HEIGHT, up-positive**. A heading is the remake's
// own — forward is (sin h, cos h) — and a pig in a building is seated at the
// building's facing (lib/game/indoors.ts), which is the way its barrel points.
// The pitch is the aim's 4096ths, positive up (lib/game/aim.ts). Pure: numbers
// in, numbers out. Stepped by the renderer from wherever its camera stands
// (three/chase.ts, `barrel`).

import { AIM_UNITS } from './aim'
import type { Pig } from './game'
import type { GroundAt, Spot } from './pressCamera'

/** The two skills whose aim view is this one — the aim branch's second arm
 * (0x492E46..0x492E54). */
const BARREL_CAM_SKILLS: readonly number[] = [45, 46]

/** Whether the aim view with this in hand is the barrel cam. */
export const barrelCamFor = (holding: Pig['holding']): boolean =>
  holding !== null && BARREL_CAM_SKILLS.includes(holding)

/** How far in front of the barrel's hinge the camera's spot is: the 0xA0 both
 * branches hand 0x44E620 (0x4A419E). */
export const BARREL_CAM_AHEAD = 0xa0

/** The position's share of its gap a frame: the double 0.333 at 0x4BD6C8
 * (0x4A41C0, 0x4A41EA, 0x4A4215). */
export const BARREL_CAM_GLIDE = 0.333

/** The yaw's and the pitch's share: the double 0.166667 at 0x4BD6C0
 * (0x4A4282, 0x4A42DD). */
export const BARREL_CAM_TURN = 0.166667

/** The ground hold only works inside this on both axes (0x4A430C..0x4A432E). */
export const BARREL_CAM_BOUND = 15000

/** One unit of the 4096-to-a-turn circle, radians: the least an angle that is
 * off moves in a frame (0x4A428D..0x4A4299, 0x4A42E8..0x4A42F5). */
const UNIT = (2 * Math.PI) / AIM_UNITS

/** Where the barrel cam stands and looks: a spot in this module's frame, the
 * remake's heading in radians, and the aim's elevation in 4096ths. */
export interface BarrelCamPose {
  at: Spot
  heading: Pig['heading']
  pitch: number
}

/**
 * The spot the camera glides to: `BARREL_CAM_AHEAD` in front of the hinge
 * along the pig's facing, at the hinge's own height (0x4A419E..0x4A41B8). A
 * level pillbox barrel's tip is 150 down it (lib/game/barrel.ts), so this is
 * just past the muzzle.
 */
export const barrelCamSpot = (hinge: Spot, heading: Pig['heading']): Spot => ({
  x: hinge.x + Math.sin(heading) * BARREL_CAM_AHEAD,
  y: hinge.y,
  z: hinge.z + Math.cos(heading) * BARREL_CAM_AHEAD
})

/** How far one axis moves toward its spot over `frames`: the share raised to
 * the frames, so a renderer frame of any length moves it as far as that much
 * of the exe's frames would; nothing within 3, where the exe's step is cut to
 * nothing (ftol 0x4AE390 toward zero). */
const glide = (from: number, to: number, frames: number): number =>
  Math.abs((to - from) * BARREL_CAM_GLIDE) < 1 ? from : from + (to - from) * (1 - (1 - BARREL_CAM_GLIDE) ** frames)

/** An angle's step toward its wanted value: a sixth of the gap a frame, but at
 * least a unit a frame, and never past it. */
const turnToward = (from: number, gap: number, frames: number): number => {
  if (gap === 0) return from
  const share = gap * (1 - (1 - BARREL_CAM_TURN) ** frames)
  const least = Math.min(Math.abs(gap), UNIT * frames)
  return from + Math.sign(gap) * Math.max(Math.abs(share), least)
}

/** `a` brought within half a turn of nothing: the short way round (the yaw's
 * wrap at 0x4A4234..0x4A427C). */
const shortWay = (a: number): number => {
  const turn = 2 * Math.PI
  return ((((a + Math.PI) % turn) + turn) % turn) - Math.PI
}

/**
 * One step of the eased branch, `frames` of the exe's frames long:
 *
 * 1. the position closes `BARREL_CAM_GLIDE` of the gap to `barrelCamSpot` on
 *    each axis (0x4A41A3..0x4A4227);
 * 2. the heading closes `BARREL_CAM_TURN` of the gap to the pig's, the short
 *    way round, at least a unit a frame (0x4A422C..0x4A42A3);
 * 3. the pitch closes `BARREL_CAM_TURN` of the gap to the aim, at least a unit
 *    a frame (0x4A42A7..0x4A42FE) — 0x46A960, the building's own barrel
 *    elevation, which is the aim of the pig inside (lib/game/barrel.ts,
 *    `barrelTilt`);
 * 4. the camera is held no lower than the ground under where it now stands,
 *    with no clearance, inside `BARREL_CAM_BOUND` (0x4A430C..0x4A4356).
 */
export const barrelCamStep = (
  from: BarrelCamPose,
  hinge: Spot,
  heading: Pig['heading'],
  aim: number,
  ground: GroundAt,
  frames: number
): BarrelCamPose => {
  const spot = barrelCamSpot(hinge, heading)
  const at = {
    x: glide(from.at.x, spot.x, frames),
    y: glide(from.at.y, spot.y, frames),
    z: glide(from.at.z, spot.z, frames)
  }
  if (Math.abs(at.x) < BARREL_CAM_BOUND && Math.abs(at.z) < BARREL_CAM_BOUND) {
    at.y = Math.max(at.y, ground(at.x, at.z))
  }
  return {
    at,
    heading: turnToward(from.heading, shortWay(heading - from.heading), frames),
    pitch: turnToward(from.pitch * UNIT, (aim - from.pitch) * UNIT, frames) / UNIT
  }
}

/** Where the barrel cam has come to rest: on its spot, held off the ground,
 * facing the pig's way along the aim — what a view with nothing to glide from
 * starts at. */
export const barrelCamRest = (hinge: Spot, heading: Pig['heading'], aim: number, ground: GroundAt): BarrelCamPose => {
  const at = barrelCamSpot(hinge, heading)
  if (Math.abs(at.x) < BARREL_CAM_BOUND && Math.abs(at.z) < BARREL_CAM_BOUND) {
    at.y = Math.max(at.y, ground(at.x, at.z))
  }
  return { at, heading, pitch: aim }
}
