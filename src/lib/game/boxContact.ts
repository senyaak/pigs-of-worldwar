// WHERE AND WHICH WAY A BOX THAT RAN INTO ANOTHER IS ANSWERED — the contact's
// point, and its normal out of the box that was hit and toward the one that moved.
//
// `[exe]` `movement/box-box.md` § The test, § What the record says: 0x402610
// looks at the two boxes where they stand, never at the move between. It finds
// every crossing of one box's edge with the other's face (0x401000), takes the
// mean of them, and the face of the HIT box that the line from the moved box's
// centre to that mean passes through names the normal (0x403320); no face, the
// one nearest the mean (0x4022D0). With no crossing at all one box is inside
// the other and the face nearest the inner box's centre answers.
//
// Two arms answer what the shapes would not, and are kept: a box swallowed
// whole by the moved one takes the HIT box's axes for a face of the moved one
// (0x402BE5), and a contact made by the hit box's edges alone holds the HIT
// box's half-extents in the moved one's frame (0x403274).
//
// The contact POINT is on that face (§ What the record says), and only a body with
// a spin reads it, for its lever (lib/game/propBody.ts). **A z face gives the point
// on the OPPOSITE z face**, the normal, x and y right: the exe's own slip (0x403BF0,
// 0x403D28), built as it is (docs/facts/exe-fixes.md).
//
// Pure, any space.

import type { Oriented, Vec } from './orientedBox'

type Three = [number, number, number]

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z
const scaled = (a: Vec, by: number): Vec => ({ x: a.x * by, y: a.y * by, z: a.z * by })

/** A world point in the box's own frame. */
const into = (box: Oriented, p: Vec): Three => {
  const d = { x: p.x - box.centre.x, y: p.y - box.centre.y, z: p.z - box.centre.z }
  return [dot(d, box.axes[0]), dot(d, box.axes[1]), dot(d, box.axes[2])]
}

/** …and one of the box's own frame in the world. */
const outOf = (box: Oriented, p: Three): Vec => {
  const at = (pick: (v: Vec) => number): number =>
    pick(box.centre) + p[0] * pick(box.axes[0]) + p[1] * pick(box.axes[1]) + p[2] * pick(box.axes[2])
  return { x: at((v) => v.x), y: at((v) => v.y), z: at((v) => v.z) }
}

const AXES = [0, 1, 2] as const

/** The box's twelve edges, each its two ends in the world. */
function edgesOf(box: Oriented): [Vec, Vec][] {
  const out: [Vec, Vec][] = []
  for (const along of AXES) {
    const [u, v] = AXES.filter((axis) => axis !== along)
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const end = (sign: number): Vec => {
          const p: Three = [0, 0, 0]
          p[along] = sign * box.half[along]
          p[u] = su * box.half[u]
          p[v] = sv * box.half[v]
          return outOf(box, p)
        }
        out.push([end(-1), end(1)])
      }
    }
  }
  return out
}

/** Every point where an edge of `edges` crosses a face of `faces`, in the world
 * (0x401000): on the face's plane and inside its rectangle, the rim included. */
function crossings(faces: Oriented, edges: Oriented): Vec[] {
  const out: Vec[] = []
  for (const [from, to] of edgesOf(edges)) {
    const p = into(faces, from)
    const q = into(faces, to)
    for (const k of AXES) {
      if (p[k] === q[k]) continue
      for (const side of [-1, 1]) {
        const t = (side * faces.half[k] - p[k]) / (q[k] - p[k])
        if (t < 0 || t > 1) continue
        const at: Three = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]
        if (AXES.every((axis) => axis === k || Math.abs(at[axis]) <= faces.half[axis])) out.push(outOf(faces, at))
      }
    }
  }
  return out
}

/** A face of a box: its axis and which side. */
interface Face {
  axis: 0 | 1 | 2
  side: number
}

/** The face of a box of these half-extents nearest `p`, the earlier axis on a
 * tie (0x4022D0). */
