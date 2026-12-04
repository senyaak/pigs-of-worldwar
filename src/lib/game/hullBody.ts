// THE HULL'S BODY — what a driven vehicle is against the map's solid things.
//
// `[exe]` objects/vehicle-collision.md § The body and its box: a ground
// vehicle has ONE body and ONE collider, an ORIENTED BOX centred on the body
// (the class 0x4BC070, sized per kind by 0x499CB7..0x499D88 through
// `Object::MakeCollider` 0x4AA830, its sizes halved by 0x405650), and nothing
// that pushes it out of what it touches. Every frame it moves, the box is
// swept against the world; if it touches anything that is not the ground, the
// whole frame's move AND turn are taken back (0x49E7CE, 0x49E82A). No slide,
// no push, no bounce.
//
// `[exe]` movement/collision-box.md: every pair test the box takes part in
// works on faces, edges and corners — the face crossings of 0x401000
// (0x401227..0x401291), the box against a sphere 0x404200, against the ground
// 0x40E6D0 — none on a quadric. So the hull meets a wall with its flat FRONT
// FACE, and on a slant with its CORNER, which reaches farther than the face.
//
// `[exe]` objects/vehicle-collision.md § The box turns with the hull: the
// sweep (0x49E890 → 0x406AD0, no move) takes the box through the hull's own
// 3×3 in every arm (0x40275E against a box, 0x404290 a sphere, 0x40851E a
// point, 0x40E786 the ground), and the yaw (0x4A847E) and both leans
// (0x4A83EE, 0x4A850E) write that matrix: the box lies along the heading and
// LEANS with the hull (lib/game/hullFrame.ts).
//
// `[exe]` objects/vehicle-collision.md § The contact gather: a "thing" is any
// body in the world's list but the ground — "a prop, a bridge piece, a
// building, a pig, a crate, another vehicle" (0x49E31B) — each met as its own
// collider:
//
// - the map's solid records, the remake's collision world (lib/game/obstacles.ts):
//   upright boxes, walkways included. The ground is not one of them: the
//   landscape never stops a hull;
// - ANOTHER VEHICLE as its own kind's box, turned and leaned as it stands
//   (`HULL_SHAPES`), not its record's: the vehicle constructor resizes its one
//   collider into that box (0x499CB7..0x499D88), and the sweep meets it as a
//   box (`movement/collision-box.md`, 0x402610);
// - a CRATE as its record's box: the pickup class is a box (0x4A8F2A,
//   `movement/sweep.md`) which the loader's tail resizes to the record's
//   extents like any record's (0x4A6245 → `Object::MakeCollider`, its box arm
//   0x405650 at 0x4AA990; `objects/pog-format.md`), at its record's turn;
// - a PIG as a 170 cube about the middle of its body, never turned (`PIG_BOX`).
//
// Pure, game space, Y-down.

import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import type { Pig } from './game'
import { PIG_RADIUS } from './obstacles'
import type { Obstacle } from './obstacles'

/**
 * **One kind's box, as three half-extents in world units.**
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
 * `[exe]` objects/vehicle-collision.md § The body and its box: the three
 * half-extents each kind's resize leaves on its collider (the jump table at
 * 0x499EFC; the sizes are halved by 0x405650 into `[shape+0x20..+0x28]`).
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

/** Where the hull's body is: its centre (game Y-down), its BOX yaw — the
 * model's own, whose +x points along `(cos turn, −sin turn)`
 * (lib/game/obstacles.ts) — and its lean (lib/game/hullLean.ts). */
export interface HullPose extends HullTilt {
  x: number
  y: number
  z: number
  turn: number
}

/**
 * **The box's corner radius**: the farthest any part of it reaches from its
 * centre, whichever way it is turned or leaned — the circumscribed sphere,
 * `sqrt(a² + b² + c²)` (`[exe]` movement/collision-box.md, `[shape+0x0C]`
 * written at 0x4056E2). It is the sweep's own pre-test (0x4073AF..0x4074B7),
 * and here how far round the hull the collision world is asked.
 */
export const hullReach = (shape: HullShape): number =>
  Math.hypot(shape.along, shape.up, shape.across)

interface Vec {
  x: number
  y: number
  z: number
}

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z

const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
})

