// A BOX against the ground: where the heightfield's box slot touches a body
// whose collider is a box — a contact round's (lib/game/projectileCollider.ts),
// a pig's in the air (lib/game/pigGround.ts) — and how far it lifts it.
//
// `[exe]` movement/pig-ground-step.md § 0x40E6D0, whole, and
// movement/collision-box.md § Heightfield and box:
//
// - The box's eight corners in the world, `M·(±a, ±b, ±c)` about the body
//   (0x405810), each asked the ground under its whole x and z (0x40E7FD) and
//   COUNTED when that ground is at or above its whole height (0x40E80C); the
//   depth is the largest `ground − y`, made whole (0x40E81F). None counted,
//   no contact (0x40E86C).
// - Inside the physics step (`[0x4DE9D8]`, up at 0x4166B0), once a call, a
//   depth over 1 raises the body straight up by `depth − 1` and counts the
//   corners again (0x40E875..0x40E8C2): the deepest corner is then 1 to 2
//   under the ground, however deep the step took it.
// - The contact is the mean of the corners counted after the lift
//   (0x40E8C7..0x40E91E), so the response's lever `p − x` runs from the
//   lifted centre to it (`weapons/fire/static-contact-response.md` § Where it
//   runs; `weapons/fire/bazooka-after-skim.md` § The box is lifted onto the
//   surface).
// - The corner walk also ends at the first corner outside −16384..16383
//   (0x40E7AA, movement/pig-ground-step.md § The corner walk's end), so what
//   comes after it in the order is never asked: a defect of the exe's, built as
//   it has it (docs/facts/exe-fixes.md). A bazooka's rocket at 499 a frame can
//   be that far out on the one frame that takes it over the map's edge
//   (lib/game/lobs.ts, `overTheEdge`).
//
// The box's axes are the exe's columns mirrored into Y-down, as `flightAxes`
// and `birthAxes` give them (lib/game/projectileBody.ts). "Whole" is
// 0x4AE390's cut toward zero.
//
// Pure, game space, Y-down.

import type { Oriented, Vec } from './orientedBox'

/** The ground under a point, game space, Y-down. */
export type GroundUnder = (x: number, z: number) => number

/** What the heightfield's box test leaves: the contact and the lift. */
export interface BoxOnGround {
  /** How far the step's lift raised the body (0x40E88C): 0 when it did not. */
  lift: number
  /** The contact point, the mean of the corners counted after the lift
   * (0x40E8C7..0x40E91E). */
  point: Vec
  /** That point's offset from the body's centre where the lift left it —
   * the response's `p − x` (0x414010..0x41407F). */
  lever: Vec
}

/** The corners' signs on the box's own (x, y, z), its y up, in the exe's order
 * (0x405810): the bottom face first. */
const CORNERS: readonly (readonly [number, number, number])[] = [
  [-1, -1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, 1, 1],
  [1, 1, 1],
  [1, 1, -1]
]

const corner = (box: Oriented, signs: readonly [number, number, number]): Vec => {
  const [ax, ay, az] = box.axes
  const [sx, sy, sz] = signs
  const [a, b, c] = box.half
  return {
    x: box.centre.x + sx * a * ax.x + sy * b * ay.x + sz * c * az.x,
    y: box.centre.y + sx * a * ax.y + sy * b * ay.y + sz * c * az.y,
    z: box.centre.z + sx * a * ax.z + sy * b * ay.z + sz * c * az.z
  }
}

/** Which way up the box's own y is: 1 for axes that are the exe's mirrored into
 * Y-down (`flightAxes`, `birthAxes`), which come out left-handed; −1 for ones made
 * by a turn in game space (`propBoxAt`, `hullBoxOf`), whose y is the exe's upside
 * down. */
const upOf = ([a, b, c]: Oriented['axes']): 1 | -1 =>
  a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x) < 0 ? 1 : -1

/** Whether a whole coordinate is on the map the corner walk samples (0x40E7AA). */
const onMap = (whole: number): boolean => whole >= -16384 && whole < 16384

/** One pass of the corner walk: the corners counted and the depth. */
function count(box: Oriented, ground: GroundUnder): { counted: Vec[]; depth: number } {
  const counted: Vec[] = []
  let depth = 0
  const up = upOf(box.axes)
  for (const [sx, sy, sz] of CORNERS) {
    const at = corner(box, [sx, sy * up, sz])
    const x = Math.trunc(at.x)
    const z = Math.trunc(at.z)
    if (!onMap(x) || !onMap(z)) break
    // Y-up in the exe: the ground's height and the corner's.
    const under = -ground(x, z)
    const height = -at.y
    if (under < Math.trunc(height)) continue
    counted.push(at)
    depth = Math.max(depth, Math.trunc(under - height))
  }
  return { counted, depth }
}

/**
 * **The heightfield's box test** (0x40E6D0) on `box`: null when no corner is
 * at or under the ground. `inStep` is whether it runs inside the physics
 * step, where the lift is taken (0x40E875).
 */
export function groundBox(box: Oriented, ground: GroundUnder, inStep: boolean): BoxOnGround | null {
  let { counted, depth } = count(box, ground)
  if (counted.length === 0) return null
  let lift = 0
  let centre = box.centre
  if (inStep && depth > 1) {
    lift = depth - 1
    // Straight up — Y-down here — with x and z written back as they were
    // (0x40E8B2..0x40E8BF).
    centre = { x: centre.x, y: centre.y - lift, z: centre.z }
    ;({ counted } = count({ ...box, centre }, ground))
  }
  const n = counted.length
  const point = {
    x: counted.reduce((sum, at) => sum + at.x, 0) / n,
    y: counted.reduce((sum, at) => sum + at.y, 0) / n,
    z: counted.reduce((sum, at) => sum + at.z, 0) / n
  }
  return { lift, point, lever: { x: point.x - centre.x, y: point.y - centre.y, z: point.z - centre.z } }
}
