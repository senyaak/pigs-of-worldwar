// Where every piece of the skill menu stands, picture by picture.
//
// `[exe]` `skills/menu-draw.md` in the disasm repo. The HUD draws the menu in
// two routines once a picture: 0x4591F0 the FRAME, twenty 64-px pieces of
// `FACETIMS.MAD`, and the CAPTION under the grid; 0x459550 the CELLS, four by
// four, and the highlight. Both stand against the screen's right edge, slid in
// by the weapon slot's counter (lib/game/menuSlide.ts), and both hang from the
// screen's middle, 107 px above it.
//
// Pure, so the numbers are pinned without a screen: ui/skillMenu.ts draws
// what this places.

import { UNLIMITED } from '../../../lib/game/inventory'
import type { Slot } from '../../../lib/game/inventory'
import { Travel, slidIn, slidePercent } from '../../../lib/game/menuSlide'

/** The frame's art: entries 5..24 are `wepn01..wepn20` (0x459465..0x45948B,
 * `[g+0x404]`, `library/notes.md` § The archive handles). */
export const FRAME_ART = 'Language/Tims/FACETIMS.MAD'

/** Every number in the picture's own pixels, the same at every Display Mode. */
export const LAYOUT = {
  /** The top of both halves: the half height less 0x6B (0x459316..0x459323,
   * 0x4596C8..0x4596D9). */
  aboveMiddle: 0x6b,
  /** Five pieces across and four down, 64 px apart; the last row's pieces are
   * 51 tall (0x45944F..0x459475). Row r, column c is `wepn` 5r + c + 1. */
  frame: { columns: 5, rows: 4, step: 64, lastRowHeight: 51 },
  /** The four columns and four rows of icons, from the cells' left edge and the
   * top (the two tables at 0x459567..0x4595A1). */
  cells: { x: [0x10, 0x58, 0x9d, 0xe5], y: [0x19, 0x47, 0x75, 0xa4] },
  /** The highlight, from its cell's icon (0x4599FA..0x459A16). */
  highlight: { x: -15, y: -11 },
  /** A cell's count, from its icon (0x459851). */
  count: { x: -2, y: 0 },
  /** The caption's left end, from the frame's left edge and the top
   * (0x4593E1..0x4593FB); the printer's left alignment. */
  caption: { x: 0x19, y: 0xd7 }
}

/** A page is four by four cells (0x49300A), the cursor's ROW times 4 plus its
 * COLUMN (0x459308..0x459334). */
export const COLUMNS = LAYOUT.cells.x.length
export const CELLS = COLUMNS * LAYOUT.cells.y.length

/** The icons run to skill 66; a cell of 0x43 or more draws nothing (0x459728). */
const ICONS_UNDER = 0x43

/** The ten digits of `smlfont.bmp`, side by side from its left edge
 * (0x45989E..0x4598B6). */
const COUNT_GLYPH = { width: 6, height: 10 }

/** An amount 0x15F is shown as it stands and greyed (0x459340, 0x4593A7). */
const ODD_AMOUNT = 0x15f

export interface MenuPlace {
  /** The frame's left edge, the caption's too. */
  frameLeft: number
  /** The cells' left edge, 3 px right of the frame's at rest. */
  cellsLeft: number
  top: number
}

/** Where the menu stands on a picture that drew it at `counter`. */
export function menuPlace(viewWidth: number, viewHeight: number, counter: number): MenuPlace {
  const percent = slidePercent(counter)
  return {
    frameLeft: viewWidth - slidIn(Travel.Frame, percent),
    cellsLeft: viewWidth - slidIn(Travel.Cells, percent),
    top: viewHeight / 2 - LAYOUT.aboveMiddle
  }
}

export interface FramePiece {
  /** The FACETIMS entry. */
  name: string
  x: number
  y: number
}

/** The frame's pieces, in the exe's order, row by row. A piece at the right
 * edge or past it is not drawn, nor the frame at all once its left edge is
 * there (0x45941B, 0x459449). */
