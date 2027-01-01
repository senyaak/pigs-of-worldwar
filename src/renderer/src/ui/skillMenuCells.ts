// What stands in each cell of the skill menu.
//
// `[exe]` `skills/menu.md` § The builder (0x468BD0..0x468F43) in the disasm
// repo: what the pig may choose from fills the cells in order from cell 0, and
// SKIP TURN is written last, into cell 15, always the same one. A pig holds
// fifteen slots at most (0x465787) and a mount lists fewer, so nothing else
// ever reaches that cell. And where the cursor goes among them, which is
// `skills/menu-cursor.md`.

import { UNLIMITED } from '../../../lib/game/inventory'
import type { Slot } from '../../../lib/game/inventory'
import { SKILL } from '../../../lib/game/skills'
import { CELLS, COLUMNS } from './skillMenuLayout'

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

/** Whether the menu has a cursor to move: its first cell holds a skill. On
 * SKIP TURN alone the exe goes past all four arms, sound and all
 * (0x493077..0x49308A). */
export const cursorMoves = (cells: MenuCells): boolean => cells[0] !== null

/**
 * The cell one press takes the cursor to, `dx` or `dy` being the one step
 * across or down. `[exe]` `skills/menu-cursor.md` § The four arms,
 * 0x493077..0x4932DE: the cell beside it when that one is filled, and nowhere
 * at the grid's edge. An empty one is never lit: from it DOWN and RIGHT go on
 * to SKIP TURN (0x4931AF, 0x4932D1), UP and LEFT back to the last skill, the
 * cell before the first empty one (0x493108..0x493141, 0x493232..0x49326B).
 */
export function cellTowards(cells: MenuCells, cursor: number, dx: number, dy: number): number {
  if (!cursorMoves(cells)) return cursor
  const column = (cursor % COLUMNS) + dx
  const row = Math.floor(cursor / COLUMNS) + dy
  if (column < 0 || column >= COLUMNS || row < 0 || row >= CELLS / COLUMNS) return cursor
  const beside = row * COLUMNS + column
  if (cells[beside] !== null) return beside
  return dx + dy > 0 ? LAST_CELL : cells.indexOf(null) - 1
}
