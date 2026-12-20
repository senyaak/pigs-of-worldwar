// THE SCOPE'S RAY: how far the SNIPER RIFLE's creeping zoom may go.
//
// `[exe]` `weapons/fire/scope-zoom-limit.md` (the disasm repo; every number
// below is run on the exe by its script `scope-zoom-limit.py`). Each frame the
// zoom creeps it asks 0x4A0550 for its limit (lib/game/zoom.ts): a ray of 8192
// from the camera down the sights, and the distance to what it meets first, or
// −1 for nothing. What the player sees:
//
// - the ray stops at every body on the map's object grid that has a box or a
//   sphere and is not a blast's phantom: a building, a vehicle, a pig, a
//   crate, a prop, a ball in the air or lying about (0x4082C0); a null point —
//   a gun's round, a dart — never;
// - the ground alone never stops it: it counts only when it is nearer than a
//   body the ray also meets, and then at the first 512 line where the walk
//   finds the ray in it (0x407FF0, 0x408122, 0x408257);
// - near the map's axes, where the ray drifts toward +x or +z, the object walk
//   ends short and bodies beyond about 2000..4000 are not asked: a DEFECT of
//   the exe, built as it has it (docs/facts/exe-fixes.md; `gridWalk`);
// - in a network game no ray is cast (0x4A0550..0x4A055F).
//
// Pure. Worked in the exe's space as lib/game/projectileBody.ts keeps it:
// across as it is, heights doubled, Y-down.

import { boxEntry } from './boxEntry'
import { filedIn } from './filingGrid'
import { groundEdge } from './groundSegment'
import type { Ground } from './groundSegment'
import type { Vec } from './orientedBox'
import type { Point } from './pose'
import type { ProjectileBody } from './projectileBody'
import { root, sphereTravelHit } from './spherePoint'
import { ANGLE_UNITS } from './targeting'
import { fromExeY, toExeY } from './terrain'

/** The ray's length, `[0x4BD678]` = 8192.0 (0x4A06B0, 0x4A06F1, 0x4A06F9). */
export const SCOPE_REACH = 8192

/** 0x4A0550's answer when nothing stops the ray, or no ray is cast. */
export const NOTHING_HIT = -1

/** What the ray can meet: the bodies filed on the grid, each its collider in
 * the exe's space. A null point is handed in like the rest and passed over,
 * as 0x4082C0 passes over a disabled shape (`[shape+8] & 8`, 0x408364). */
export interface ScopeWorld {
  /** 0x51ABC8: the battle is played between machines (docs/netplay.md). */
  network: boolean
  /** The ground the walk reads (lib/game/groundSegment.ts). */
  ground: Ground
  /** Every body on the grid with its collider: a box, a sphere or a null
   * point. A blast's phantom is none of them in the remake. */
  bodies(): readonly ProjectileBody[]
}

/** Where the camera stands and which way it looks. */
export interface ScopeSight {
  /** The camera's position, game space (lib/game/scopeEye.ts). */
  eye: Point
  /** `[cam+0x88]` and `[cam+0x8C]`, 4096ths: the pitch, up positive, and the
   * yaw, 0 along +x and 0x400 along +z. */
  pitch: number
  yaw: number
}

/** A body the walk kept: where the ray met it and how far along. */
export interface ScopeHit {
  point: Vec
  t: number
}

const f = Math.fround

/** A table entry of `[0x51C4F8]`: cos at +0, sin at +0x8000, the angle
 * `i · 2π · 1/4096` (0x44E14B, 0x44E151; `scanner/map-view.md`). */
const turnOf = (i: number): number => ((i & (ANGLE_UNITS - 1)) * 2 * Math.PI) / ANGLE_UNITS

