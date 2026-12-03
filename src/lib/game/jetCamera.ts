// THE JETPACK'S CAMERA: where the view stands while a pig rides 50 JETPACK.
//
// The fire arm puts the camera on the PIG, not the pack, in mode 0x0A
// (`Camera::SetMode(0x0A, 0)` at 0x47C857, `weapons/jetpack.md`), and nothing
// in the ride or the let-go asks for another (the let-go arm 0x435B90 has no
// camera call). Mode 0x0A's handler is 0x4A43C0, read from the top in
// `weapons/missiles.md` § Camera mode 0x0A. What the player sees: the camera
// pulls far back and high — 5000 from what it looks at, 45° above level and
// 45° round from straight behind — and looks at a point 1024 ahead of the pig
// along the way it faces.
//
// Its own frame, like lib/game/pressCamera.ts: x and z are the game's ground
// plane and **y is HEIGHT, up-positive**; a heading is the remake's own —
// forward is (sin h, cos h). Pure: numbers in, a point out. The rig that
// glides onto it is three/chase.ts.

/** One 4096th of a turn, the exe's angle unit, in radians. */
const UNIT = (2 * Math.PI) / 4096

/** The camera mode the fire arm asks for (0x47C86B). */
export const JET_CAMERA_MODE = 0x0a

/** Row 0x0A of the mode table, 0x4D9564, column 0: the separation the
 * distance spring holds from the look point, height included. */
export const JET_RANGE = 5000

/** …column 1: the elevation spring's ceiling (0x4A0926 reads it), 512 —
 * 0x400 is level, so `(0x400 − 512)` of 4096 above it: **45°**. */
export const JET_CEILING = 512
export const JET_PITCH = (0x400 - JET_CEILING) * UNIT

/**
 * …column 2, 3584: added to the SUBJECT's own yaw (0x4A457F..0x4A4589) it is
 * the yaw the camera is sprung toward (0x4A0870, 0x4A4590) — the pig's
 * heading less 512, **45° round**.
 *
 * WHICH side is the melee view's measured sense (three/chase.ts,
 * `MELEE_TURN`; lib/game/pressCamera.ts, `PRESS_TURN`): the exe's minus is
 * this frame's plus.
 */
export const JET_SWING = 3584
export const JET_TURN = (4096 - JET_SWING) * UNIT

/** The look point: `0x44E620(map, 0x400, yaw)` added to the subject's
 * position (0x4A4486..0x4A4514) — 1024 ahead along its heading. */
export const JET_AHEAD = 0x400

/** A place in this frame: the ground plane, and height UP. */
export interface JetSpot {
  x: number
  y: number
  z: number
}

/**
 * Where mode 0x0A settles for a pig at `at` facing `heading`: the point it
 * looks at, and the camera — `JET_RANGE` back from that point along the
 * heading turned `JET_TURN`, at `JET_PITCH` above it.
 */
export function jetView(at: JetSpot, heading: number): { eye: JetSpot; look: JetSpot } {
  const look = {
    x: at.x + Math.sin(heading) * JET_AHEAD,
    y: at.y,
    z: at.z + Math.cos(heading) * JET_AHEAD
  }
  const from = heading + JET_TURN
  const flat = JET_RANGE * Math.cos(JET_PITCH)
  return {
    look,
    eye: {
      x: look.x - Math.sin(from) * flat,
      y: look.y + JET_RANGE * Math.sin(JET_PITCH),
      z: look.z - Math.cos(from) * flat
    }
  }
}
