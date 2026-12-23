// THE CUT ONTO A PIG: where a camera is put outright, out from the pig's body
// and over the ground. Mode 3's is below; the press view's second cut, which a
// pause makes, is the same with a bearing and a distance of its own
// (lib/game/pressCamera.ts, `pressCut`).
//
// **Mode 3's**, when the turn's end hands the camera a pig to look at.
//
// The pass 0x497760 makes the pig the camera's subject and asks for mode 3
// with the snap argument 1 (0x49780B..0x497821). Mode 3's handler 0x4A19E0
// cuts while that argument is up and the settled flag is down (0x4A1AB9), and
// on a subject under state 6 — a living pig — it never raises the flag
// (0x4A1C7F against 0x4A1C8D), so **every step cuts again**: the camera is put
// back in front of the pig each step, not eased (`scanner/plates-up.md`
// § Mode 3's cut in the disasm repo). The cut itself is
// `damage/dying-camera.md` § The cut:
//
// 1. out from the pig's body along the pig's own heading (slot +0x44,
//    0x4A1B4F) by row 3 of the mode table, 1000 (0x4D953A, 0x4A1B61..0x4A1B7F);
// 2. 300 above the body (0x4A1B97);
// 3. no lower than the ground under it + 0x300, where it stands strictly
//    inside ±15000 on both axes (0x4A1BA8..0x4A1BF2, the collision ground
//    `Map::SampleHeight` 0x4A5140);
// 4. aimed at the body (0x44E8E0 at 0x4A1C11).
//
// A dying subject takes the same cut once and then the camera backs off it (the
// settled branch, lib/game/passCamera.ts), which grows the extra distance
// `[cam+0x7A]` the cut adds to its 1000 (0x4A1B61..0x4A1B7F).
//
// That the shared end also grows it by 0x19 a step for a subject whose
// `[pig+0x225]` is up (0x4A1E31..0x4A1E5E) is a pig on a parachute
// (`movement/falling.md`), which no pig is once a turn has come to rest: not
// built.
//
// The same frame as the press view (lib/game/pressCamera.ts): x and z the
// game's ground plane and y HEIGHT, up-positive; a heading the remake's own,
// forward (sin h, cos h). Pure: numbers in, a point out.

import type { GroundAt, Spot } from './pressCamera'

/** Row 3 of the mode table, 0x4D9528 + 3 × 6: the distance out, 1000. */
export const CUT_RANGE = 1000

/** How far above the body the camera is put (`add ecx, 0x12C`, 0x4A1B97). */
export const CUT_RISE = 0x12c

/** …held at the ground under it plus 0x300 at the lowest (0x4A1BE9). */
export const CUT_CLEARANCE = 0x300

/** The ground is asked only strictly inside ±15000 on x and z (0x4A1BA8,
 * 0x4A1BB8, 0x4A1BBE, 0x4A1BC5). */
export const CUT_BOUND = 0x3a98

/** Where a cut puts the camera for a subject whose body is at `body`: `range`
 * out along `bearing`, which for mode 3 is the pig's own heading. It looks at
 * `body`. */
export const cutSpot = (body: Spot, bearing: number, range: number, ground: GroundAt): Spot => {
  const x = body.x + Math.sin(bearing) * range
  const z = body.z + Math.cos(bearing) * range
  let y = body.y + CUT_RISE
  if (Math.abs(x) < CUT_BOUND && Math.abs(z) < CUT_BOUND) y = Math.max(y, ground(x, z) + CUT_CLEARANCE)
  return { x, y, z }
}
