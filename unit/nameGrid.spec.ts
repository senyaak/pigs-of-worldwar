// Where NAME ENTRY's letter grid lands (ui/nameGrid.ts): its shape, its steps,
// the keys' column and the corner at rest, every one the exe's
// (`frontend/name-entry.md` § The grid, in the disasm repo, which
// `frontend/name-grid.py` recomputes from the shipped files).
import { test, expect } from '@playwright/test'

import { ALPHABET } from '../src/lib/game/nameEntry'
import {
  CHARS2_GLYPHS,
  GRID_BOX,
  ICON_RISE,
  gridCorner,
  keyPen,
  letterPen,
  nameGrid
} from '../src/renderer/src/ui/nameGrid'

const SHIPPED = nameGrid(ALPHABET, CHARS2_GLYPHS)

test('the grid is ten letters across and five rows down', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The shape, 0x4313B6..0x431409 — kind 0's
  // item box widened to 310, scaleX 193, / (W 8 + spacing 3) = 17, less 7 =
  // 10 columns; 42 / 10 + 1 = 5 rows, and 16 · 5 fits under scaleY(350) + 3.
  expect(GRID_BOX).toEqual({ x: 360, y: 230, width: 310, height: 350 })
  expect(SHIPPED.columns).toBe(10)
  expect(SHIPPED.rows).toBe(5)
})

test('the cells are 16 apart across and 34 down, and the keys stand at pen x 164', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The layout — a column step of cell 7 +
  // 3 · spacing 3 (0x43148C..0x4314BA), a row step of 2 · (16 + leading 1)
  // (0x43143B, 0x4314FB), the keys' column at (10 + 1) · 16 − 4 · 3
  // (0x431520).
  expect(SHIPPED.step).toEqual({ x: 16, y: 34 })
  expect(SHIPPED.keysX).toBe(164)
  // The next letter across is 16 on, the next down 34, a glyph as wide as the
  // cell sitting at its pen.
  expect(letterPen(SHIPPED, 0, 7)).toEqual({ x: 0, y: 0 })
  expect(letterPen(SHIPPED, 1, 7)).toEqual({ x: 16, y: 0 })
  expect(letterPen(SHIPPED, 10, 7)).toEqual({ x: 0, y: 34 })
  // 9, the last letter, is the second of the fifth row.
  expect(letterPen(SHIPPED, 41, 7)).toEqual({ x: 16, y: 136 })
})

test('a letter is centred in its 7-wide cell, truncated', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The layout, 0x43148C..0x4314BA — (cell −
  // width) / 2 as a signed halving toward zero (cdq, sub, sar): a 5-wide glyph
  // moves one in, the 8-wide W stays at its pen.
  expect(letterPen(SHIPPED, 0, 5).x).toBe(1)
  expect(letterPen(SHIPPED, 22, 8).x).toBe(32)
})

test('the keys are a row each down their column: DELETE, SPACE, then OK', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The layout — pens (164, 0), (164, 34) and
  // (164, 68) (0x431562, 0x4315AA, 0x4315F7); the two icons blit two pixels
  // above theirs (0x431D2A).
  expect([0, 1, 2].map((key) => keyPen(SHIPPED, key))).toEqual([
    { x: 164, y: 0 },
    { x: 164, y: 34 },
    { x: 164, y: 68 }
  ])
  expect(ICON_RISE).toBe(2)
})

test('at rest the grid’s top-left is (225, 174), and it rides the screen once', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § Folded to the screen — origin (0, 70), the
  // screen's own x and y at rest (0x424FD2..0x424FE7), squeezed on its own and
  // added to the squeezed box: (0 + 225, 40 + 134).
  expect(gridCorner({ x: 0, y: 70 })).toEqual({ x: 225, y: 174 })
  // So the first letter's cell is at (225, 174), the next across at 241, the
  // next down at 208, and the keys at x 389.
  const corner = gridCorner({ x: 0, y: 70 })
  expect(corner.x + letterPen(SHIPPED, 1, 7).x).toBe(241)
  expect(corner.y + letterPen(SHIPPED, 10, 7).y).toBe(208)
  expect(corner.x + SHIPPED.keysX).toBe(389)
  // The origin is the screen's, squeezed once — not the panel's doubled drop.
  expect(gridCorner({ x: -800, y: -250 })).toEqual({ x: -500 + 225, y: -146 + 134 })
})

test('a grid too tall for its box gets no rows, as the exe has it', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The shape, 0x4313EA..0x431409 — rows go to
  // 0 when W's height times them passes scaleY(350) + 3 = 207. A 60-tall W
  // over five rows is 300.
  const tall = { ...CHARS2_GLYPHS, widest: { width: 8, height: 60 } }
  expect(nameGrid(ALPHABET, tall).rows).toBe(0)
})
