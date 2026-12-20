// A SEGMENT AGAINST THE GROUND: the heightfield's point slot 0x40C010 and the
// walk it calls, 0x40B980, with the triangle test 0x40AEF0 under it
// (`movement/heightfield-segment.md`, the disasm repo; every case below is run
// on the exe by `movement/heightfield-segment.py` and
// `weapons/fire/dart-after-skim.py`).
//
// Three things ask it: a dart's frame, from where the step found it to where it
// moved it (lib/game/dart.ts), a blast's sight line, from the burst to what it
// reaches (lib/game/blastSight.ts), and the scope's ray (lib/game/scopeRay.ts),
// which passes 0 as the walk's fourth argument and so is answered with the
// point on the edge where the ray was found in the ground (`groundEdge`). The
// walk is the same for all three.
//
// The walk does not search the segment for the ground. It looks at the ground
// only where the segment crosses a 512 cell's edge, and at its end, and keeps
// one flag, "the segment has been seen above the ground":
//
// - a segment that dips under the ground and comes out again between two
//   edges, seen above at both, is not stopped — unless it crosses no edge at
//   all, when the one cell's triangles are asked whatever the flag;
// - a segment that starts on or under the ground is not stopped until it has
//   been seen above it at an edge; then a later edge found on or under the
//   ground — a ridge further along — asks the cell it came from, which stops
//   it where it went in.
//
// Pure, game space (Y-down) in and out. Inside, the walk runs in the exe's own
// space and numbers: whole coordinates, heights doubled, the map's stored
// height words (lib/game/mapCells.ts) and its sampler `sampleHeight`.

import { sampleHeight } from './mapCells'
import type { MapCells } from './mapCells'
import type { Point } from './pose'
import { fromExeY, toExeY } from './terrain'

/** The ground the walk reads: the map's stored height words, as the exe's
 * vertex array `[map+0x14]` holds them (lib/game/mapCells.ts `cellsOf`). */
export type Ground = Pick<MapCells, 'height'>

/** A cell's width, and world 0 as cell 32's low edge: cells are numbered
 * `(c + 0x4000) >> 9` (0x40BA8F..0x40BAFD). */
const CELL = 512
const ORIGIN = 0x4000
/** The cells the triangle test answers: 0..63 each way (0x40AF3D..0x40AF5A). */
const CELLS = 64
/** A whole segment, in the walk's fractions of 1/4096 (0x40BC33..0x40BC41). */
const WHOLE = 0x1000
/** The fraction of an axis the segment does not move along (0x40BB6A,
 * 0x40BB8B). */
const NEVER = 0x7fffffff

/** A whole coordinate read as the signed word `movsx` takes. */
const word = (v: number): number => (v << 16) >> 16
/** The cell a whole coordinate is in. */
const cellOf = (v: number): number => (word(v) + ORIGIN) >> 9
/** A cell's low edge, world units. */
const lowEdge = (cell: number): number => (cell - 0x20) * CELL
/** The fraction, in 1/4096, at which a travel `d` from `start` meets `edge`:
 * shifted up 12 and divided, `idiv` truncating (0x40BB5E..0x40BB64). */
const fraction = (edge: number, start: number, d: number): number =>
  d === 0 ? NEVER : Math.trunc(((edge - start) * WHOLE) / d)
/** The travel `d` after `f` of the segment, `imul` then `sar 12` — floored
 * (0x40BC57..0x40BC74, 0x40BD95..0x40BDBD). */
const after = (f: number, d: number): number => Math.floor((f * d) / WHOLE)

/** A point in the exe's space: heights up and doubled. */
interface ExeVec {
  x: number
  y: number
  z: number
}
const exeOf = (p: Point): ExeVec => ({ x: p.x, y: toExeY(-p.y), z: p.z })

