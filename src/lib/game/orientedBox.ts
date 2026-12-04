// AN ORIENTED BOX — three half-extents along three axes of its own, the shape
// every body of the exe's box class is (`movement/collision-box.md`, class
// 0x4BC070): its pair tests work on faces, edges and corners, none on a
// quadric.
//
// Geometry only: whose box it is, and how big, is the caller's
// (lib/game/hullBody.ts, lib/game/obstacles.ts).
//
// Pure, game space, Y-down.

import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'

export interface Vec {
  x: number
  y: number
  z: number
}

/** A box as its centre, its three unit axes and its half-extent along each. */
export interface Oriented {
  centre: Vec
  axes: readonly [Vec, Vec, Vec]
  half: readonly [number, number, number]
}

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z

const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
})

/** Cross products shorter than this are two axes lying (almost) the same way,
 * which separate nothing the faces' own axes do not. */
const PARALLEL = 1e-9

/** How far the box reaches from its centre along `axis`. */
export const radiusAlong = (box: Oriented, axis: Vec): number =>
  box.half[0] * Math.abs(dot(box.axes[0], axis)) +
  box.half[1] * Math.abs(dot(box.axes[1], axis)) +
  box.half[2] * Math.abs(dot(box.axes[2], axis))

/**
 * Whether two boxes share an inner point. Two convex solids are apart exactly
 * when some axis separates them, and for two boxes it is one of their six face
 * normals or one of the nine crosses of an edge of each; a pair that only
 * touches is apart.
 */
export function overlap(a: Oriented, b: Oriented): boolean {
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

/**
 * Whether a POINT is in the box, its faces included: the point taken into the
 * box's own frame and held against the half-extents — the exe's point-and-box
 * test (`movement/collision-box.md` § Point and box, 0x4084C0: the point
 * through the box body's `Mᵀ`, 0x408508..0x408609, against `[+0x20..+0x28]`,
 * 0x405F48..0x405F4E).
 */
export function contains(box: Oriented, point: Vec): boolean {
  const from = { x: point.x - box.centre.x, y: point.y - box.centre.y, z: point.z - box.centre.z }
  return box.axes.every((axis, i) => Math.abs(dot(from, axis)) <= box.half[i])
}

/**
 * A box turned by a yaw and a lean (lib/game/hullFrame.ts, `leanBasis`): its
 * own x, y and z axes carried through that rotation, `half` along each.
 */
export function turnedBox(centre: Vec, turn: number, tilt: HullTilt, half: readonly [number, number, number]): Oriented {
  const rotate = leanBasis(turn, tilt)
  return {
    centre: { x: centre.x, y: centre.y, z: centre.z },
    axes: [rotate({ x: 1, y: 0, z: 0 }), rotate({ x: 0, y: 1, z: 0 }), rotate({ x: 0, y: 0, z: 1 })],
    half
  }
}
