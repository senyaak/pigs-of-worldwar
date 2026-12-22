// THE PRESS VIEW'S PLACE: where the camera goes, and how it gets there, while
// a pig acts out a mine, a charge or one of the hero and scout skills.
//
// Camera mode 0x10, read whole in `weapons/fire/press-camera.md` (the handler
// 0x4A3620, the press's branch 0x4A3895..0x4A3A10). What the player sees: the
// camera slides round to a low three-quarter view behind the pig and off to
// its LEFT — about 1470 out on the flat and 768 above the ground, 113° round
// from the way the pig faces — and looks at the middle of the pig, 160 above
// the ground it stands on. It closes a sixth of
// the remaining way each frame, climbs over ground that rises between it and
// the pig, keeps twice the distance inside a building or vehicle, and swings
// with the pig if the pig turns.
//
// Each frame the mode names a SPOT from where the camera stands now — the
// distance put right, the camera turned round to the pig's heading less
// 67.5°, its elevation put right — holds that spot off the ground, and then
// glides the camera part of the way there (§ The press's branch, steps 3 to
// 6). The settle point is where the spot comes within the glide's dead zone
// of the camera; the note's replay finds it at 1472..1473 out and 764..772 up
// from both weapon-in-hand views the press can start from (§ Where it
// settles).
//
// **A PAUSE makes a second cut, and the view stands dead still after it**
// (`frontend/pause-camera.md`; `pressCut` below, lib/game/battle/cameraBack.ts):
// an exe defect, built as the exe has it (docs/facts/exe-fixes.md).
//
// When the view holds is lib/game/pressView.ts; this is only WHERE. The look
// above the pig the old view leaves, which the same tail fades toward the
// press view's none, is the common tail's and lives in lib/game/handLook.ts.
//
// Its own frame, so nothing here has to know which way a renderer's axes
// run: x and z are the game's ground plane and **y is HEIGHT, up-positive**.
// A heading is the remake's own — forward is (sin h, cos h), the sense every
// step and swing in lib/game uses. Pure: numbers in, a point out.

import { PIG_HALF } from './pigBox'
import { cutSpot } from './subjectCut'

/** A place in the press view's frame: the ground plane, and height UP. */
export interface Spot {
  x: number
  y: number
  z: number
}

/** The ground's height under a point of the ground plane, up-positive. */
export type GroundAt = (x: number, z: number) => number

/** One 4096th of a turn, the exe's angle unit, in radians. */
const UNIT = (2 * Math.PI) / 4096

/** Row 16 of the mode table, 0x4D9588, column 0: the separation the camera
 * keeps from the pig, height included. */
export const PRESS_RANGE = 1500

/** …and how far an error in it is let stand: the distance step moves
 * nothing for an error of 5 or less (0x4A09EB). */
export const PRESS_SLACK = 5

/**
 * The look the camera comes round to: **the pig's heading less 0x300**, 67.5°
 * (0x4A3968..0x4A3976). The camera stands opposite its look, so it ends
 * 112.5° round from where the pig faces — behind it and off to its LEFT.
 *
 * The side is the library's handedness (`library/handedness.md`): the exe's
 * world is drawn left-handed, so a smaller exe heading is a turn to the pig's
 * right, and its look along "the heading less 0x300" is 67.5° to the right of
 * the pig's nose; the camera, opposite its look, stands on the side of the
 * model's +z, which is the pig's left. A remake heading runs the other way —
 * the model's +z turned by `heading + PIG_HEADING_OFFSET` (lib/game/skeleton.ts)
 * is (−cos h, sin h), so a larger remake heading turns the nose away from it,
 * to the right — and the exe's minus is this frame's plus.
 */
export const PRESS_TURN = 0x300 * UNIT

/** How far round from the pig's heading the CUT puts the camera: the exe adds
 * 0x600, 135°, to it (0x4A3762..0x4A378F), which in this frame is taken off
 * (`PRESS_TURN` above says why) — behind the pig and to its left, 22.5° further
 * round than the glide comes to rest. */
