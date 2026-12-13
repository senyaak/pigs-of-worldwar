// The flood: one water level for the whole map, and its shore fitted.
//
// `[exe]` `terrain/gen-ground.md` § The flood and `water/drawing.md` § The water
// level is the level generator's: "Setting Water Level." 0x451C10, read whole to
// 0x451E25; then fitting water 0x451B20 (`terrain/gen-codes.md` § Fitting water,
// read whole to 0x451C05).
//
// Pure: the work buffer and the stream in, the level out.

import type { CrtRand } from './crtRand'
import { fitTile } from './fit'
import type { GenSettings } from './genFile'
import { FLOOR } from './heights'
import { Code, GenWork, SIDE } from './work'

/** The flood runs only when the `.GEN`'s `TOTAL` is over this (0x451C3F). */
export const FLOOD_TOTAL = 24

/** The middle the level is fitted to: columns and rows 8..56, 49×49 tiles (0x451C84..0x451CD3). */
const MIDDLE_FROM = 8
const MIDDLE_TILES = 49

/** Whether every corner of tile (c, r) is at or under `level`. */
function under(work: GenWork, c: number, r: number, level: number): boolean {
  return (
    work.height(c, r) <= level && work.height(c + 1, r) <= level && work.height(c, r + 1) <= level && work.height(c + 1, r + 1) <= level
  )
}

/**
 * The level: a search between 1000 and the ceiling for the level that puts
 * `water·2401/13` of the middle's tiles under it, ending when the two bounds
 * are within 1 (0x451C4A..0x451CF3). The last midpoint is the level.
 */
export function waterLevel(work: GenWork, water: number, ceiling: number): number {
  const target = Math.trunc((water * 2401) / 13)
  let lo = FLOOR
  let hi = ceiling
  let mid: number
  do {
    mid = Math.trunc((lo + hi) / 2)
    let count = 0
    for (let c = MIDDLE_FROM; c < MIDDLE_FROM + MIDDLE_TILES; c++) {
      for (let r = MIDDLE_FROM; r < MIDDLE_FROM + MIDDLE_TILES; r++) if (under(work, c, r, mid)) count++
    }
    if (count < target) lo = mid
    else hi = mid
  } while (Math.abs(hi - lo) > 1)
  return mid
}

/**
 * The flood, 0x451C10: the level fitted, every vertex under it raised to it
 * (0x451D0C..0x451D33), every tile of columns and rows 0..64 whose four corners
 * are at it given code 0xB and turn `rand % 7`, column by column
 * (0x451D57..0x451DD2); a flooded tile of row 0 marks the tile above it, one of
 * column 0 the tile left of it (0x451DD4..0x451E15); then fitting water. Answers
 * the level, or null when `TOTAL` is 24 or less and nothing is flooded.
 */
export function flood(work: GenWork, rand: CrtRand, settings: GenSettings, water: number, ceiling: number): number | null {
  if (settings.total <= FLOOD_TOTAL) return null
  const level = waterLevel(work, water, ceiling)
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) if (work.height(c, r) < level) work.setHeight(c, r, level)
  }
  for (let c = 0; c < SIDE - 1; c++) {
    for (let r = 0; r < SIDE - 1; r++) {
      if (under(work, c, r, level)) {
        work.setCode(c, r, Code.Flood)
        work.setTurn(c, r, rand.below(7))
      }
    }
  }
  for (let c = 0; c < SIDE - 1; c++) if (work.code(c, 0) === Code.Flood) work.setCode(c, -1, Code.Flood)
  for (let r = 0; r < SIDE - 1; r++) if (work.code(0, r) === Code.Flood) work.setCode(-1, r, Code.Flood)
  fitWater(work, rand, settings.joins)
  return level
}

/**
 * 0x4514E0(col, row, value): whether any of the eight neighbours holds neither
 * `value` nor 0xC8 (read whole to 0x45162A).
 */
export function bordersOther(work: GenWork, col: number, row: number, value: number): boolean {
  for (const [dc, dr] of EIGHT) {
    const code = work.code(col + dc, row + dr)
    if (code !== value && code !== Code.ToFit) return true
  }
  return false
}

/** The eight neighbours in 0x4514E0's order: the row above, the two beside, the row below. */
const EIGHT: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
]

/**
 * Fitting water, 0x451B20: every flooded tile of columns and rows 0..64 with a
 * neighbour that is neither 0xB nor 0xC8 is a coast tile; 0x451A80 gives each
 * of its empty neighbours inside 0..65 the code `JOINS[2]` (the number after the
 * `JOINS` past `+2`, 0x451B34..0x451B4E) and the tile itself 0xC8; then every
 * 0xC8 of 0..64 is fitted with the flood's pieces 10..15 (0x451BAB..0x451BE5).
 */
function fitWater(work: GenWork, rand: CrtRand, joins: readonly number[]): void {
  const shore = joins[2]
  for (let c = 0; c < SIDE - 1; c++) {
    for (let r = 0; r < SIDE - 1; r++) {
      if (work.code(c, r) !== Code.Flood || !bordersOther(work, c, r, Code.Flood)) continue
      for (let nc = c - 1; nc <= c + 1; nc++) {
        if (nc < 0 || nc >= SIDE) continue
        for (let nr = r - 1; nr <= r + 1; nr++) {
          if (nr >= 0 && nr < SIDE && work.code(nc, nr) === Code.Empty) work.setCode(nc, nr, shore)
        }
      }
      work.setCode(c, r, Code.ToFit)
    }
  }
  for (let c = 0; c < SIDE - 1; c++) {
    for (let r = 0; r < SIDE - 1; r++) if (work.code(c, r) === Code.ToFit) fitTile(work, rand, joins, c, r, 10)
  }
}