/** A box as its centre, its three unit axes and its half-extent along each. */
interface Oriented {
  centre: Vec
  axes: readonly [Vec, Vec, Vec]
  half: readonly [number, number, number]
}

/** Cross products shorter than this are two axes lying (almost) the same way,
 * which separate nothing the faces' own axes do not. */
const PARALLEL = 1e-9

/** How far the box reaches from its centre along `axis`. */
const radiusAlong = (box: Oriented, axis: Vec): number =>
  box.half[0] * Math.abs(dot(box.axes[0], axis)) +
  box.half[1] * Math.abs(dot(box.axes[1], axis)) +
  box.half[2] * Math.abs(dot(box.axes[2], axis))

/**
 * Whether two boxes share an inner point. Two convex solids are apart exactly
 * when some axis separates them, and for two boxes it is one of their six face
 * normals or one of the nine crosses of an edge of each; a pair that only
 * touches is apart.
 */
function overlap(a: Oriented, b: Oriented): boolean {
  const between = { x: b.centre.x - a.centre.x, y: b.centre.y - a.centre.y, z: b.centre.z - a.centre.z }
  const candidates: Vec[] = [...a.axes, ...b.axes]
  for (const u of a.axes) for (const v of b.axes) candidates.push(cross(u, v))
  for (const axis of candidates) {
    const length = Math.sqrt(dot(axis, axis))
    if (length < PARALLEL) continue
    const unit = { x: axis.x / length, y: axis.y / length, z: axis.z / length }
    if (Math.abs(dot(between, unit)) >= radiusAlong(a, unit) + radiusAlong(b, unit)) return false
  }
  return true
}

/** The hull's box in the world: its half-extents along its own axes, turned
 * by its yaw and lean. */
const hullBox = (pose: HullPose, shape: HullShape): Oriented => {
  const rotate = leanBasis(pose.turn, pose)
  return {
    centre: { x: pose.x, y: pose.y, z: pose.z },
    axes: [rotate({ x: 1, y: 0, z: 0 }), rotate({ x: 0, y: 1, z: 0 }), rotate({ x: 0, y: 0, z: 1 })],
    half: [shape.along, shape.up, shape.across]
  }
}

/** One of the collision world's boxes: upright, turned about the vertical, its
 * +x along `(cos turn, −sin turn)` and its +z along `(sin turn, cos turn)`. */
const worldBox = (box: Obstacle): Oriented => {
  const c = Math.cos(box.turn)
  const s = Math.sin(box.turn)
  return {
    centre: { x: box.x, y: (box.top + box.bottom) / 2, z: box.z },
    axes: [
      { x: c, y: 0, z: -s },
      { x: 0, y: 1, z: 0 },
      { x: s, y: 0, z: c }
    ],
    half: [box.halfX, (box.bottom - box.top) / 2, box.halfZ]
  }
}

/**
 * Whether the hull's box and this one share any point.
 *
 * The frame change is the exact one, the world box taken into the hull's
 * turned frame. The exe composes the two turns in a fixed order instead
 * (objects/vehicle-collision.md § The box turns with the hull, 0x402960),
 * which differs in two cases: a leaning hull against a yawed body, and a
 * yawed hull against a body tilted out of the vertical (the kind-1 pieces
 * from name index 110 up, 0x4AAB4A). Every box `worldBox` builds is upright,
 * turned about the vertical only, so against the remake's world only the
 * first can arise — how often it shows is senyaak/pigs-disasm#178.
 *
 * A RAMP counts as its whole box: its slope is a walking surface for a pig, and
 * to a hull the piece is a solid like any other (the read's own words).
 */
export const hullTouches = (pose: HullPose, shape: HullShape, box: Obstacle): boolean =>
  overlap(hullBox(pose, shape), worldBox(box))

/**
 * **A pig's body: a cube 170 on a side, half-extent 85 — and never turned.**
 *
 * `[exe]` `movement/sweep.md`, the body maker's shape switch: a pig (0x1357)
 * gets the box class 0x4BC070 with 0xAA (0x4A8F02), halved into its
 * half-extents by 0x405710 — `PIG_RADIUS`'s 85. `movement/collision-box.md`
 * § A pig's box is not turned: the body is born with the identity 3×3
 * (0x4064B0, written at 0x4065FA), and the pig keeps its facing apart from it
 * (its vtable +0x44 / +0x48, 0x478B40 / 0x478B70, read and write
 * `[pig+0x174]` only), so the cube's faces lie along the world's axes
 * whichever way the pig looks.
 *
 * Its middle is the body's own point, the one every blow is measured against
 * (`originY`, lib/game/body.ts).
 */