function nearestFace(half: Oriented['half'], p: Three): Face {
  let axis: Face['axis'] = 0
  for (const k of AXES) if (half[k] - Math.abs(p[k]) < half[axis] - Math.abs(p[axis])) axis = k
  return { axis, side: p[axis] >= 0 ? 1 : -1 }
}

/** `p` put on that face of a box of these half-extents (0x40245A..0x402481). */
const onFace = (half: Oriented['half'], face: Face, p: Three): Three => {
  const at: Three = [...p]
  at[face.axis] = face.side * half[face.axis]
  return at
}

/** The first face of a box of these half-extents the segment passes through, in
 * the order −x, +x, −y, +y, −z, +z, and the point it reports, or null (0x403320). */
function faceThrough(half: Oriented['half'], from: Three, to: Three): (Face & { at: Three }) | null {
  for (const k of AXES) {
    if (from[k] === to[k]) continue
    for (const side of [-1, 1]) {
      const t = (side * half[k] - from[k]) / (to[k] - from[k])
      if (t < 0 || t > 1) continue
      const inside = AXES.every((axis) => {
        const v = from[axis] + t * (to[axis] - from[axis])
        return axis === k || (v > -half[axis] && v <= half[axis])
      })
      if (!inside) continue
      const at: Three = [from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1]), from[2] + t * (to[2] - from[2])]
      // The two z faces write each other's z (0x403C46..0x403C52, 0x403D33).
      at[k] = (k === 2 ? -side : side) * half[k]
      return { axis: k, side, at }
    }
  }
  return null
}

const radius = (box: Oriented): number => Math.hypot(...box.half)

const holdsCentre = (box: Oriented, p: Three): boolean => AXES.every((k) => p[k] >= -box.half[k] && p[k] < box.half[k])

/** A contact on a box: another box's, or a point's (lib/game/boxEntry.ts). */
export interface BoxContact {
  /** Out of the box that was hit, toward the one that moved. */
  normal: Vec
  /** Where, in the world. */
  point: Vec
}

/** …the normal alone, for a body with no spin for a lever to turn. */
export const contactNormal = (moved: Oriented, hit: Oriented): Vec | null => boxContact(moved, hit)?.normal ?? null

/** **The contact `moved` made on `hit`**, or null when the two do not meet. */
export function boxContact(moved: Oriented, hit: Oriented): BoxContact | null {
  const onHit = crossings(hit, moved)
  const onMoved = crossings(moved, hit)
  const all = [...onHit, ...onMoved]
  if (all.length === 0) {
    if (radius(moved) > radius(hit)) {
      const centre = into(moved, hit.centre)
      if (!holdsCentre(moved, centre)) return null
      const face = nearestFace(moved.half, centre)
      return {
        normal: scaled(hit.axes[face.axis], -face.side),
        point: outOf(moved, onFace(moved.half, face, centre))
      }
    }
    const centre = into(hit, moved.centre)
    if (!holdsCentre(hit, centre)) return null
    const face = nearestFace(hit.half, centre)
    return { normal: scaled(hit.axes[face.axis], face.side), point: outOf(hit, onFace(hit.half, face, centre)) }
  }
  const mean = scaled(
    all.reduce((sum, at) => ({ x: sum.x + at.x, y: sum.y + at.y, z: sum.z + at.z }), { x: 0, y: 0, z: 0 }),
    1 / all.length
  )
  if (onHit.length > 0) {
    const at = into(hit, mean)
    const through = faceThrough(hit.half, into(hit, moved.centre), at)
    if (through !== null) return { normal: scaled(hit.axes[through.axis], through.side), point: outOf(hit, through.at) }
    const face = nearestFace(hit.half, at)
    return { normal: scaled(hit.axes[face.axis], face.side), point: outOf(hit, onFace(hit.half, face, at)) }
  }
  const at = into(moved, mean)
  const through = faceThrough(hit.half, into(moved, hit.centre), at)
  if (through !== null) return { normal: scaled(hit.axes[through.axis], -through.side), point: outOf(moved, through.at) }
  const face = nearestFace(moved.half, at)
  return { normal: scaled(moved.axes[face.axis], -face.side), point: outOf(moved, onFace(moved.half, face, at)) }
}