/**
 * 0x4A0550: the limit the zoom is held to — the whole-number distance to
 * what the ray meets first, or `NOTHING_HIT`.
 *
 * The start is the camera's position made whole (0x4A0723, 0x4A0745,
 * 0x4A0751); the end is the start plus 8192 times
 * `(cos yaw · cos pitch, sin pitch, sin yaw · cos pitch)`, each product stored
 * as a float (0x4A06B0..0x4A0714). The distance is the square root of the
 * three squared differences to the hit made whole, truncated (0x4A0817..
 * 0x4A0851, 0x44E850).
 */
export function scopeAnswer(world: ScopeWorld, sight: ScopeSight): number {
  if (world.network) return NOTHING_HIT
  const up = Math.trunc(toExeY(-sight.eye.y))
  const start: Vec = { x: Math.trunc(sight.eye.x), y: -up, z: Math.trunc(sight.eye.z) }
  const pitch = turnOf(sight.pitch)
  const yaw = turnOf(sight.yaw)
  const end: Vec = {
    x: f(start.x + f(Math.cos(yaw) * Math.cos(pitch) * SCOPE_REACH)),
    y: -f(up + f(Math.sin(pitch) * SCOPE_REACH)),
    z: f(start.z + f(Math.sin(yaw) * Math.cos(pitch) * SCOPE_REACH))
  }
  const point = rayTest(world, start, end)
  if (point === null) return NOTHING_HIT
  const dx = Math.trunc(point.x) - start.x
  const dy = Math.trunc(point.y) - start.y
  const dz = Math.trunc(point.z) - start.z
  return Math.trunc(Math.sqrt(dx * dx + dy * dy + dz * dz))
}

/**
 * 0x407FF0: the ground's walk with a fourth argument of 0 and the object walk;
 * no body on the ray answers nothing whatever the ground said (0x408122); a
 * body and no ground answers the body (0x40812A); both, the ground when it is
 * strictly nearer (0x408136..0x408273).
 */
function rayTest(world: ScopeWorld, start: Vec, end: Vec): Vec | null {
  const body = gridWalk(start, end, cellAsker(world.bodies(), start, end))
  if (body === null) return null
  const ground = groundEdge(world.ground, gameOf(start), gameOf(end))
  if (ground === null) return body.point
  const at: Vec = { x: ground.x, y: toExeY(ground.y), z: ground.z }
  return square(at, start) < square(body.point, start) ? at : body.point
}

/** A point of the exe's space in game space: the height halved back. */
const gameOf = (v: Vec): Point => ({ x: v.x, y: fromExeY(v.y), z: v.z })

const square = (a: Vec, b: Vec): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2

/** The grid's side, and its cell, `(c + 0x4000) >> 11` (0x407C76..0x407CC8;
 * lib/game/filingGrid.ts). */
const GRID = 16
const cellOf = (c: number): number => (c + 0x4000) >> 11
/** A cell's LOWER edge, `(cell − 8) × 2048` (0x407CFA..0x407D00). */
const lowEdge = (cell: number): number => (cell - 8) << 11
/** The fraction, in 1/4096 of the travel, at which `edge` is met: shifted up
 * 12 and divided, `idiv` truncating; 0x7FFFFFFF on an axis the ray does not
 * move along (0x407D03..0x407D44). */
const fraction = (edge: number, start: number, d: number): number =>
  d === 0 ? 0x7fffffff : Math.trunc(((edge - start) * 0x1000) / d)
/** No cell remembered yet (0x407DDA..0x407DF5). */
const NONE = -100

/**
 * 0x407C30: the walk over the map's object grid along the ray, in x and z
 * only, asking each cell once and keeping the nearest hit.
 *
 * At each of its cells it asks the 3 × 3 around it, those off the grid and
 * those already asked skipped (0x407E4E..0x407F2E); a hit strictly nearer
 * than the best is kept with the walk's cell of the moment (0x407ECE..
 * 0x407F0B). It stops when the walk's cell is two or more from that one on
 * either axis (0x407E10..0x407E48), when the ray has no length across after
 * the first ring (0x407F3C..0x407F4A), or when the cell on an axis steps past
 * the end's (0x407FAA..0x407FC4).
 *
 * Each axis steps by the sign of the travel, the smaller fraction first, a
 * tie to z (0x407F4C..0x407FA6). The edge is the cell's LOWER one at the start
 * and after each step (0x407F62..0x407F78, 0x407F8C..0x407FA2): the edge
 * ahead for a step down, **the edge already behind for a step up**, so on an
 * axis the ray runs along upward the walk's cell runs one ahead of the ray's
 * and the walk ends when the ray enters the end's cell. That is the exe's
 * defect (docs/facts/exe-fixes.md).
 */
