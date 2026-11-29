// THE HULL'S BODY — what a driven vehicle is against the map's solid things.
//
// `[exe]` objects/vehicle-collision.md: a ground vehicle has ONE body and ONE
// collider, an ELLIPSOID centred on the body (the per-kind resize, 0x499CB7..
// 0x499D88 through `Object::MakeCollider` 0x4AA830), and nothing that pushes it
// out of what it touches. Every frame it moves, the ellipsoid is swept against
// the world; if it touches anything that is not the ground, the whole frame's
// move AND turn are taken back (0x49E7CE, 0x49E82A). No slide, no push, no
// bounce.
//
// So the NOSE is what meets a wall: a TANK's ellipsoid reaches 352 ahead of its
// centre, and it stops at the last position that was clear.
//
// What is a "thing" here is the remake's collision world (lib/game/obstacles.ts)
// — the map's solid records as boxes, walkways included, which the read also
// names as solid to a hull ("a prop, a bridge or step piece, a building, another
// vehicle"). The ground is not one of them: the landscape never stops a hull.
//
// Pure, game space, Y-down.

import type { Obstacle } from './obstacles'

/**
 * **One kind's ellipsoid, as three semi-axes in world units.**
 *
 * `along` is the hull's own x — the axis the drive moves it along (0x49BB04) and
 * the model's long one — `across` its z, `up` the vertical.
 */
export interface HullShape {
  along: number
  up: number
  across: number
}

/**
 * `[exe]` objects/vehicle-collision.md § The body and its ellipsoid: the three
 * semi-axes each kind's resize leaves on its collider (the jump table at
 * 0x499EFC; the extents are halved by 0x405650).
 *
 * World units as read: the five ground probes use the same three numbers and
 * add them to the hull's world position (0x49E4D4), and a TANK's 192 across
 * matches its drawn half-width, about 188 (`objects/barrels.py`, quoted in the
 * note: z −375..378 as stored, which is twice the drawn size), and its
 * record's own box, 384 wide.
 * Indexed by the vehicle kind of lib/game/vehicles.ts.
 */
export const HULL_SHAPES: readonly HullShape[] = [
  { along: 384, up: 192, across: 192 }, // 0 AMLAUNCH, 0x499CBF
  { along: 320, up: 192, across: 192 }, // 1 AM_TANK, 0x499CE0
  { along: 512, up: 192, across: 256 }, // 2 BOAT, 0x499D01
  { along: 352, up: 192, across: 192 }, // 3 TANK, 0x499D1F
  { along: 384, up: 192, across: 256 }, // 4 CARRY, 0x499D3D
  { along: 1024, up: 1024, across: 1024 }, // 5 AIRSHIP1, 0x499D5B
  { along: 384, up: 256, across: 512 } // 6 PP1, 0x499D79
]

/** Where the hull's body is: its centre (game Y-down) and its BOX turn — the
 * model's own, whose +x points along `(cos turn, −sin turn)` (lib/game/obstacles.ts). */
export interface HullPose {
  x: number
  y: number
  z: number
  turn: number
}

/** Furthest any part of this ellipsoid reaches from its centre across the ground. */
export const hullReach = (shape: HullShape): number => Math.max(shape.along, shape.across)

/**
 * Whether the hull's ellipsoid and this box share any point.
 *
 * Exact for a level hull against an upright box: the box is a prism, so the
 * ellipsoid's widest slice inside the box's height range decides it, and that
 * slice against the footprint is an ellipse against a rectangle — a unit circle
 * against a parallelogram once the hull's frame is scaled by the slice's axes.
 *
 * A RAMP counts as its whole box: its slope is a walking surface for a pig, and
 * to a hull the piece is a solid like any other (the read's own words).
 */
export function hullTouches(pose: HullPose, shape: HullShape, box: Obstacle): boolean {
  // Y counts down: the box spans top (smaller) .. bottom.
  const nearestY = Math.max(box.top, Math.min(box.bottom, pose.y))
  const rise = (nearestY - pose.y) / shape.up
  if (rise * rise >= 1) return false
  const slice = Math.sqrt(1 - rise * rise)
  const a = shape.along * slice
  const b = shape.across * slice
  // The box's four corners, in the world and then in the hull's scaled frame.
  const hullCos = Math.cos(pose.turn)
  const hullSin = Math.sin(pose.turn)
  const boxCos = Math.cos(box.turn)
  const boxSin = Math.sin(box.turn)
  const corners: { x: number; z: number }[] = []
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1]
  ]) {
    const cx = sx * box.halfX
    const cz = sz * box.halfZ
    const dx = box.x + cx * boxCos + cz * boxSin - pose.x
    const dz = box.z - cx * boxSin + cz * boxCos - pose.z
    corners.push({ x: (dx * hullCos - dz * hullSin) / a, z: (dx * hullSin + dz * hullCos) / b })
  }
  return insideOrNear(corners)
}

/** Whether the unit circle at the origin reaches this convex quadrilateral. */
function insideOrNear(corners: { x: number; z: number }[]): boolean {
  let positive = 0
  let negative = 0
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i]
    const q = corners[(i + 1) % corners.length]
    const ex = q.x - p.x
    const ez = q.z - p.z
    // Which side of this edge the origin is on…
    const side = ex * -p.z - ez * -p.x
    if (side > 0) positive++
    else if (side < 0) negative++
    // …and how near the edge comes to it.
    const length = ex * ex + ez * ez
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(p.x * ex + p.z * ez) / length))
    const nx = p.x + ex * t
    const nz = p.z + ez * t
    if (nx * nx + nz * nz < 1) return true
  }
  // The origin on one side of every edge is the origin inside.
  return positive === 0 || negative === 0
}

/** The part of the collision world a hull asks about: every live box near a spot. */
export interface HullWorld {
  around(x: number, z: number, reach: number): readonly Obstacle[]
}

/**
 * Whether the hull, at this pose, touches anything solid but itself — the
 * exe's "a contact with something that is not the ground", which undoes the
 * frame (0x49E31B sets the flag, 0x49E7CE acts on it).
 */
export function hullBlocked(
  world: HullWorld,
  self: Obstacle['id'],
  shape: HullShape,
  pose: HullPose
): boolean {
  for (const box of world.around(pose.x, pose.z, hullReach(shape))) {
    if (box.id === self) continue
    if (hullTouches(pose, shape, box)) return true
  }
  return false
}
