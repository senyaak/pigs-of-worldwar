// THE LINE OF THE LAST SHOT — the shot's walk's first chooser, 0x448570
// (`ai/walk.md` § The choosers): a point along the bearing the side last aimed
// on, turned a little to a random side, two thirds of a length out from the
// pig, stepped on past water, walls and mines.
//
// At a turn's first think the point is 8192 out, turned 256 to one side; each
// re-think of the turn (`[ai+0x4FC]`) turns it further and brings it nearer,
// in a cycle of seven. Before the side has aimed at all in the battle the
// exe reads a word it never wrote (`ai/walk-state.md` § `[ai+0x116]` before
// the side's first aim); the walk's patch gives it the bearing from the pig
// to its target (lib/game/walkPatch.ts, `firstBearing`).
//
// Pure: the path object, the map's cells and the brain's random stream in, a
// point and whether a path to it was found out. Coordinates are the exe's own
// whole world units.

import type { PathObject } from './pathSearch'
import { Refused, toWorld } from './pathSearch'
import type { MapCells } from './mapCells'
import { isOpen, tileOf } from './mapCells'
import { along } from './targetView'
import { found } from './thirdOfTheWay'

/** 4096/2π, the double at 0x4BC2F0 the solver turns its `atan2` into
 * 4096ths with (0x41574A). */
export const TO_UNITS = 651.8986287636712

/** A quarter turn, the double at 0x4BC2F8 the solver subtracts from
 * (`fsubr`, 0x415753). */
export const QUARTER = 1024

/** The re-think count's cycle, `idiv 7` (0x4485A5, 0x4485E1). */
const CYCLE = 7

/** The turn off the bearing per step of the count, `shl 7` (0x4485B2), and
 * its cap, 0x400 (0x4485B5..0x4485BD). */
const TURN_STEP = 128
const TURN_CAP = 0x400

/** The length's least, 5 (0x4485F9..0x4485FE), in tiles of 512 (`shl 9`,
 * 0x448614). */
const LEAST = 5
const TILE = 512

/** The double at 0x4BC6F8, −2/3: each axis of the length is multiplied by it
 * and subtracted from the pig's place (0x44867F, 0x448693, 0x4486C3,
 * 0x4486D1). */
const TWO_THIRDS = -0.6666666666666666

/** The clamp, ±0x2DFF a coordinate (0x4486A3..0x44871D). */
const CLAMP = 0x2dff

/**
 * **The solver's bearing** from one place to another, in 4096ths:
 * `1024 − atan2(dx, dz) · 4096/2π`, truncated (0x41571D..0x415767). `dx` and
 * `dz` are the differences of the two places in whole units, as the solver
 * holds them in words. What the aim stores in `[ai+0x116]` before its error.
 */
export function solverBearing(from: { x: number; z: number }, to: { x: number; z: number }): number {
  const dx = Math.trunc(to.x) - Math.trunc(from.x)
  const dz = Math.trunc(to.z) - Math.trunc(from.z)
  return Math.trunc(QUARTER - Math.atan2(dx, dz) * TO_UNITS)
}

/** What 0x448570 answers: whether a path was found, and the point it leaves
 * in `[ai+0x464]`, `[ai+0x468]` — the nearest the search came with none. */
export interface LineAnswer {
  found: boolean
  point: { x: number; z: number }
}

/**
 * **0x448570** with its second argument 0, as the shot's walk calls it.
 *
 * - `bearing` is `[ai+0x116]`, a word in 4096ths, or null for a word the
 *   exe never wrote; `count` is `[ai+0x4FC]`; `keep` is the pig walked to,
 *   `[ai+0x108]`.
 * - The bearing is turned by (`count` mod 7 + 2) × 128, at most 0x400, added
 *   when `rand` is odd and taken away when even (0x44859F..0x4485DB).
 * - The length is max(5, (8 − `count` mod 7) × 3) tiles (0x4485DB..0x448614),
 *   taken along the bearing by 0x44E620 and two thirds of each axis added to
 *   the pig's place, again while the tile there is water, a wall or a mine,
 *   until a step is clamped to ±0x2DFF (0x4486A3..0x4487B6).
 * - Then the search, (4, 1) and again (3, 0) (0x4487D9, 0x448806); with no
 *   path the point is the nearest the second came (0x448816..0x44882F).
 * - A null bearing comes only from the core without the walk's patch
 *   (lib/game/walkPatch.ts, `firstBearing`), whose search refuses every goal
 *   there is (lib/game/pathSearch.ts, `exeBounds`). Whatever word the exe
 *   read, both searches are refused and the point is the pig's own place, so
 *   the line answers that after its roll.
 */
export function shotLine(
  paths: PathObject,
  cells: MapCells,
  from: { x: number; z: number },
  bearing: number | null,
  count: number,
  keep: number | null,
  roll: () => number
): LineAnswer {
  const step = count % CYCLE
  const turn = Math.min(TURN_CAP, (step + 2) * TURN_STEP)
  // `rand % 2`: a whole number 0..1 off the stream; a roll of exactly 1 stays
  // in range.
  const odd = Math.min(1, Math.floor(roll() * 2)) !== 0
  if (bearing === null) return { found: false, point: toWorld(paths.start) }
  const yaw = (odd ? bearing + turn : bearing - turn) & 0xfff
  const length = Math.max(LEAST, (8 - step) * 3) * TILE
  const out = along(length, yaw)
  const stepX = Math.trunc(out.x * TWO_THIRDS)
  const stepZ = Math.trunc(out.z * TWO_THIRDS)
  let x = Math.trunc(from.x)
  let z = Math.trunc(from.z)
  let clamped = false
  for (;;) {
    x -= stepX
    z -= stepZ
    if (x > CLAMP || x < -CLAMP || z > CLAMP || z < -CLAMP) clamped = true
    x = Math.max(-CLAMP, Math.min(CLAMP, x))
    z = Math.max(-CLAMP, Math.min(CLAMP, z))
    if (isOpen(cells.flags(tileOf(x), tileOf(z))) || clamped) break
  }
  const goal = { x, z }
  if (found(paths.find(goal, 4, true, keep)) !== null) return { found: true, point: goal }
  const second = paths.find(goal, 3, false, keep)
  if (found(second) !== null) return { found: true, point: goal }
  const near = second === Refused.Unreached || second === Refused.Bounds ? paths.start : second.near
  return { found: false, point: toWorld(near) }
}
