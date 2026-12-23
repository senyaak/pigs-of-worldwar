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
 * Whether a SPHERE of `radius` about `centre` touches the box, by the exe's
 * box-and-sphere test (`movement/box-sphere.md` § When it hits, 0x404200 and
 * its face routine 0x405C80). The centre is taken into the box's frame
 * (0x40438F); with `out` how far it is outside the box along an axis (0 within
 * the slab) and `plane` how far from that axis's nearer face plane, a face of
 * axis k answers when `plane_k² + (the larger out of the other two)² < r²`.
 * So past a box's edges it reaches out to a square, not a circle, and a
 * sphere wholly inside, farther than r from every face plane, is no touch.
 */
export function sphereTouches(box: Oriented, centre: Vec, radius: number): boolean {
  const from = { x: centre.x - box.centre.x, y: centre.y - box.centre.y, z: centre.z - box.centre.z }
  const beyond = box.axes.map((axis, i) => Math.abs(dot(from, axis)) - box.half[i])
  const out = beyond.map((by) => Math.max(0, by))
  const reach = radius * radius
  return beyond.some((by, k) => {
    const far = Math.max(...out.filter((_, j) => j !== k))
    return by * by + far * far < reach
  })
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

/** The part of a polygon on the `side` side (−1 below, 1 above) of `at` along a
 * world axis. */
function cutAt(polygon: readonly Vec[], axis: 'x' | 'z', side: -1 | 1, at: number): Vec[] {
  const inside = (p: Vec): boolean => (p[axis] - at) * side >= 0
  return polygon.flatMap((p, i) => {
    const q = polygon[(i + 1) % polygon.length]
    const kept = inside(p) ? [p] : []
    if (inside(p) === inside(q)) return kept
    const t = (at - p[axis]) / (q[axis] - p[axis])
    return [...kept, { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y), z: p.z + t * (q.z - p.z) }]
  })
}

/** The four corners of a box's face on the `side` of its axis `k`, in order
 * round it. */
function faceCorners(box: Oriented, k: 0 | 1 | 2, side: -1 | 1): Vec[] {
  const [u, v] = [(k + 1) % 3, (k + 2) % 3]
  const corner = (su: number, sv: number): Vec => {
    const at = (pick: keyof Vec): number =>
      box.centre[pick] +
      side * box.half[k] * box.axes[k][pick] +
      su * box.half[u] * box.axes[u][pick] +
      sv * box.half[v] * box.axes[v][pick]
    return { x: at('x'), y: at('y'), z: at('z') }
  }
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
}

/**
 * The highest a box reaches (Y-down: the least y) over the upright rectangle
 * `half` either side of `at` along the world's x and z, or null when no part of
 * it is over that rectangle: the highest corner of what the rectangle cuts out
 * of the box's faces that look up. An upright box of that footprint, let down
 * on this one, comes to rest there.
 */
export function highestOver(box: Oriented, at: Pick<Vec, 'x' | 'z'>, half: Pick<Vec, 'x' | 'z'>): number | null {
  let highest: number | null = null
  for (const k of [0, 1, 2] as const) {
    // The one of the pair that looks up, −y; a pair that stands upright has none.
    const { y } = box.axes[k]
    if (y === 0) continue
    let part = faceCorners(box, k, y < 0 ? 1 : -1)
    for (const axis of ['x', 'z'] as const) {
      part = cutAt(part, axis, 1, at[axis] - half[axis])
      part = cutAt(part, axis, -1, at[axis] + half[axis])
    }
    for (const point of part) if (highest === null || point.y < highest) highest = point.y
  }
  return highest
}

/** Directions closer to square with an axis than this cross no slab of it. */
const ALONG_FACE = 1e-12

/**
 * Whether the SEGMENT from `a` to `b` meets the box, its faces included: each
 * axis's slab cuts the segment's parameter to the part between the two face
 * planes, and the segment meets the box when a part is left in all three.
 * Geometry only; what a meeting means is the caller's (lib/game/blastSight.ts).
 */
export function segmentMeets(box: Oriented, a: Vec, b: Vec): boolean {
  const from = { x: a.x - box.centre.x, y: a.y - box.centre.y, z: a.z - box.centre.z }
  const travel = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  let enter = 0
  let leave = 1
  for (let i = 0; i < 3; i++) {
    const at = dot(from, box.axes[i])
    const step = dot(travel, box.axes[i])
    const half = box.half[i]
    if (Math.abs(step) < ALONG_FACE) {
      if (Math.abs(at) > half) return false
      continue
    }
    const near = (-half - at) / step
    const far = (half - at) / step
    enter = Math.max(enter, Math.min(near, far))
    leave = Math.min(leave, Math.max(near, far))
    if (enter > leave) return false
  }
  return true
}
