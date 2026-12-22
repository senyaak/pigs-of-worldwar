// A PROJECTILE'S BODY where it stands: its kind's collider
// (lib/game/projectileCollider.ts) placed at its centre and turned by its
// body's 3×3, and the pair test that meets it with a box.
//
// `[exe]` `weapons/fire/collider-by-kind.md`: every projectile is born with a
// box of side 35 and then given its kind's own collider by the switch at
// 0x432211 — a box re-sided, a sphere, or the null point — so the 35 is gone
// before it first moves. What it touches it touches with that shape, by the
// pair test of the two classes (`movement/collision-box.md` § The vtable and
// the dispatch): a box against a box 0x402610, a box against a sphere
// 0x404200, a box against a point 0x4084C0.
//
// The exe measures its pairs in its own space, where heights are doubled
// (docs/facts/space-and-scale.md), against sizes that are its own numbers;
// so a body here lives in that space — across as it is, the height through
// `toExeY` — as lib/game/blastSweep.ts measures a blast. Y-down is kept: a
// box's shape is the same whichever way its axes point.
//
// Pure.

import { facingRadians, flightFacing } from './flightFacing'
import { contains, overlap, sphereTouches } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import type { Point } from './pose'
import { isNullPoint, projectileCollider } from './projectileCollider'
import type { BirthPose } from './projectilePose'
import { toExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

/** A body's three axes in the world: the columns of its 3×3, world = M·local
 * (`movement/collision-box.md` § The shape and its body). */
export type Axes = Oriented['axes']

/** A box-shaped projectile body. */
export interface BoxBody {
  box: Oriented
}

/** A projectile's body, in the exe's space (`exeSpace`). */
export type ProjectileBody = { point: Vec } | { sphere: Vec; radius: number } | BoxBody

/** A point of game space in the exe's: the height doubled back (`toExeY`). */
export const exeSpace = (at: Point): Vec => ({ x: at.x, y: toExeY(at.y), z: at.z })

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z

/** Two stretched axes nearer square than this are square. */
const SQUARE = 1e-9

/**
 * A box taken into the exe's space, where heights are doubled: each axis
 * stretched and made a unit again, its half-extent stretched with it. Exact
 * for a box that stands upright.
 *
 * A LEANING one the stretch skews, a windmill's sail half way round most of all
 * (lib/game/turningPieces.ts), and a box has square corners. So it is squared
 * again from its longest side: that side keeps its place and its length, and each
 * of the other two is what is left of it square to those before it. The box
 * holds as much as the skewed one, and lies where it lies.
 */
export function exeBox(box: Oriented): Oriented {
  const axes: [Vec, Vec, Vec] = [box.axes[0], box.axes[1], box.axes[2]]
  const half: [number, number, number] = [box.half[0], box.half[1], box.half[2]]
  const stretch = axes.map((axis) => ({ x: axis.x, y: toExeY(axis.y), z: axis.z }))
  const longest = [0, 1, 2].sort((a, b) => Math.hypot(...along(stretch[b], half[b])) - Math.hypot(...along(stretch[a], half[a])))
  const squared: Vec[] = []
  for (const i of longest) {
    let axis = stretch[i]
    for (const before of squared) {
      const share = dot(axis, before)
      if (Math.abs(share) < SQUARE) continue
      axis = { x: axis.x - before.x * share, y: axis.y - before.y * share, z: axis.z - before.z * share }
    }
    const length = Math.hypot(axis.x, axis.y, axis.z)
    axes[i] = { x: axis.x / length, y: axis.y / length, z: axis.z / length }
    half[i] = half[i] * length
    squared.push(axes[i])
  }
  return { centre: exeSpace(box.centre), axes, half }
}

/** A side of a box, its half-extent along its stretched axis. */
const along = (axis: Vec, half: number): [number, number, number] => [axis.x * half, axis.y * half, axis.z * half]

/** No turn at all: the identity 3×3 (slot +0x48 handed (0, 0, 0)). */
export const UNTURNED: Axes = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: 1 }
]

/** The exe's world is y-up and game space y-down: an axis built in the one
 * is mirrored into the other. */
const down = (axis: Vec): Vec => ({ x: axis.x, y: -axis.y, z: axis.z })

/**
 * The axes of a body TURNED TO ITS MOVEMENT — the update's pose for a row
 * whose +0x26 is 1, `Ry(yaw) · Rz(tilt)` of the frame's move
 * (`weapons/fire/projectile-pose.md` § Every frame it moves, 0x4361F2..0x436297;
 * lib/game/flightFacing.ts): its own y, the long side of a long box, lies
 * along the move. The move is measured in the exe's space, where the exe
 * measures it. Null for no move: the pose is left as it was (0x4361DF).
 */
