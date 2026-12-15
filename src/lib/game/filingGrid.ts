// THE MAP'S OBJECT GRID — which cell a body is filed in, and which bodies a
// sweep looks at because of it.
//
// `[exe]` `movement/sweep.md` § The candidates: 16 by 16 cells of 2048 over
// −0x4000..0x3FFF (0x4A75B0), and every sweep walks the mover's own cell and
// the eight around it (0x40686D..0x4068C2) and nothing farther.
//
// Pure, game space: z is mirrored against the exe's, and the cells with it.

/** The side of a cell of the map's object grid: 16 by 16 cells over −0x4000..0x3FFF,
 * `(x + 0x4000) >> 11` (0x4A75B0; `movement/sweep.md` § The candidates). */
export const FILING_CELL = 2048
const FILING_CELLS = 16
const FILING_ORIGIN = 0x4000

/** A cell of the grid. */
export interface FiledCell {
  col: number
  row: number
}

/** The grid cell a point is filed in, or null off the grid (0x4A75B0's 0x100). */
export function filedIn(x: number, z: number): FiledCell | null {
  const col = Math.floor((x + FILING_ORIGIN) / FILING_CELL)
  const row = Math.floor((z + FILING_ORIGIN) / FILING_CELL)
  if (col < 0 || col >= FILING_CELLS || row < 0 || row >= FILING_CELLS) return null
  return { col, row }
}

/** Whether something filed at (x, z) is among a sweep's candidates for a mover filed
 * at `home`: its cell or one of the eight around it. */
export function filedRound(home: FiledCell, x: number, z: number): boolean {
  const cell = filedIn(x, z)
  return cell !== null && Math.abs(cell.col - home.col) <= 1 && Math.abs(cell.row - home.row) <= 1
}
