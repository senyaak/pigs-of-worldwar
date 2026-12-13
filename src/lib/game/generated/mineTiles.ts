// Which tiles a generated level's mine fields cover: the mine grid.
//
// `[exe]` `objects/gen-objects.md` § The mines: the grid is 64×64 bytes at
// `[0x51C570] + 0xDEE0`, `64·row + col` in the generator's own columns and
// rows; 0x4531F0 clears it (0x4531F7..0x453217) and lays each field in turn
// with 0x452EF0 (read whole to 0x4531E9), which marks with 0x452EC0 and clears
// with 0x452E90, each dropping a point off the grid (0x452EC4..0x452ED8,
// 0x452E94..0x452EA8). A field's gaps clear whatever is there, an earlier
// field's mines included, and a later field marks over an earlier one's gaps.
//
// The shapes are drawn on sines and cosines scaled by 4096 and cut towards zero
// (`_ftol` 0x4AE390 sets the chop mode), the products divided by 4096 towards
// zero (`cdq; and edx, 0xfff; add; sar 0xc`). The angles are the exe's own
// doubles, 6.2831854 for a turn (0x4BC7E8) and that over 8192 for half a
// step's sine (0x4BC7F8).
//
// Pure: the drawn fields in, the grid out. The tile pass turns it into the
// map's mines (`pmgOut.ts`).

import { FieldShape } from './mineFields'
import type { MineField } from './mineFields'

/** Tiles to a side of the mine grid. */
const SIDE = 64
/** The exe's turn, the double at 0x4BC7E8. */
const TURN = 6.2831854
/** A unit circle's coordinates are scaled by this before they are cut (0x4BC7F0, 0x4BC800). */
const SCALE = 4096
/** The steps of a turn the angles count in: the double at 0x4BC7E0 is 1/4096. */
const STEPS = 4096

/** The grid's byte for tile (col, row). */
export const mineIndex = (col: number, row: number): number => SIDE * row + col

/** `trunc(trunc(4096·f(θ)) · r / 4096)`: a unit coordinate scaled, cut, times r, cut. */
function scaled(unit: number, sign: number, radius: number): number {
  return Math.trunc((Math.trunc(unit * sign * SCALE) * radius) / SCALE)
}

/** The angle of `steps` 4096ths of the exe's turn. */
const angle = (steps: number): number => (steps / STEPS) * TURN

function put(grid: Uint8Array, col: number, row: number, value: number): void {
  if (col < 0 || col >= SIDE || row < 0 || row >= SIDE) return
  grid[mineIndex(col, row)] = value
}

/**
 * d 91..99, a disc (0x452F0D..0x452FBB): radius h = r/2, 512 rows over half a
 * turn, row `row − cut(−cos θ·h)`, filled from `col − s` to `col + s − 1` with
 * `s = cut(sin θ·h)`, nothing when s is 0 or less.
 */
function disc(grid: Uint8Array, field: MineField): void {
  const h = Math.trunc(field.radius / 2)
  for (let i = 0; i < 2048; i += 4) {
    const r = field.row - scaled(Math.cos(angle(i)), -1, h)
    const s = scaled(Math.sin(angle(i)), 1, h)
    for (let c = field.col - s; c < field.col + s; c++) put(grid, c, r, 1)
  }
}

/**
 * d 11..90, a ring (0x452FCD..0x45306F): 256 points over half a turn, each at
 * row `row − cut(−cos θ·r)` and both columns `col ± cut(sin θ·r)`; then four
 * gaps (0x453075..0x45312B), each 16 points 8 steps apart from its angle g,
 * cleared at column `col − cut(−cos φ·r)` and row `row − cut(−sin φ·r)`.
 */
function ring(grid: Uint8Array, field: MineField): void {
  const { col, row, radius } = field
  for (let i = 0; i < 2048; i += 8) {
    const r = row - scaled(Math.cos(angle(i)), -1, radius)
    const s = scaled(Math.sin(angle(i)), 1, radius)
    put(grid, col + s, r, 1)
    put(grid, col - s, r, 1)
  }
  for (const gap of field.gaps) {
    for (let k = 0; k < 16; k++) {
      const phi = angle(gap + 8 * k)
      put(grid, col - scaled(Math.cos(phi), -1, radius), row - scaled(Math.sin(phi), -1, radius), 0)
    }
  }
}

/**
 * d 0..10, a line (0x453139..0x4531E9): the field's whole row (`rand & 1`
 * clear) or whole column, then four gaps of four tiles from each start.
 */
function line(grid: Uint8Array, field: MineField): void {
  for (let t = 0; t < SIDE; t++) {
    if (field.alongRow) put(grid, t, field.row, 1)
    else put(grid, field.col, t, 1)
  }
  for (const start of field.gaps) {
    for (let k = 0; k < 4; k++) {
      if (field.alongRow) put(grid, start + k, field.row, 0)
      else put(grid, field.col, start + k, 0)
    }
  }
}

/** The mine grid the fields leave, laid in the order they were drawn. */
export function mineGrid(fields: readonly MineField[]): Uint8Array {
  const grid = new Uint8Array(SIDE * SIDE)
  for (const field of fields) {
    if (field.shape === FieldShape.Disc) disc(grid, field)
    else if (field.shape === FieldShape.Ring) ring(grid, field)
    else line(grid, field)
  }
  return grid
}
