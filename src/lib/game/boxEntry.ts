// WHERE A POINT THAT MOVED WENT INTO A BOX, AND WHICH WAY IT IS PUSHED BACK: at
// the face it came in by, and out along that face.
//
// `[exe]` `movement/box-point.md`, the box's slot +0xC 0x403ED0 and its test
// 0x405F00. The sweep hands it the CENTRE of a body that moved farther in a frame
// than its smallest half-extent, so that a fast one does not pass through a thin
// one between two frames (`movement/sweep.md` § The test, phase 2):
//
// - a travel that crosses a face going IN is met where it crossed it, however far
//   it went on. The faces are asked in the order −x, +x, −y, +y, −z, +z, each
//   one's rectangle with its lower edges in and its upper edges out
//   (0x4053F0, 0x405190). Its normal is that face's, out of the box, turned with
//   it (0x405F83..0x406394);
// - one that crosses none is met where it is now if that is inside or on a face
//   (0x4063A2..0x40640C), and its normal is the WORLD's up, whichever way the box is
//   turned (0x406427);
// - a point going out of a box is not met;
// - one that sets out exactly on a plane came through it on the three + faces and
//   not on the three − ones (0x40523C, 0x4054AF), and the exe's y is up: so it did
//   from a box's top, and did not from its bottom.
//
// The sweep's first walk only asks where, and the boxes themselves are tested from
// there (lib/game/boxContact.ts).
//
// Pure, game space, Y-down.

import type { BoxContact } from './boxContact'
import { contains } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'

const AXES = [0, 1, 2] as const

/** The world's up: Y counts down. */
const UP: Vec = { x: 0, y: -1, z: 0 }

/** The contact of a point that went from `from` to `to` with the box, or null. */
export function boxEntry(box: Oriented, from: Vec, to: Vec): BoxContact | null {
  const [along, down, across] = box.axes
  const axes = [along, { x: -down.x, y: -down.y, z: -down.z }, across]
  const local = (p: Vec): number[] =>
    axes.map((axis) => (p.x - box.centre.x) * axis.x + (p.y - box.centre.y) * axis.y + (p.z - box.centre.z) * axis.z)
  const e = local(from)
  const s = local(to)
  for (const k of AXES) {
    const half = box.half[k]
    for (const side of [-1, 1]) {
      const enters = side < 0 ? s[k] > -half && e[k] < -half : s[k] < half && e[k] >= half
      if (!enters) continue
      const t = (side * half - e[k]) / (s[k] - e[k])
      const onFace = AXES.every((axis) => {
        const v = e[axis] + t * (s[axis] - e[axis])
        return axis === k || (v >= -box.half[axis] && v < box.half[axis])
      })
      if (!onFace) continue
      const axis = axes[k]
      return {
        normal: { x: side * axis.x, y: side * axis.y, z: side * axis.z },
        point: { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y), z: from.z + t * (to.z - from.z) }
      }
    }
  }
  return contains(box, to) ? { normal: UP, point: { x: to.x, y: to.y, z: to.z } } : null
}
