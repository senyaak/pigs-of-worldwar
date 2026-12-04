// WHERE A LOBBED SHOT AT CLOSE RANGE IS THROWN FROM — 0x447FD0 and the
// direction it picks, 0x449BE0 (`ai/walk-choice.md` § The lobbed shot's spot).
//
// A pig whose shot is lobbed and whose target is within 4096 does not throw
// from where it stands: it picks one of eight directions round the target at
// random, among those whose tile a little farther out is open ground inside
// the map, takes the spot 4096 beyond the target that way, and walks a third
// of the way towards it. With no direction open it chooses nothing.
//
// Pure: the path object, the map's cells and the brain's random stream in, a
// point or nothing out.

import type { PathObject } from './pathSearch'
import type { MapCells } from './mapCells'
import { inLookRange, isOpen, tileOf } from './mapCells'
import { thirdOfTheWay } from './thirdOfTheWay'

/** The skills whose shot is lobbed: 19..34, 39..44 and 47..49 (the flag
 * 0x447B88..0x447BAB). */
export const isLobbed = (skill: number): boolean =>
  (skill >= 19 && skill <= 34) || (skill >= 39 && skill <= 44) || (skill >= 47 && skill <= 49)

/** The eight directions, x then z, the byte pairs at 0x4C2F00. */
export const DIRECTIONS: readonly { dx: number; dz: number }[] = [
  { dx: 0, dz: 1 },
  { dx: 1, dz: 1 },
  { dx: 1, dz: 0 },
  { dx: 1, dz: -1 },
  { dx: 0, dz: -1 },
  { dx: -1, dz: -1 },
  { dx: -1, dz: 0 },
  { dx: -1, dz: 1 }
]

/** 31 AIRBURST. */
const AIRBURST = 31

/** How far out the open tile is looked for: 0x1400 for 31 AIRBURST or a pig
 * in a vehicle, 0xE00 otherwise (0x447FE4..0x447FFD). */
export const lookOut = (skill: number, inVehicle: boolean): number =>
  skill === AIRBURST || inVehicle ? 0x1400 : 0xe00

/** How far beyond the target the spot is, along each axis of the direction:
 * `shl 0xC` (0x448076, 0x4480C3). */
export const BEYOND = 0x1000

/** The spot's clamp, ±0x2DFF a coordinate (0x4480CD..0x448107). */
const CLAMP = 0x2dff

/**
 * **0x449BE0**: the directions whose tile `out` units from the target, each
 * axis, is inside tiles 9..55 and open, and one of them at random — `rand`
 * modulo their count (0x449D6C..0x449D78) — or −1 with none (0x449D5F).
 * `target` is in whole world units.
 */
export function lobDirection(
  cells: MapCells,
  target: { x: number; z: number },
  out: number,
  roll: () => number
): number {
  const kept: number[] = []
  DIRECTIONS.forEach(({ dx, dz }, at) => {
    const tx = tileOf(dx * out + target.x)
    const tz = tileOf(dz * out + target.z)
    if (inLookRange(tx, tz) && isOpen(cells.flags(tx, tz))) kept.push(at)
  })
  if (kept.length === 0) return -1
  // `rand % n`: a whole number 0..n−1 off the stream; a roll of exactly 1
  // stays in range.
  return kept[Math.min(kept.length - 1, Math.floor(roll() * kept.length))]
}

/**
 * **0x447FD0, the lobbed shot's spot**: 4096 beyond the target along the
 * direction 0x449BE0 picks, clamped to ±0x2DFF, and the point a third of the
 * way there from the pig, the search leaving no pig unringed (its `keep` is 0,
 * 0x448116). Null when no direction is open (0x448056, 0x448239).
 */
export function lobSpot(
  paths: PathObject,
  cells: MapCells,
  from: { x: number; z: number },
  target: { x: number; z: number },
  skill: number,
  inVehicle: boolean,
  roll: () => number
): { x: number; z: number } | null {
  const aim = { x: Math.trunc(target.x), z: Math.trunc(target.z) }
  const at = lobDirection(cells, aim, lookOut(skill, inVehicle), roll)
  if (at < 0) return null
  const { dx, dz } = DIRECTIONS[at]
  const clamp = (v: number): number => Math.max(-CLAMP, Math.min(CLAMP, v))
  const spot = { x: clamp(aim.x + dx * BEYOND), z: clamp(aim.z + dz * BEYOND) }
  return thirdOfTheWay(paths, { x: Math.trunc(from.x), z: Math.trunc(from.z) }, spot, null)
}
