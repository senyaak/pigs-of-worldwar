// THE MAP'S CELLS AS THE COMPUTER READS THEM — the 64 × 64 tiles of 512,
// each a 20-byte cell of the map: the stored height word at `+0` and the tile
// flag byte at `+0xE` (`terrain/notes.md`, `terrain/height.md`). The lob's
// spot and the high ground look round a point tile by tile and read these
// directly (`ai/walk-choice.md` § The lobbed shot's spot, § The high ground).
//
// The tile of a coordinate is `(v + 0x4000) / 512`, a signed division that
// rounds towards zero (the `cdq; and edx, 0x1FF; add; sar 9` of 0x449C6C,
// 0x447283). Tile (tx, tz) runs +x with tx and +z with tz, the way the remake's
// tiles do; its cell is `tx + 64·(63 − tz)` in the exe's array, and the height
// at its `+0` is the vertex at the tile's low-x, HIGH-z corner, because
// `Map::SampleHeight` counts its rows down z (0x4A5140).
//
// Pure: a terrain in, numbers out.

import type { TerrainQuery } from './terrain'

export interface MapCells {
  /** The tile's flag byte: the type in bits 0..4, water 5, a mine 6, a wall
   * 7 (`terrain/notes.md`). 0 off the map. */
  flags(tx: number, tz: number): number
  /** The cell's stored height word, up-positive: half the PMG's own number,
   * toward zero (0x4A568B..0x4A5698). */
  height(tx: number, tz: number): number
}

/** A tile's width, world units. */
const TILE = 512
/** World 0 is tile 32's low edge. */
const ORIGIN = 0x4000

/** The tile a whole world coordinate is on, the exe's way. */
export const tileOf = (v: number): number => Math.trunc((v + ORIGIN) / TILE)

/** A tile's low corner, world units: `(t − 0x20) × 512` (0x447603..0x44760C,
 * 0x448493..0x4484B6). */
export const cornerOf = (t: number): number => (t - 0x20) * TILE

/** Inside the tiles the choosers look at: 9..55 both ways (`t > 8` and
 * `t < 0x38`, 0x449CA0..0x449CBE, 0x447339..0x447357, 0x4474DD..0x4474FB). */
export const inLookRange = (tx: number, tz: number): boolean => tx > 8 && tx < 0x38 && tz > 8 && tz < 0x38

/** Terrain types 4 and 0xB, the two waters (`and 0x1F`, then the two
 * compares: 0x449CE4..0x449CEF). */
const WATER_TYPES = new Set([4, 0xb])
const WALL = 0x80
const MINE = 0x40

/** A tile the choosers count as open: not water, not a wall, not a mine
 * (0x449CC0..0x449D16; the same test at 0x447380..0x4473C7 and
 * 0x447501..0x447567). */
export const isOpen = (flags: number): boolean =>
  !WATER_TYPES.has(flags & 0x1f) && (flags & WALL) === 0 && (flags & MINE) === 0

/**
 * **`Map::SampleHeight` (0x4A5140)** in the exe's own units: the ground at a
 * whole (x, z), clamped to ±0x3DFF, on the tile's two triangles, every
 * product shifted down 9 (`sar`, which floors), the sum doubled. Up-positive,
 * and the map file's own units: the doubling undoes the load's halving
 * (`terrain/height.md`), so over a vertex it is the file's height, or one unit
 * nearer 0 where that is odd.
 */
export function sampleHeight(cells: Pick<MapCells, 'height'>, x: number, z: number): number {
  const cx = Math.max(-0x3dff, Math.min(0x3dff, x))
  const cz = -Math.max(-0x3dff, Math.min(0x3dff, z))
  const col = (cx + ORIGIN) >> 9
  const row = (cz + ORIGIN) >> 9
  const fx = cx & 0x1ff
  const fz = cz & 0x1ff
  // The exe's (col, row) is the cell of tile (col, 63 − row).
  const h = (c: number, r: number): number => cells.height(c, 63 - r)
  if (fz < TILE - fx) {
    const h00 = h(col, row)
    return 2 * (h00 + (((h(col, row + 1) - h00) * fz) >> 9) + (((h(col + 1, row) - h00) * fx) >> 9))
  }
  const h11 = h(col + 1, row + 1)
  return 2 * (h11 + (((h(col + 1, row) - h11) * (TILE - fz)) >> 9) + (((h(col, row + 1) - h11) * (TILE - fx)) >> 9))
}

/** The cells of a terrain: the flag byte of the tile and the stored height
 * of its low-x, high-z vertex — the file's word halved toward zero, as
 * `Map::Load` halves it before it fills the cells (`cdq; sub; sar 1`,
 * 0x4A568B..0x4A5698). */
export function cellsOf(query: Pick<TerrainQuery, 'tileAddress' | 'storedHeight'>): MapCells {
  return {
    flags: (tx, tz) => {
      const tile = query.tileAddress(cornerOf(tx) + TILE / 2, cornerOf(tz) + TILE / 2)
      return tile === null ? 0 : tile.type
    },
    height: (tx, tz) => Math.trunc(query.storedHeight(cornerOf(tx), cornerOf(tz + 1)) / 2)
  }
}
