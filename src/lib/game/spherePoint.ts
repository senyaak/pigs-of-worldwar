// A SPHERE AGAINST A POINT'S TRAVEL: whether a sphere cuts the straight line a
// point travels, as the exe's sphere answers it, table roots and all.
//
// Read whole in `movement/sphere-point.md` (the disasm repo): the sphere's
// slot +0xC 0x408FC0, the inverse root 0x417E90 with its table 0x417D70, and
// the root 0x417ED0 with its table 0x417E00. Its script `sphere-point.py`
// runs the exe's own code against the model this file builds, bit for bit.
// What the player sees, where a blast's sight line meets a grenade lying
// about (lib/game/blastSight.ts):
//
// - close to the burst a grenade hides almost exactly its own disc, less a
//   pinhole at its very centre;
// - farther along the line its shadow goes erratic: where the line's length
//   falls between two of the table's steps decides it, so for some lengths the
//   shadow is a ring that thins and, past about 750 along, hides nothing, and
//   for others it is up to an eighth wider than the grenade with a hole in the
//   middle;
// - a line straight through the centre is not cut once the centre lies more
//   than the radius along it — unless the rounding leaves no offset at all,
//   which is a cut however far.
//
// That is a DEFECT of the exe (docs/facts/exe-fixes.md): the direction is
// normalised by a table root with no correction step, so it is off unit by
// −0.00185..+0.00192, and the offset from the centre keeps a sliver along the
// line. Built as the exe has it; the core carries no fix.
//
// Every quantity is a float, rounded after each single operation; only the
// sums of three squares are summed wide and rounded once
// (`movement/sphere-point.md` § The helpers). The positions are the exe's
// space, where heights are doubled (lib/game/projectileBody.ts, `exeSpace`).

import type { Vec } from './orientedBox'

const f = Math.fround

const word = new Float32Array(1)
const bitsOf = new Uint32Array(word.buffer)

/** A float's bits. */
const bits = (x: number): number => {
  word[0] = x
  return bitsOf[0]
}

/** The float of these bits. */
const float = (b: number): number => {
  bitsOf[0] = b >>> 0
  return word[0]
}

/**
 * One entry of a root table: the float 1.0 with its bits 14..23 replaced by
 * `i`, so [0.5, 1) for `i` < 512 and [1, 2) above, the bottom of its bin; its
 * root, or one over it; stored as a float and cut to ten mantissa bits
 * (`& 0x7FE000`). The exact 1.0 is stored as 0x7FE000 by the inverse's
 * builder, 0.999 where 1.0 belongs, and as 0 by the root's
 * (0x417D94..0x417DE4, 0x417E24..0x417E6E).
 */
function entry(i: number, inverse: boolean): number {
  const x = float((0x3f800000 & 0xff003fff) | ((i & 0x3ff) << 14))
  const y = inverse ? 1 / Math.sqrt(x) : Math.sqrt(x)
  if (y === 1) return inverse ? 0x7fe000 : 0
  return bits(f(y)) & 0x7fe000
}

/** The two tables, 1024 entries each: 0x4DEA00, built by 0x417D70 from the
 * world constructor (0x414F74), and 0x4DFA00, built by 0x417E00 (0x414F79). */
const INVERSE_TABLE = Uint32Array.from({ length: 1024 }, (_, i) => entry(i, true))
const ROOT_TABLE = Uint32Array.from({ length: 1024 }, (_, i) => entry(i, false))

/**
 * 0x417E90, one over the root of `x`, off the table with NO correction step:
 * the exponent `((0xBE000000 − e) >> 1) & 0x7F800000` (0x417E94..0x417EB5),
 * the mantissa the entry at the exponent's low bit and the top nine mantissa
 * bits (0x417EA1, 0x417EAE). Within about one part in a thousand.
 */
export function inverseRoot(x: number): number {
  const b = bits(x)
  const exponent = (((0xbe000000 - (b & 0x7f800000)) >>> 0) >>> 1) & 0x7f800000
  return float(exponent | INVERSE_TABLE[(b >>> 14) & 0x3ff])
}

/**
 * 0x417ED0, the root of `x`: the guess off its table (exponent
 * `((e + 0x3F800000) >> 1) & 0x7F800000`), then one Newton step
 * `s·(3 − s·s/x)·0.5` (0x417EFE..0x417F14). Of 0 it is −∞.
 */