export function flightAxes(move: Point): Axes | null {
  const facing = flightFacing(move.x, toExeY(move.y), move.z)
  if (facing === null) return null
  const a = facingRadians(facing.yaw)
  const b = facingRadians(facing.tilt)
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
  return [
    down({ x: ca * cb, y: sb, z: -sa * cb }),
    down({ x: -ca * sb, y: cb, z: sa * sb }),
    down({ x: sa, y: 0, z: ca })
  ]
}

/**
 * The axes of a body in the pose it was BORN in, `Rx(pitch) · Ry(yaw)` of the
 * aim it was handed (0x432371, `weapons/fire/projectile-pose.md` § At birth;
 * lib/game/projectilePose.ts) — what a row whose +0x26 is 0 keeps.
 */
export function birthAxes(pose: BirthPose): Axes {
  const p = facingRadians(pose.pitch)
  const y = facingRadians(pose.yaw)
  const [cp, sp, cy, sy] = [Math.cos(p), Math.sin(p), Math.cos(y), Math.sin(y)]
  return [down({ x: cy, y: sp * sy, z: -cp * sy }), down({ x: 0, y: cp, z: sp }), down({ x: sy, y: -sp * cy, z: cp * cy })]
}

/** A box of these sides about `centre`, turned by `axes`: each side halved
 * into a half-extent (0x405650 at 0x4AA990). */
const boxAt = (centre: Vec, axes: Axes, sides: readonly [number, number, number]): Oriented => ({
  centre,
  axes,
  half: [sides[0] / 2, sides[1] / 2, sides[2] / 2]
})

/**
 * The body of a projectile of `kind` whose centre is at `centre` (game space)
 * and whose 3×3 is `axes`: its kind's collider (`weapons/fire/collider-by-kind.md`
 * § Every kind) — the null point, a sphere of its radius, or a box of its
 * sides.
 */
export function bodyOf(kind: ProjectileKind, centre: Point, axes: Axes): ProjectileBody {
  const at = exeSpace(centre)
  if (isNullPoint(kind)) return { point: at }
  const collider = projectileCollider(kind)
  if ('sphere' in collider) return { sphere: at, radius: collider.sphere }
  return { box: boxAt(at, axes, collider.box) }
}

/** …the body of a kind whose collider is a BOX — the two missiles, the
 * jetpack's pack — which a caller pairs as the box. A kind that is not one is
 * a wrong kind handed in, and thrown. */
export function boxBodyOf(kind: ProjectileKind, centre: Point, axes: Axes): BoxBody {
  const body = bodyOf(kind, centre, axes)
  if (!('box' in body)) throw new Error(`projectileBody: kind ${kind}'s collider is not a box`)
  return body
}

/**
 * Whether a projectile's body touches a BOX (in the exe's space), by the pair
 * test of its class: the null point inside it or on a face (0x4084C0 →
 * 0x405F00, its radius entering nowhere), a sphere by the box-and-sphere test
 * (0x404200), a box when the two share an inner point (0x402610,
 * `movement/box-box.md`).
 */
export function meetsBox(body: ProjectileBody, box: Oriented): boolean {
  if ('point' in body) return contains(box, body.point)
  if ('sphere' in body) return sphereTouches(box, body.sphere, body.radius)
  return overlap(body.box, box)
}

/** A sphere-shaped projectile body. */
export type SphereBody = Extract<ProjectileBody, { sphere: Vec }>

/**
 * Whether a projectile's body touches a SPHERE (in the exe's space), by the
 * pair test of its class with the sphere's (`movement/collision-box.md` § The
 * vtable and the dispatch), each met where it stands:
 *
 * - the null point: strictly inside the radius — the sphere's slot +0xC,
 *   0x408FC0, with no move, the distance against `[+0xC]` (0x409967..0x409971;
 *   `ai/aim-solver.md`);
 * - another sphere: closer than the two radii together, strictly — the
 *   sphere's slot +8, 0x408D60, measured rather than read
 *   (`weapons/fire/blast-push-projectile.md` § 5: out to R + 64, strictly);
 * - a box: the box-and-sphere test 0x404200 (`sphereTouches`).
 */
export function meetsSphere(body: ProjectileBody, sphere: SphereBody): boolean {
  if ('point' in body) return distance(body.point, sphere.sphere) < sphere.radius
  if ('sphere' in body) return distance(body.sphere, sphere.sphere) < body.radius + sphere.radius
  return sphereTouches(body.box, sphere.sphere, sphere.radius)
}

const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