export function gridWalk(start: Vec, end: Vec, ask: (col: number, row: number) => ScopeHit | null): ScopeHit | null {
  const sx = Math.trunc(start.x)
  const sz = Math.trunc(start.z)
  const ex = Math.trunc(end.x)
  const ez = Math.trunc(end.z)
  const dx = ex - sx
  const dz = ez - sz
  const stepX = dx < 0 ? -1 : 1
  const stepZ = dz < 0 ? -1 : 1
  const endX = cellOf(ex)
  const endZ = cellOf(ez)
  let cx = cellOf(sx)
  let cz = cellOf(sz)
  let fx = fraction(lowEdge(cx), sx, dx)
  let fz = fraction(lowEdge(cz), sz, dz)
  const asked = new Set<number>()
  let best: ScopeHit | null = null
  let bestT = f(2 ** 31)
  let keptX = NONE
  let keptZ = NONE
  for (;;) {
    if (keptX !== NONE && (Math.abs(cx - keptX) > 1 || Math.abs(cz - keptZ) > 1)) break
    for (let col = cx - 1; col <= cx + 1; col++) {
      if (col < 0 || col >= GRID) continue
      for (let row = cz - 1; row <= cz + 1; row++) {
        if (row < 0 || row >= GRID || asked.has(col * GRID + row)) continue
        asked.add(col * GRID + row)
        const hit = ask(col, row)
        if (hit === null || !(hit.t < bestT)) continue
        best = hit
        bestT = hit.t
        keptX = cx
        keptZ = cz
      }
    }
    if (dx === 0 && dz === 0) break
    if (fx < fz) {
      cx += stepX
      fx = fraction(lowEdge(cx), sx, dx)
    } else {
      cz += stepZ
      fz = fraction(lowEdge(cz), sz, dz)
    }
    if (cx === endX + stepX || cz === endZ + stepZ) break
  }
  return best
}

/**
 * 0x4082C0 for every cell: the bodies filed there, each asked by the null
 * point standing at the ray's end — the candidate's own slot against a point
 * (0x408387 → 0x408490): a box where the ray goes into it from outside, or
 * the end if that is inside it (lib/game/boxEntry.ts, 0x403ED0); a sphere by
 * its slot, table roots and all (lib/game/spherePoint.ts, 0x408FC0); a null
 * point never (0x408364). The distance is `|point − start|` by the table root
 * (0x408392..0x408403); the cell's first hit is kept, a later one only when
 * nearer (0x408411..0x408447).
 */
function cellAsker(bodies: readonly ProjectileBody[], start: Vec, end: Vec): (col: number, row: number) => ScopeHit | null {
  const filed = new Map<number, ProjectileBody[]>()
  for (const body of bodies) {
    if ('point' in body) continue
    const centre = 'sphere' in body ? body.sphere : body.box.centre
    const cell = filedIn(centre.x, centre.z)
    if (cell === null) continue
    const key = cell.col * GRID + cell.row
    const list = filed.get(key)
    if (list === undefined) filed.set(key, [body])
    else list.push(body)
  }
  return (col, row) => {
    let kept: ScopeHit | null = null
    for (const body of filed.get(col * GRID + row) ?? []) {
      const point = 'sphere' in body ? sphereTravelHit(start, end, body.sphere, body.radius) : 'box' in body ? boxEntry(body.box, start, end) : null
      if (point === null) continue
      const t = f(root(f(square(point, start))))
      if (kept === null || t < kept.t) kept = { point, t }
    }
    return kept
  }
}
