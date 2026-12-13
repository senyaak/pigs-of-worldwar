// The water a map shows: ONE grid under the whole map, the library's own
// (`water/drawing.md` in the disasm repo). Pure — the numbers the scene draws
// it from (three/waterGrid.ts), off the parsed map and the battle clock.
//
// `[exe]` There is no water level on a shipped map. The ground is drawn as its
// PMG holds it, every tile whose texture is all-translucent (kind 2,
// lib/game/watermask.ts) is skipped by the ground batcher (dll 0x10003892,
// 0x10003B3D), and in their place the player looks through to one grid of
// 33×33 records, 1024 apart, under the whole map (setup dll 0x1000B330, drawn
// every picture by 0x1000B440): its border ring at the map's lowest vertex,
// its inside 256 under that, its inside drifting along z and every record
// swaying across the ground on the battle clock (dll 0x10013F20).

import type { TerrainBlock } from '../formats/pmg'
import { HEIGHT_SCALE, SWAMP_TILE, fromExeY } from './terrain'
import { SOLID_KIND, textureKind } from './watermask'
import type { TerrainArt } from './watermask'

/** The ripple the grid wears: `wat02`, never `wat01` — the grid's UVs are
 * cell (1, 0) of ground page 0, where the map loader's second TIM lands
 * (`water/drawing.md` § The ripple TIMs, dll 0x1000B3D2..0x1000B3F2; the name
 * at exe 0x4DB114, loaded at 0x4A5416). */
export const WATER_ART = 'Language/Tims/wat02.tim'

/** Records a side (dll 0x1000B356..0x1000B425: 33 rows of 33). */
export const GRID_SIDE = 33
/** The distance between two records, both ways (0x400, dll 0x1000B3D7, 0x1000B413). */
export const GRID_STEP = 1024
/** The first record's x (dll 0x1000B36B, `ecx − 0x4000`). */
export const GRID_X0 = -16384
/** The first record's z (dll 0x1000B35A, `0xFFFFC004`). */
export const GRID_Z0 = -16380
/** How far the grid's inside lies under its border: 256 in the exe's doubled
 * space (`[0x10020164]` = 256.0, dll 0x1000B39B..0x1000B3A7). */
export const GRID_DIP = fromExeY(256)

/** z an inside record moves a picture: `fsub` of −4.0 (`[0x10020168]`, dll 0x1000B4D0). */
export const DRIFT_STEP = 4
/** …and set back by this whenever its truncated z is a whole multiple of 1024
 * (`and eax,3FFh`, dll 0x1000B4EA; `[0x1002016C]` = 1020, 0x1000B4F9): from
 * −16380 + 1024k that is every 255 pictures. */
export const DRIFT_BACK = 1020
export const DRIFT_PERIOD = DRIFT_BACK / DRIFT_STEP

/** The sway across x and across z, for a record of weight 1 (`[0x1002F074]` =
 * 128, `[0x1002F078]` = 100, dll 0x10013F78, 0x10013FC0). */
export const SWAY_X = 128
export const SWAY_Z = 100

/** The battle clock's hundredths in one picture: the exe draws one picture
 * after each 40 ms step it runs (`scale/frame-rate.md`, 0x47FC49; nothing due,
 * no step and no picture, 0x47FB0A). */
export const CLOCK_PER_PICTURE = 4

/** A diffuse colour, the bytes the draw hands the device. */
export interface Diffuse {
  a: number
  r: number
  g: number
  b: number
}

/** The grid's diffuse with its colour byte 0, and with 0x1F, the swamp's
 * (dll 0x1000B649..0x1000B676: `0x808484FF`, or `0x8000FF00`). The colour
 * multiplies `wat02`, and the alpha blends it half over what lies behind. */
export const WATER_TINT: Diffuse = { a: 0x80, r: 0x84, g: 0x84, b: 0xff }
export const SWAMP_TINT: Diffuse = { a: 0x80, r: 0x00, g: 0xff, b: 0x00 }

/**
 * What the library carries from one map to the next, for the whole run — two
 * defects of the exe's (docs/facts/exe-fixes.md), built as it has them:
 *
 * - `water`, `[0x1004D634]`: raised by `afSetMap` when any tile wears art of
 *   kind 1 or 2 (dll 0x100027B6..0x100027C1), its one writer, which never
 *   lowers it. Once a watery map has been played, every later map builds and
 *   draws the grid, under its ground where it has no water.
 * - `swamp`, the grid's colour byte: written 0x1F only on a map with a tile of
 *   masked type 11 (dll 0x1000B3B3..0x1000B3CB) and cleared by nothing, so
 *   every later map's water is green.
 */
export interface WaterRun {
  water: boolean
  swamp: boolean
}