export function framePieces(place: MenuPlace, viewWidth: number): FramePiece[] {
  if (place.frameLeft >= viewWidth) return []
  const { columns, rows, step } = LAYOUT.frame
  const pieces: FramePiece[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = place.frameLeft + column * step
      if (x >= viewWidth) continue
      const number = row * columns + column + 1
      pieces.push({ name: `wepn${String(number).padStart(2, '0')}`, x, y: place.top + row * step })
    }
  }
  return pieces
}

/** A cell's icon's top left. */
export function cellPoint(place: MenuPlace, index: number): { x: number; y: number } {
  return {
    x: place.cellsLeft + LAYOUT.cells.x[index % COLUMNS],
    y: place.top + LAYOUT.cells.y[Math.floor(index / COLUMNS)]
  }
}

/** Whether a cell's icon is drawn: its skill is one with an icon and its x is
 * short of the right edge (0x459714..0x45972B). */
export function cellShown(place: MenuPlace, index: number, skill: number, viewWidth: number): boolean {
  return skill !== 0 && skill < ICONS_UNDER && cellPoint(place, index).x < viewWidth
}

/** The highlight's top left over the cursor's cell. */
export function highlightPoint(place: MenuPlace, index: number): { x: number; y: number } {
  const cell = cellPoint(place, index)
  return { x: cell.x + LAYOUT.highlight.x, y: cell.y + LAYOUT.highlight.y }
}

/** A cell's count's top left. */
export function countPoint(place: MenuPlace, index: number): { x: number; y: number } {
  const cell = cellPoint(place, index)
  return { x: cell.x + LAYOUT.count.x, y: cell.y + LAYOUT.count.y }
}

/** The caption's left end. */
export function captionPoint(place: MenuPlace): { x: number; y: number } {
  return { x: place.frameLeft + LAYOUT.caption.x, y: place.top + LAYOUT.caption.y }
}

/** An amount as the menu shows it: over 9 is 9, but for 0x15F (0x459334..0x459348,
 * 0x4597E5..0x4597F2). */
export function shownAmount(amount: Slot['amount']): number {
  return amount > 9 && amount !== ODD_AMOUNT ? 9 : amount
}

/** A piece of a picture, in its own pixels. */
export interface ArtRect {
  x: number
  y: number
  width: number
  height: number
}

/** The digit of a cell's count in `smlfont.bmp`, or null for an amount that
 * never runs out, which draws none (0x45982A, 0x45989E..0x4598D6). The strip
 * holds no glyph for 0x15F, which draws none here. */
export function countDigit(amount: Slot['amount']): ArtRect | null {
  const shown = shownAmount(amount)
  if (shown < 0 || shown > 9) return null
  return { x: shown * COUNT_GLYPH.width, y: 0, ...COUNT_GLYPH }
}

/** Whether `smlhalft.bmp` lies over a cell's icon: none left, or 0x15F
 * (0x4597FD..0x45980B). The third case there, a state of 0, is an empty cell's. */
export function halfToned(amount: Slot['amount']): boolean {
  const shown = shownAmount(amount)
  return shown === 0 || shown === ODD_AMOUNT
}

/** What the caption says and whether it is grey. */
export interface Caption {
  text: string
  /** Grey (128, 128, 128) for none left, white otherwise (0x4593A3..0x4593DA). */
  grey: boolean
}

/**
 * The caption of the cell under the cursor: its name alone for an amount that
 * never runs out (`"%u"`, 0x4CF9F0), else the name and `X` with the amount as
 * shown (`"%u X%d"`, 0x4CF9E8). Null for a cell with no skill (0x45934D).
 */
export function captionOf(slot: Slot, name: string): Caption | null {
  if (slot.skill === 0) return null
  const shown = shownAmount(slot.amount)
  return {
    text: slot.amount === UNLIMITED ? name : `${name} X${shown}`,
    grey: halfToned(slot.amount)
  }
}
