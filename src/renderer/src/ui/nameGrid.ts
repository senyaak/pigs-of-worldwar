// Where NAME ENTRY's letter grid lands — its shape and every cell of it
// (`frontend/name-entry.md` § The grid, in the disasm repo; the disasm's
// `frontend/name-grid.py` recomputes all of it from the shipped files).
//
// The exe does not hold the grid's shape anywhere: the text object works it
// out from the box it is handed and two glyphs of its font (0x431380), and the
// same routine then prints every letter at a pen it writes in pixels. With the
// shipped CHARS2 that is ten letters across and five rows down, the cells 16
// apart and the rows 34, and the three keys as an eleventh column at pen x 164:
// the DELETE icon, the SPACE icon and the word OK. The box's own wrap never
// fires on this path (0x431706..0x431748), so it is not modelled.
//
// The pens are folded to the screen the way every text object's are: the
// origin and the box are each squeezed on their own and then added
// (0x43175B..0x4317B4). The origin is the screen's own x and y, which kind 0's
// update writes every frame (0x424FD2..0x424FE7), so the grid rides the
// entrance — once, where the panel under it rides it doubled.

import { alphabetRows } from '../../../lib/game/nameEntry'

/** The frontend's 1024×820 squeezed to 640×480 (0x41ADB0, 0x41ADD0). */
const scaleX = (x: number): number => Math.trunc((x * 640) / 1024)
const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

/**
 * The box the grid is handed: kind 0's only item, item 0, shared by every
 * kind-0 record (`[0x51A890]` is 0, 0x42F2D2), out of the item table
 * (0x4C1728..0x4C1734) — (360, 230) 230 × 350, its width widened by the
 * frontend's stretch, 50 pixels unscaled to 80 (0x427A85..0x427A94).
 */
export const GRID_BOX = { x: 360, y: 230, width: 230 + 80, height: 350 }

/** The text object's spacing, 3, and its extra leading, 1, written by its
 * constructor while the frontend's flag is set (0x430C28, 0x430C34). */
const SPACING = 3
const LEADING = 1

/** A glyph's box out of a `.tab`, in pixels. */
export interface GlyphBox {
  width: number
  height: number
}

/** The two glyphs the shape and the steps are read from. */
export interface GridGlyphs {
  /** `W`, the widest — the shape's divisor (`word[this+0x3F40]`). */
  widest: GlyphBox
  /** `` ` ``, the CELL every letter is centred in (`word[this+0x3F88]`). */
  cell: GlyphBox
}

/** CHARS2's two, as the shipped `.tab` has them: `W` 8 × 16, `` ` `` 7 × 16
 * (`frontend/name-entry.md` § The shape; `name-grid.py` reads them). */
export const CHARS2_GLYPHS: GridGlyphs = {
  widest: { width: 8, height: 16 },
  cell: { width: 7, height: 16 }
}

export interface NameGrid {
  /** Letters across, and rows of them; the keys are one more column. */
  columns: number
  rows: number
  /** From one cell's pen to the next across, and down. */
  step: { x: number; y: number }
  /** The width a letter is centred in. */
  cell: number
  /** The keys' column's pen x. */
  keysX: number
}

/**
 * The grid for `letters` in `glyphs`: the shape (0x4313B6..0x431409),
 * the steps (0x43148C..0x4314BA, 0x43143B..0x431449, 0x4314FB) and the keys'
 * column (0x431520). A grid too tall for its box gets no rows at all, which is
 * the exe's own answer; the shipped one fits with room to spare.
 */
export function nameGrid(letters: string, glyphs: GridGlyphs): NameGrid {
  const { widest, cell } = glyphs
  const columns = Math.trunc(scaleX(GRID_BOX.width) / (widest.width + SPACING)) - 7
  let rows = alphabetRows(letters, columns)
  if (widest.height * rows > scaleY(GRID_BOX.height) + SPACING) rows = 0
  const step = { x: cell.width + 3 * SPACING, y: 2 * (cell.height + LEADING) }
  return {
    columns,
    rows,
    step,
    cell: cell.width,
    keysX: (columns + 1) * step.x - 4 * SPACING
  }
}

/** A point on the 640×480 canvas. */
export interface Pen {
  x: number
  y: number
}

/** The grid's top-left on the canvas with the screen's own x and y at
 * `origin`, in the frontend's units: (225, 174) at rest. */
export function gridCorner(origin: Pen, box: Pen = GRID_BOX): Pen {
  return { x: scaleX(origin.x) + scaleX(box.x), y: scaleY(origin.y) + scaleY(box.y) }
}

/** Where letter `index` is printed, from the grid's corner: its cell, with a
 * glyph `width` wide centred in it, truncated (0x43148C..0x4314BA). */
export function letterPen(grid: NameGrid, index: number, width: number): Pen {
  const column = index % grid.columns
  const row = Math.floor(index / grid.columns)
  return {
    x: column * grid.step.x + Math.trunc((grid.cell - width) / 2),
    y: row * grid.step.y
  }
}

/** Where key `index` (0 DELETE, 1 SPACE, 2 OK) is printed, from the grid's
 * corner: a row each down the keys' column (0x431562, 0x4315AA, 0x4315F7). */
export function keyPen(grid: NameGrid, index: number): Pen {
  return { x: grid.keysX, y: index * grid.step.y }
}

/** An icon is blitted two pixels above its pen (0x431D2A); the word OK is
 * printed at its own. */
export const ICON_RISE = 2