/**
 * The triangle test 0x40AEF0 on one cell: where the segment from `a` to `b`
 * crosses one of the cell's two triangles, from either side, or null.
 *
 * The four corners are the stored words of the cell's vertices, doubled
 * (0x40AF60..0x40AFCF; the exe's row `63 − cell z` is `Ground.height`'s tile
 * `cell z`, its next row the tile below). The cell is cut along the diagonal
 * from its low corner to its far one: the half on the x side keeps a crossing
 * with `x − x0 ≥ z − z0`, the other with `x − x0 ≤ z − z0`, and both only
 * inside the cell's square (0x40B748..0x40B889).
 *
 * Each plane's crossing, 0x417F20, is measured from the segment's END back
 * towards its start: the point is `end + t·(start − end)` (0x4180D6..0x4181B8),
 * written when the start is on or above the plane and the end on or under it,
 * or the start on or under and the end strictly above (the signed terms and
 * `|a| ≤ |b|`, 0x41806F..0x4180D0). Of the two the smaller `t` is kept, the
 * crossing NEARER THE END, the second triangle's on a tie (0x40B88D..0x40B91B).
 */
function triangles(ground: Ground, cx: number, cz: number, a: Point, b: Point): Point | null {
  if (cx < 0 || cx >= CELLS || cz < 0 || cz >= CELLS) return null
  const x0 = lowEdge(cx)
  const z0 = lowEdge(cz)
  // `Ground.height(tx, tz)` is the vertex at the tile's low x and HIGH z.
  const low = 2 * ground.height(cx, cz - 1)
  const alongX = 2 * ground.height(cx + 1, cz - 1)
  const alongZ = 2 * ground.height(cx, cz)
  const far = 2 * ground.height(cx + 1, cz)
  const halves = [
    // low, along x, far: the x side.
    { slopeX: alongX - low, slopeZ: far - alongX, keeps: (u: number, w: number) => u >= w },
    // low, along z, far: the z side.
    { slopeX: far - alongZ, slopeZ: alongZ - low, keeps: (u: number, w: number) => u <= w }
  ]
  const start = exeOf(a)
  const end = exeOf(b)
  let best = 2
  for (const half of halves) {
    const over = (p: ExeVec): number =>
      p.y - (low + (half.slopeX * (p.x - x0)) / CELL + (half.slopeZ * (p.z - z0)) / CELL)
    const e0 = over(start)
    const e1 = over(end)
    const down = e0 >= 0 && e1 <= 0 && e0 > e1
    const up = e0 <= 0 && e1 > 0
    if (!down && !up) continue
    const t = e1 / (e1 - e0)
    const u = end.x + t * (start.x - end.x) - x0
    const w = end.z + t * (start.z - end.z) - z0
    if (u < 0 || u >= CELL || w < 0 || w >= CELL || !half.keeps(u, w)) continue
    if (t <= best) best = t
  }
  if (best === 2) return null
  return { x: b.x + best * (a.x - b.x), y: b.y + best * (a.y - b.y), z: b.z + best * (a.z - b.z) }
}

/**
 * The ground test on a segment from `a` to `b`, the null point's 0x40B980:
 * where the ground stops it, or null.
 *
 * Every coordinate is truncated to a whole number (0x40B993..0x40BA78). The
 * walk steps from cell to cell along the nearer of the two next edges, an x
 * edge only when strictly nearer (0x40BC47), until the cell has passed the
 * end's on both axes or both next edges lie past the end (0x40BC0B..0x40BC41);
 * an edge behind the start is stepped over (0x40BC51, 0x40BD8F). At each edge
 * ahead it takes the segment's point there and the sampler's ground under it:
 *
 * - with the flag down, a point above the ground raises it, and nothing is
 *   asked (0x40BD30, 0x40BE6E); the flag starts up only for a start strictly
 *   above the ground (0x40BB27..0x40BB3D);
 * - with the flag up, a point on or under the ground asks the triangle test of
 *   the cell the segment came from, and its answer ends the walk if it found
 *   a crossing (0x40BCA5..0x40BD28, 0x40BDE3..0x40BE66).
 *
 * After the walk: no edge crossed asks the start's cell; an edge crossed with
 * the flag still down is nothing; with it up an end on or under the ground
 * asks the end's cell (0x40BEC7..0x40BF84).
 */