export const PRESS_CUT_TURN = 0x600 * UNIT

/**
 * What the view looks at: the subject's body position, which for a pig is
 * the middle of its box, **160 above the ground under it** (`Pig::GetGroundY`
 * 0x479860, the box's half-height read at 0x479878 and added at 0x479897) and
 * 95 above its model's origin (0x4410C2, 0x441185..0x4411AA;
 * `weapons/fire/press-camera.md` § The press's branch, steps 1 and 2).
 */
export const PRESS_LOOK_RISE = PIG_HALF[1]

/** The point the view looks at, in this frame, for a pig whose feet are at
 * `feet` (this frame's too: height up). */
export const pressLook = (feet: Spot): Spot => ({ x: feet.x, y: feet.y + PRESS_LOOK_RISE, z: feet.z })

/**
 * How steep the camera may look down onto the pig: the elevation step clamps
 * to row 16's column 1, **1024 — level** — at the highest (0x4A092E) and to
 * **0x100, 67.5° down**, at the steepest (0x4A0936).
 */
export const PRESS_STEEPEST = (0x400 - 0x100) * UNIT

/** The climb's probe: eight steps from the pig toward the camera along row
 * 16's 1500 laid flat by the camera's pitch (0x4A00BF..0x4A0155). */
export const PRESS_PROBES = 8

/** The common tail holds the spot at `ground + 0x300` at the lowest
 * (0x4A0BDD..0x4A0C1B). */
export const PRESS_CLEARANCE = 0x300

/** The glide: within 20 of the spot the camera stays (0x4A0C68..0x4A0C70)… */
export const PRESS_STILL = 20
/** …otherwise it closes a sixth of the gap a frame on the flat (the double
 * −1/6 at 0x4BD6A8)… */
export const PRESS_FLAT_SHARE = 1 / 6
/** …and a fifth in height (−0.2 at 0x4BD6A0; 0x4A0CFD..0x4A0D67). */
export const PRESS_RISE_SHARE = 1 / 5

/**
 * The distance the camera keeps from the pig: row 16's 1500, counted twice
 * while the acting pig is inside a building or vehicle (`[pig+0x170]`,
 * 0x4A0991..0x4A09C9).
 */
export const pressRange = (inside: boolean): number => PRESS_RANGE * (inside ? 2 : 1)

/** How far the camera looks DOWN onto `look`, radians, from `camera`. */
const downOnto = (camera: Spot, look: Spot): number =>
  Math.atan2(camera.y - look.y, Math.hypot(camera.x - look.x, camera.z - look.z))

/**
 * The climb (0x4A0030): the steepest look down onto the pig from ground that
 * rises above it between the pig and the camera, sampled at eight steps out
 * along the row's 1500 laid flat by the camera's pitch; none — a level look —
 * where nothing rises (0x4A0058, 0x4A01DF). Clamped to 67.5° down.
 */
export const pressClimb = (look: Spot, from: number, down: number, ground: GroundAt): number => {
  const reach = PRESS_RANGE * Math.cos(down)
  let steepest = 0
  for (let step = 1; step <= PRESS_PROBES; step++) {
    const out = (reach * step) / PRESS_PROBES
    const rise = ground(look.x - Math.sin(from) * out, look.z - Math.cos(from) * out) - look.y
    if (rise > 0) steepest = Math.max(steepest, Math.atan2(rise, out))
  }
  return Math.min(steepest, PRESS_STEEPEST)
}

