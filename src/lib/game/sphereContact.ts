// WHERE AND WHICH WAY A SPHERE THAT TOUCHES A BOX IS ANSWERED: the contact's
// point on the box, and its normal out of the box and toward the sphere.
//
// `[exe]` `movement/box-sphere.md` § The test, § What the record says: 0x404200
// takes the sphere's centre into the box's frame and asks the six faces in the
// order +x, +y, +z, -x, -y, -z (0x405C80). A face's plane cuts the sphere in a
// circle, and the square round that circle, less what hangs over the face's rim,
// is the face's area; the largest wins, the first of two alike. The point is the
// centre dropped on that face and held to it, and the normal runs from the point
// to the centre, or is the face's own when the two are one place.
//
// The exe measures an area from the face's far edge along the first of its two
// axes, however little of the face the square covers (0x405DF4): it never changes
// whether the two touch (`sphereTouches`), only which face answers past an edge.
// Built as it is (docs/facts/exe-fixes.md).
//
// Pure, game space (Y-down): the exe's own y is up, so its +y face is the box's
// -y one here.

import type { BoxContact } from './boxContact'
import type { Oriented, Vec } from './orientedBox'

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z
const scaled = (a: Vec, by: number): Vec => ({ x: a.x * by, y: a.y * by, z: a.z * by })
const plus = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const less = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })

const within = (at: number, half: number): number => Math.max(-half, Math.min(half, at))

/** The three axes a face can stand on, each with the two that span it, the one
 * the exe mismeasures first. */
const SPANS = [
  [0, 1, 2],
  [1, 0, 2],
  [2, 0, 1]
] as const

/** How much of a span of ±`half` the square of ±`rho` about `at` covers. */
const covered = (at: number, rho: number, half: number): number => Math.min(at + rho, half) - Math.max(at - rho, -half)

/** The contact of a sphere of `radius` about `centre` on `box`, or null when
 * they do not touch. */
export function sphereContact(box: Oriented, centre: Vec, radius: number): BoxContact | null {
  const from = less(centre, box.centre)
  // The box's own frame as the exe holds it, y up.
  const axes = [box.axes[0], scaled(box.axes[1], -1), box.axes[2]] as const
  const at = axes.map((axis) => dot(from, axis))
  let best = 0
  let won: { normal: Vec; point: Vec } | null = null
  for (const side of [1, -1]) {
    for (const [k, u, v] of SPANS) {
      const plane = at[k] - side * box.half[k]
      const cut = radius * radius - plane * plane
      if (cut <= 0) continue
      const rho = Math.sqrt(cut)
      if (covered(at[u], rho, box.half[u]) <= 0) continue
      const area = (Math.min(at[u] + rho, box.half[u]) + box.half[u]) * covered(at[v], rho, box.half[v])
      if (area <= best) continue
      best = area
      const onFace = plus(
        scaled(axes[k], side * box.half[k]),
        plus(scaled(axes[u], within(at[u], box.half[u])), scaled(axes[v], within(at[v], box.half[v])))
      )
      won = { normal: scaled(axes[k], side), point: plus(box.centre, onFace) }
    }
  }
  if (won === null) return null
  const out = less(centre, won.point)
  const length = Math.sqrt(dot(out, out))
  return length === 0 ? won : { normal: scaled(out, 1 / length), point: won.point }
}