export const PIG_BOX: HullShape = { along: PIG_RADIUS, up: PIG_RADIUS, across: PIG_RADIUS }

/** Another vehicle, as the hull meets it: its own kind's box where it stands. */
export interface HullAt {
  /** Its POG record's id — the one its record's box has in the collision world. */
  id: Obstacle['id']
  shape: HullShape
  pose: HullPose
}

/** A pig whose body is in the physics, as the middle of that body. */
export interface PigAt {
  id: Pig['id']
  x: number
  y: number
  z: number
}

/** The part of the collision world a hull asks about: every live box near a spot. */
export interface HullWorld {
  around(x: number, z: number, reach: number): readonly Obstacle[]
}

/** …and every body a hull meets that is not one of the map's boxes. */
export interface HullOthers {
  /** Every ground vehicle on the map. Its record's box in `HullWorld` is
   * passed over for this, its own. */
  hulls: readonly HullAt[]
  /** The crates, each its record's box where it now is. */
  crates: readonly Obstacle[]
  /** The pigs whose bodies are in the physics. */
  pigs: readonly PigAt[]
}

/** What the hull's box touches at one pose. */
export interface HullContact {
  /** Anything at all but the ground and itself — the exe's `[veh+0x19C]`
   * (0x49E31B), which undoes the frame (0x49E7CE). A pig counts. */
  touched: boolean
  /** …and which pigs among it: the contacts the sweep's pump hands to each
   * pig's `OnHit`, the ram (0x49E913 → 0x478061). */
  pigs: PigAt['id'][]
}

/** A pig's cube is turned by nothing (`PIG_BOX`). */
const UNTURNED = { turn: 0, pitch: 0, roll: 0 }

/** Whether two centres are near enough for their boxes to touch at all: the
 * sweep's own pre-test, the two corner radii (0x4073AF..0x4074B7). */
const within = (a: Vec, b: Vec, reach: number): boolean =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < reach * reach

/**
 * **Everything the hull's box touches at this pose** but itself and the
 * ground: the map's boxes, the other vehicles' own boxes, the crates and the
 * pigs (`[exe]` objects/vehicle-collision.md § The contact gather, 0x49E270).
 */
export function hullContacts(
  world: HullWorld,
  others: HullOthers,
  self: Obstacle['id'],
  shape: HullShape,
  pose: HullPose
): HullContact {
  const mine = hullBox(pose, shape)
  const reach = hullReach(shape)
  const vehicles = new Set(others.hulls.map((one) => one.id))
  let touched = false
  for (const box of world.around(pose.x, pose.z, reach)) {
    if (box.id === self || vehicles.has(box.id)) continue
    if (overlap(mine, worldBox(box))) touched = true
  }
  for (const crate of others.crates) {
    if (overlap(mine, worldBox(crate))) touched = true
  }
  for (const other of others.hulls) {
    if (other.id === self) continue
    if (!within(mine.centre, other.pose, reach + hullReach(other.shape))) continue
    if (overlap(mine, hullBox(other.pose, other.shape))) touched = true
  }
  const pigs: PigAt['id'][] = []
  for (const pig of others.pigs) {
    if (!within(mine.centre, pig, reach + hullReach(PIG_BOX))) continue
    if (overlap(mine, hullBox({ ...pig, ...UNTURNED }, PIG_BOX))) pigs.push(pig.id)
  }
  return { touched: touched || pigs.length > 0, pigs }
}

/**
 * Whether the hull, at this pose, touches anything solid but itself — the
 * exe's "a contact with something that is not the ground", which undoes the
 * frame (0x49E31B sets the flag, 0x49E7CE acts on it).
 */
export const hullBlocked = (
  world: HullWorld,
  others: HullOthers,
  self: Obstacle['id'],
  shape: HullShape,
  pose: HullPose
): boolean => hullContacts(world, others, self, shape, pose).touched
