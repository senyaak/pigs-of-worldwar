// A sphere against the ground: where the heightfield touches a body whose
// collider is a sphere — a thrown grenade's, radius 64 — and with what normal
// (`movement/heightfield-sphere.md`: the heightfield's sphere slot 0x40AB10
// and the nearest point 0x40C420).
//
// - Inside the step, a centre less than the radius above the ground under it
//   is first lifted STRAIGHT UP to the ground plus the radius less one
//   (0x40ABE9..0x40AC2B): x and z are left alone.
// - The contact is then the nearest point of the ground's surface to the
//   centre, if it is nearer than the radius: over every tile the sphere spans
//   (0x40AC5C..0x40ACDC), the nearest point of each tile's two triangles
//   (0x40C420), the nearest of them kept (0x40ADDA..0x40AE20). Its normal is
//   the triangle's own upward one when the point is inside a face
//   (0x40DBC8), and the direction from the point to the centre on an edge or
//   a corner — so the contact point always lies along the normal from the
//   centre, on a slope as on the flat.
//
// Pure, game space (Y-down).

import { TILE_STEP } from '../formats/pmg'
import type { Velocity } from './ballistics'
import type { Touch } from './contactResponse'
import type { Point } from './pose'
import type { TerrainQuery } from './terrain'

/** What `touchGround` finds: the touch the response takes
 * (lib/game/contactResponse.ts) and the point itself, where the tile's
 * material is read (0x40AEB6..0x40AECB). */
export interface SphereTouch {
  touch: Touch
  point: Point
}

const sub = (a: Point, b: Point): Velocity => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Velocity, b: Velocity): number => a.x * b.x + a.y * b.y + a.z * b.z
const along = (a: Point, d: Velocity, t: number): Point => ({ x: a.x + d.x * t, y: a.y + d.y * t, z: a.z + d.z * t })

/** Straight up out of flat ground: up is −y in game space. 0x40AB10's answer
 * for a point AT the centre too (0x40CD85..0x40CDBC). */
const UP: Velocity = { x: 0, y: -1, z: 0 }

/**
 * The lift (0x40ABE9..0x40AC2B): a centre less than `radius` above the ground
 * under it is put at the ground plus `radius − 1`, straight up; any other is
 * left where it is. The exe compares whole numbers; this compares the
 * remake's heights as they are.
 */
export function liftCentre(query: TerrainQuery, centre: Point, radius: number): Point {
  const ground = query.height(centre.x, centre.z)
  // Y-down: the centre is `ground − y` above the ground.
  if (ground - centre.y >= radius) return centre
  return { x: centre.x, y: ground - (radius - 1), z: centre.z }
}

/** The nearest point of the triangle `a b c` to `p`, and whether it lies
 * inside the face rather than on an edge or a corner. */
export function nearestOnTriangle(p: Point, a: Point, b: Point, c: Point): { point: Point; face: boolean } {
  const ab = sub(b, a)
  const ac = sub(c, a)
  const ap = sub(p, a)
  const d1 = dot(ab, ap)
  const d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return { point: a, face: false }
  const bp = sub(p, b)
  const d3 = dot(ab, bp)
  const d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return { point: b, face: false }
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return { point: along(a, ab, d1 / (d1 - d3)), face: false }
  const cp = sub(p, c)
  const d5 = dot(ab, cp)
  const d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return { point: c, face: false }
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return { point: along(a, ac, d2 / (d2 - d6)), face: false }
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return { point: along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))), face: false }
  }
  const scale = 1 / (va + vb + vc)
  return { point: along(along(a, ab, vb * scale), ac, vc * scale), face: true }
}

/** A triangle's own normal, the upward one: 0x40C420's points up for any
 * heights (its `y` is 512·512 over the two edges' lengths). */
function faceNormal(a: Point, b: Point, c: Point): Velocity {
  const u = sub(b, a)
  const v = sub(c, a)
  const n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x }
  const length = Math.sqrt(dot(n, n))
  // Y-down: up is a negative y.
  const sign = n.y > 0 ? -1 : 1
  return { x: (n.x * sign) / length, y: (n.y * sign) / length, z: (n.z * sign) / length }
}

/**
 * Where the ground touches a sphere of `radius` at `centre`, or null when no
 * point of it is nearer than the radius (0x40AE4A..0x40AE56). Call it on the
 * centre `liftCentre` has already seated.
 */
export function touchGround(query: TerrainQuery, centre: Point, radius: number): SphereTouch | null {
  let best = radius
  let found: { point: Point; normal: Velocity } | null = null
  const first = (v: number): number => Math.floor((v - radius) / TILE_STEP)
  const last = (v: number): number => Math.floor((v + radius) / TILE_STEP)
  // Outer loop x, inner z (0x40AE39, 0x40AE28); each tile's two halves.
  for (let i = first(centre.x); i <= last(centre.x); i++) {
    for (let j = first(centre.z); j <= last(centre.z); j++) {
      const corners = query.tileCorners((i + 0.5) * TILE_STEP, (j + 0.5) * TILE_STEP)
      if (corners === null) continue
      const { low, alongX, alongZ, far } = corners
      // Cut along low–far, V0–V3: `V2 V0 V3` first, then `V1 V0 V3`
      // (0x40C4DD..0x40C628, 0x40C62D, 0x40DCEA).
      for (const [a, b, c] of [
        [alongX, low, far],
        [alongZ, low, far]
      ]) {
        const near = nearestOnTriangle(centre, a, b, c)
        const gap = sub(centre, near.point)
        const distance = Math.sqrt(dot(gap, gap))
        // Strictly nearer than the best so far, which starts at the radius.
        if (distance >= best) continue
        best = distance
        found = {
          point: near.point,
          normal: near.face
            ? faceNormal(a, b, c)
            : distance > 0
              ? { x: gap.x / distance, y: gap.y / distance, z: gap.z / distance }
              : UP
        }
      }
    }
  }
  if (found === null) return null
  return { touch: { normal: found.normal, lever: sub(found.point, centre) }, point: found.point }
}
