// What stands in each cell of the skill menu.
//
// `[exe]` `skills/menu.md` § The builder (0x468BD0..0x468F43) in the disasm
// repo: what the pig may choose from fills the cells in order from cell 0, and
// SKIP TURN is written last, into cell 15, always the same one. A pig holds
// fifteen slots at most (0x465787) and a mount lists fewer, so nothing else
// ever reaches that cell.

import { UNLIMITED } from '../../../lib/game/inventory'
import type { Slot } from '../../../lib/game/inventory'
import { SKILL } from '../../../lib/game/skills'
import { CELLS } from './skillMenuLayout'

/** Every cell of the grid, row by row; null for an empty one. */
export type MenuCells = readonly (Slot | null)[]

/** SKIP TURN's cell: the last of the fourth row (0x468F13). */
export const LAST_CELL = CELLS - 1

/** The menu built on `offered`. The cells are copies: a slot that changes
 * afterwards shows at the next build. */
export function menuCells(offered: readonly Slot[]): MenuCells {
  const filled = offered.slice(0, LAST_CELL).map(({ skill, amount }) => ({ skill, amount }))
  const empty = Array.from({ length: LAST_CELL - filled.length }, () => null)
  return [...filled, ...empty, { skill: SKILL.SKIP_TURN, amount: UNLIMITED }]
}

/** Where the cursor stands as the menu opens: on the first cell (0x492FFD), or
 * on SKIP TURN's when that one is empty (0x492AB2..0x492ACC). */
export const openingCell = (cells: MenuCells): number => (cells[0] === null ? LAST_CELL : 0)

/** The cell `step` filled ones along from `cursor`, round the end to the start:
 * the empty ones are passed over, and one the cursor was left on counts for
 * nothing. The exe's own moves are not built yet (#1447). */
export function cellAlong(cells: MenuCells, cursor: number, step: number): number {
  const filled = cells.flatMap((cell, index) => (cell === null ? [] : [index]))
  const before = filled.filter((index) => index < cursor).length
  const from = cells[cursor] === null && step > 0 ? before - 1 : before
  return filled[(((from + step) % filled.length) + filled.length) % filled.length]
}