export const createWaterRun = (): WaterRun => ({ water: false, swamp: false })

/** The grid as a map comes up on it: whether it is built and drawn, and green. */
export interface WaterLook {
  drawn: boolean
  green: boolean
}

/** `afSetMap`'s two tests over the map's tiles, folded into the run. */
export function enterMap(
  run: WaterRun,
  blocks: readonly TerrainBlock[],
  textures: readonly Pick<TerrainArt, 'palette'>[]
): WaterLook {
  const kinds = textures.map((art) => textureKind(art.palette))
  for (const block of blocks) {
    for (const tile of block.tiles) {
      // Kind 1 or 2 — "not 0" (dll 0x100027B6). A tile naming no texture the
      // map carries has no kind to test.
      const kind = kinds[tile.texture]
      if (kind !== undefined && kind !== SOLID_KIND) run.water = true
      // The masked type, as everywhere (dll 0x1000278E..0x1000279F).
      if ((tile.type & 0x1f) === SWAMP_TILE) run.swamp = true
    }
  }
  return { drawn: run.water, green: run.swamp }
}

/** The map's LOWEST vertex, elevation up-positive: `afSetMap` keeps the least
 * height it stores (dll 0x10002545..0x10002556), over every vertex of the map,
 * reset for each battle by `afIfaceInit` (dll 0x1000FD9C; called by the
 * battle's loader, exe 0x486188). */
export function lowestElevation(blocks: readonly TerrainBlock[]): number {
  let lowest = Number.POSITIVE_INFINITY
  for (const block of blocks) for (const height of block.heights) if (height < lowest) lowest = height
  return lowest * HEIGHT_SCALE
}

/** Is record (row, col) on the border ring — the records the drift leaves
 * alone and the setup puts at the lowest vertex (dll 0x1000B379..0x1000B399)? */
export const onBorder = (row: number, col: number): boolean =>
  row === 0 || col === 0 || row === GRID_SIDE - 1 || col === GRID_SIDE - 1

/** How many pictures the exe has drawn by this battle clock (whole hundredths). */
export const picturesBy = (clock: number): number => Math.floor(clock / CLOCK_PER_PICTURE)

/** How far an inside record has drifted along +z after this many pictures: 0,
 * 4, … 1016 and back to 0 every 255 (dll 0x1000B4C2..0x1000B513). */
export const driftAfter = (pictures: number): number => DRIFT_STEP * (pictures % DRIFT_PERIOD)

/** One entry of the library's 4096-a-turn tables (cos at dll 0x11ADA2E0, sin at
 * 0x11B66050), the index truncated and kept to 12 bits (dll 0x10013F7E..0x10013F92). */
const turnOf = (index: number): number => (2 * Math.PI * (Math.trunc(index) & 0xfff)) / 4096

/**
 * How far a record of weight 1 at this x is swayed off its place at this
 * battle clock, in whole hundredths (`[0x10032C28]`, the clock `[0x520878]`
 * the exe hands `DisplayCurrentHole`): across x by 128 · cos of
 * `(4t mod 4095) + x + 16384`, across z by 100 · sin of `(2t mod 4095) + x +
 * 16384` — both phases run along x, and the height is left as it is
 * (dll 0x10013F3A..0x10013FF0).
 */
export function swayAt(clock: number, x: number): { x: number; z: number } {
  return {
    x: SWAY_X * Math.cos(turnOf(((4 * clock) % 4095) - GRID_X0 + x)),
    z: SWAY_Z * Math.sin(turnOf(((2 * clock) % 4095) - GRID_X0 + x))
  }
}

/** The grid's records at one battle clock, row by row along z: where each is
 * DRAWN — drifted and swayed — with its elevation, up-positive. */
export interface GridRecords {
  x: Float64Array
  z: Float64Array
  elevation: Float64Array
}

export function gridRecords(lowest: number, clock: number): GridRecords {
  const count = GRID_SIDE * GRID_SIDE
  const records: GridRecords = {
    x: new Float64Array(count),
    z: new Float64Array(count),
    elevation: new Float64Array(count)
  }
  const drift = driftAfter(picturesBy(clock))
  for (let row = 0; row < GRID_SIDE; row++) {
    for (let col = 0; col < GRID_SIDE; col++) {
      const at = row * GRID_SIDE + col
      const x = GRID_X0 + col * GRID_STEP
      const border = onBorder(row, col)
      const sway = swayAt(clock, x)
      records.x[at] = x + sway.x
      records.z[at] = GRID_Z0 + row * GRID_STEP + (border ? 0 : drift) + sway.z
      records.elevation[at] = border ? lowest : lowest - GRID_DIP
    }
  }
  return records
}