export function root(x: number): number {
  const b = bits(x)
  const exponent = ((((b & 0x7f800000) + 0x3f800000) >>> 0) >>> 1) & 0x7f800000
  const s = float(exponent | ROOT_TABLE[(b >>> 14) & 0x3ff])
  return (3 - (s * s) / x) * s * 0.5
}

const sub = (a: Vec, b: Vec): Vec => ({ x: f(a.x - b.x), y: f(a.y - b.y), z: f(a.z - b.z) })
const scale = (v: Vec, k: number): Vec => ({ x: f(v.x * k), y: f(v.y * k), z: f(v.z * k) })
/** 0x40E670 three times, then 0x40E630 twice: ((x + y) + z), each a float. */
const dot = (a: Vec, b: Vec): number => f(f(f(a.x * b.x) + f(a.y * b.y)) + f(a.z * b.z))
/** |v|² summed x, y, z and stored once (0x40921E, 0x4094FD). */
const squareXyz = (v: Vec): number => f(v.x * v.x + v.y * v.y + v.z * v.z)
/** …summed z, y, x (0x408C70). */
const squareZyx = (v: Vec): number => f(v.z * v.z + v.y * v.y + v.x * v.x)
const isZero = (v: Vec): boolean => v.x === 0 && v.y === 0 && v.z === 0
const asFloats = (v: Vec): Vec => ({ x: f(v.x), y: f(v.y), z: f(v.z) })

/**
 * Whether the sphere of `radius` about `centre` cuts the travel from `start`
 * to `point`: the answer of 0x408FC0 handed a start (`movement/sphere-point.md`
 * § The routine).
 *
 * - The point has not moved: a cut when it is strictly within the radius
 *   (0x409192, 0x40919B..0x4091AA).
 * - The direction `N` is the travel times the table's inverse root of its
 *   length squared (0x40921E..0x409272); `L` and `t` are the travel and the
 *   centre measured along it, and `W` the centre's offset from the line,
 *   `V − t·N` (0x40929D..0x40940E).
 * - `W` exactly zero: a cut, always, with no test of the radius or the ends
 *   (0x409473..0x4094EE).
 * - Else `d`, the centre's distance from the line measured along `W` made
 *   unit by the same table root, and `q = r² − d²`: below 0 or unordered, no
 *   cut (0x409636); its root `s` (0 gives −∞, which fails both ends).
 * - A cut when the line enters at `t − s` or leaves at `s + t` strictly
 *   between its ends, 0 and `L` (0x409666..0x409698, 0x40981E..0x409854).
 */
export const sphereCutsTravel = (start: Vec, point: Vec, centre: Vec, radius: number): boolean =>
  sphereTravelHit(start, point, centre, radius) !== null

/** `S + τ·N`, each product stored, then each sum (0x40E6B0 ×3, 0x40E630 per
 * component, 0x40969E..0x4097F0). */
const along = (S: Vec, N: Vec, tau: number): Vec => {
  const step = scale(N, tau)
  return { x: f(S.x + step.x), y: f(S.y + step.y), z: f(S.z + step.z) }
}

/**
 * …and WHERE: the point 0x408FC0 writes to the record's `+0xC` on a cut, or
 * null (`movement/sphere-point.md` § The routine): the crossing `S + τ·N` at
 * `t − s` or else `s + t`; `S + t·N` on the arm with no offset (0x409473); the
 * point itself when it has not moved (0x409192).
 */
export function sphereTravelHit(start: Vec, point: Vec, centre: Vec, radius: number): Vec | null {
  const S = asFloats(start)
  const P = asFloats(point)
  const C = asFloats(centre)
  const r = f(radius)
  const D = sub(P, S)
  const V = sub(C, S)
  if (isZero(D)) return f(root(squareZyx(V))) < r ? P : null
  const N = scale(D, inverseRoot(squareXyz(D)))
  const L = dot(D, N)
  const t = dot(V, N)
  const W = sub(V, scale(N, t))
  if (isZero(W)) return along(S, N, t)
  const d = dot(V, scale(W, inverseRoot(squareXyz(W))))
  const q = f(f(r * r) - f(d * d))
  if (!(q >= 0)) return null
  const s = f(root(q))
  const enters = f(t - s)
  if (enters > 0 && enters < L) return along(S, N, enters)
  const leaves = f(s + t)
  return leaves > 0 && leaves < L ? along(S, N, leaves) : null
}