export const surfaceCrossing = (ground: Ground, a: Point, b: Point): Point | null =>
  segmentWalk(ground, a, b, Report.Contact)

/**
 * …the same walk with a fourth argument of 0, the scope's ray test's call
 * (0x4080F8, 0x408100): an edge with the flag up and the point on or under
 * the ground answers THAT point, whole numbers on the edge, and asks no
 * triangle (0x40BCCB → 0x40BF96, 0x40BE09 → 0x40BFBC). The end of the walk is
 * the same as `surfaceCrossing`'s: the argument is read at those two edges
 * alone (`movement/heightfield-segment.md` § The walk).
 */
export const groundEdge = (ground: Ground, a: Point, b: Point): Point | null => segmentWalk(ground, a, b, Report.Edge)

/** What an edge found in the ground answers: the triangle test, or the
 * point on the edge (the walk's fourth argument, 1 or 0). */
enum Report {
  Contact,
  Edge
}

/** The point on an edge, the exe's whole numbers, in game space. */
const edgePoint = (x: number, y: number, z: number): Point => ({ x, y: -fromExeY(y), z })

function segmentWalk(ground: Ground, a: Point, b: Point, report: Report): Point | null {
  const sx = Math.trunc(a.x)
  const sy = Math.trunc(toExeY(-a.y))
  const sz = Math.trunc(a.z)
  const ex = Math.trunc(b.x)
  const ey = Math.trunc(toExeY(-b.y))
  const ez = Math.trunc(b.z)
  const dx = ex - sx
  const dy = ey - sy
  const dz = ez - sz
  const sample = (x: number, z: number): number => word(sampleHeight(ground, x, z))
  // A step of +1 for a travel of 0 or more, −1 for one back (0x40BB07..0x40BB23).
  const stepX = dx < 0 ? -1 : 1
  const stepZ = dz < 0 ? -1 : 1
  const endX = cellOf(ex)
  const endZ = cellOf(ez)
  let cx = cellOf(sx)
  let cz = cellOf(sz)
  const firstX = cx
  const firstZ = cz
  let above = sample(sx, sz) < sy
  let crossed = false
  // Each axis's fraction is the one at its current cell's LOW edge.
  let fx = fraction(lowEdge(cx), sx, dx)
  let fz = fraction(lowEdge(cz), sz, dz)
  for (;;) {
    if (cx === endX + stepX && cz === endZ + stepZ) break
    if (fx >= WHOLE && fz > WHOLE) break
    if (fx < fz) {
      if (fx >= 0) {
        crossed = true
        const x = lowEdge(cx)
        const z = after(fx, dz) + sz
        const y = after(fx, dy) + sy
        const floor = sample(x, z)
        if (!above) {
          if (floor < y) above = true
        } else if (floor >= y) {
          if (report === Report.Edge) return edgePoint(x, y, z)
          const at = triangles(ground, stepX === 1 ? cx - 1 : cx, cellOf(z), a, b)
          if (at) return at
        }
      }
      cx += stepX
      fx = fraction(lowEdge(cx), sx, dx)
    } else {
      if (fz >= 0) {
        crossed = true
        const z = lowEdge(cz)
        const x = after(fz, dx) + sx
        const y = after(fz, dy) + sy
        const floor = sample(x, z)
        if (!above) {
          if (floor < y) above = true
        } else if (floor >= y) {
          if (report === Report.Edge) return edgePoint(x, y, z)
          const at = triangles(ground, cellOf(x), stepZ === 1 ? cz - 1 : cz, a, b)
          if (at) return at
        }
      }
      cz += stepZ
      fz = fraction(lowEdge(cz), sz, dz)
    }
  }
  if (!crossed) return triangles(ground, firstX, firstZ, a, b)
  if (!above || sample(ex, ez) < ey) return null
  return triangles(ground, endX, endZ, a, b)
}