/**
 * The spot the press view names this frame, from where the camera stands:
 *
 * 1. the distance put right in one go — the error against `pressRange` taken
 *    along the bearing to the pig on the flat and twice its share of the
 *    pitch in height (0x4A0960, 0x4A09F0..0x4A0A57);
 * 2. the camera turned about the pig in the ground plane until it looks along
 *    the heading turned by `PRESS_TURN` (0x4A0870, 0x44E660);
 * 3. its elevation put right: swung about the pig in the vertical plane by
 *    the gap between the look down it had and the one the climb wants
 *    (0x4A0900, 0x44E800);
 * 4. held at `PRESS_CLEARANCE` over the ground under it (0x4A0B50).
 *
 * `look` is the point the view looks at (`pressLook`); `heading` the remake's.
 */
export const pressSpot = (
  camera: Spot,
  look: Spot,
  heading: number,
  ground: GroundAt,
  inside: boolean
): Spot => {
  const down = downOnto(camera, look)
  const spot = { ...camera }
  // 1. The distance.
  const dx = look.x - camera.x
  const dz = look.z - camera.z
  const flat = Math.hypot(dx, dz)
  const error = Math.hypot(flat, look.y - camera.y) - pressRange(inside)
  if (Math.abs(error) > PRESS_SLACK && flat > 0) {
    spot.x += (error * dx) / flat
    spot.z += (error * dz) / flat
    spot.y += 2 * error * Math.sin(Math.atan2(look.y - camera.y, flat))
  }
  // 2. The bearing: round the pig, out along the heading turned.
  const from = heading + PRESS_TURN
  const out = Math.hypot(spot.x - look.x, spot.z - look.z)
  const up = spot.y - look.y
  // 3. The elevation, by the gap between the look it had and the one wanted.
  const reach = Math.hypot(out, up)
  const raised = Math.atan2(up, out) + pressClimb(look, from, down, ground) - down
  const across = reach * Math.cos(raised)
  spot.x = look.x - Math.sin(from) * across
  spot.z = look.z - Math.cos(from) * across
  spot.y = look.y + reach * Math.sin(raised)
  // 4. Off the ground.
  spot.y = Math.max(spot.y, ground(spot.x, spot.z) + PRESS_CLEARANCE)
  return spot
}

/**
 * The glide onto the spot: nothing within `PRESS_STILL`, otherwise a sixth of
 * the gap a frame on the flat and a fifth in height. `frames` may be a
 * fraction — the share is the per-frame one raised to it, so a renderer's
 * frame of any length moves the camera as far as that much of the exe's
 * frames would.
 */
export const pressEase = (camera: Spot, spot: Spot, frames: number): Spot => {
  const gap = Math.hypot(spot.x - camera.x, spot.y - camera.y, spot.z - camera.z)
  if (gap <= PRESS_STILL) return { ...camera }
  const flat = 1 - (1 - PRESS_FLAT_SHARE) ** frames
  const rise = 1 - (1 - PRESS_RISE_SHARE) ** frames
  return {
    x: camera.x + (spot.x - camera.x) * flat,
    y: camera.y + (spot.y - camera.y) * rise,
    z: camera.z + (spot.z - camera.z) * flat
  }
}

/** The press view after a pause: where its camera stands and the point it was
 * aimed at when it was put there. */
export interface PressCut {
  eye: Spot
  look: Spot
}

/**
 * THE CUT, the arm mode 0x10 takes when it is asked for with a snap
 * (0x4A36C0..0x4A3894), which only the end of a pause does (0x491F61,
 * 0x49219E): row 16's 1500 out, 300 over the body or 768 over the ground,
 * whichever is higher, aimed straight at the body. The 1500 is not doubled for
 * a pig inside something, as the glide's is. It raises the settled flag, and
 * from then on the handler returns before it writes anything (0x4A36C5): the
 * camera neither moves nor turns, whatever the pig does.
 *
 * `body` is the middle of the pig's box, of the mount it sits in, or of the
 * charge the view is on; `ground` the collision ground, height up.
 */
export const pressCut = (body: Spot, heading: number, ground: GroundAt): PressCut => ({
  eye: cutSpot(body, heading - PRESS_CUT_TURN, PRESS_RANGE, ground),
  look: { ...body }
})
