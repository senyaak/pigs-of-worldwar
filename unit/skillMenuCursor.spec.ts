// The skill menu's cursor: where it stands when the menu opens, and where each
// press takes it (`skills/menu-cursor.md` in the disasm repo, 0x493077..0x4932DE).
// What a key gives is unit/controls.spec.ts's, a press and its sound
// unit/battlePad.spec.ts's.
//
// The opening: `tutorial/steps.md` § Clip 4 and `skills/menu.md` § The builder, in the
// disasm repo: NORMAL MODE's handler opens the menu by calling
// `Game::ClearMenu` (0x492A8B → 0x492FD0) before the builder, and that routine
// zeroes the cursor's column and row (0x492FFD, 0x493003) with no branch. So
// every opening starts on the first cell, wherever the last one was left.

import { test, expect } from '@playwright/test'

import { cursorSteps } from '../src/lib/game/controls'
import { UNLIMITED } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { cellTowards, menuCells } from '../src/renderer/src/ui/skillMenuCells'
import { walkTo } from './menuWalk'

test('the menu opens on its first cell every time, wherever it was left', { tag: '@nodata' }, () => {
  const carrying = [
    { skill: SKILL.GRENADE, amount: 3 },
    { skill: SKILL.TNT, amount: 1 },
    { skill: SKILL.MORTAR, amount: UNLIMITED }
  ]
  const menu = createSkillMenu()
  menu.toggle(carrying)
  expect(menu.chosen(), 'the first opening is on cell 0').toBe(SKILL.GRENADE)

  // Leave the cursor on TNT, then shut the menu with SELECT's close…
  menu.move(1, 0)
  expect(menu.chosen()).toBe(SKILL.TNT)
  menu.close()

  // …and open it again: exe 0x492FFD, 0x493003 — the cursor is back on cell 0.
  menu.toggle(carrying)
  expect(menu.chosen(), 'reopened on cell 0 (Game::ClearMenu, 0x492FFD)').toBe(SKILL.GRENADE)

  // The same when the menu's own key shuts it.
  walkTo(menu, 2)
  expect(menu.chosen()).toBe(SKILL.MORTAR)
  menu.toggle(carrying)
  menu.toggle(carrying)
  expect(menu.chosen(), 'reopened on cell 0 after its own key shut it').toBe(SKILL.GRENADE)
})

/** A menu of `n` skills, cells 0..n − 1, with SKIP TURN in 15. */
const menuOfSize = (n: number): ReturnType<typeof menuCells> =>
  menuCells(Array.from({ length: n }, (_, index) => ({ skill: index + 1, amount: 1 })))

/** Where UP, DOWN, LEFT and RIGHT take the cursor from `cell`. */
const from = (n: number, cell: number): number[] =>
  ([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).map(([dx, dy]) => cellTowards(menuOfSize(n), cell, dx, dy))

test('#1447 R1 WHEN the next cell is off the grid THEN the cursor stays: no wrap and no next row', { tag: '@nodata' }, () => {
  // All sixteen filled, so that nothing but the edge is met.
  for (let cell = 0; cell < 16; cell++) {
    const row = Math.floor(cell / 4)
    const column = cell % 4
    expect(from(15, cell), `from ${cell}`).toEqual([
      row === 0 ? cell : cell - 4, // exe: 0x4930CC, 0x4930FD
      row === 3 ? cell : cell + 4, // exe: 0x49317A, 0x4931A7
      column === 0 ? cell : cell - 1, // exe: 0x4931F8, 0x493227
      column === 3 ? cell : cell + 1 // exe: 0x4932A4, 0x4932C9
    ])
  }
})

test('#1447 R2 WHEN the next cell is empty THEN DOWN and RIGHT go to SKIP TURN, UP and LEFT to the last skill', { tag: '@nodata' }, () => {
  // exe: skills/menu-cursor.md § What that gives, six skills: the jump to cell
  // 15 (0x4931AF, 0x4932D1) and the one back to the cell before the first empty
  // one (0x493108..0x493141, 0x493232..0x49326B).
  const table: Record<number, number[]> = {
    0: [0, 4, 0, 1],
    1: [1, 5, 0, 2],
    2: [2, 15, 1, 3],
    3: [3, 15, 2, 3],
    4: [0, 15, 4, 5],
    5: [1, 15, 4, 15],
    15: [5, 15, 5, 15]
  }
  for (const [cell, lands] of Object.entries(table)) expect(from(6, Number(cell)), `from ${cell}`).toEqual(lands)
  // exe: the same section — from SKIP TURN, UP is a plain step once cell 11 is
  // filled, and LEFT once 14 is.
  expect(from(12, 15)).toEqual([11, 15, 11, 15])
  expect(from(11, 15)).toEqual([10, 15, 10, 15])
  expect(from(14, 15)).toEqual([11, 15, 13, 15])
})

test('#1447 R2 WHEN a menu has any number of skills THEN no press lights an empty cell', { tag: '@nodata' }, () => {
  for (let n = 1; n <= 15; n++) {
    const cells = menuOfSize(n)
    cells.forEach((cell, index) => {
      if (cell === null) return
      for (const lands of from(n, index)) expect(cells[lands], `${n} skills, from ${index} to ${lands}`).not.toBeNull()
    })
  }
})

test('#1447 R1 WHEN two directions go down in one step THEN the second moves from the row the first has reached', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  menu.toggle([1, 2, 3, 4, 5, 6].map((skill) => ({ skill, amount: 1 })))
  walkTo(menu, 5)
  const pressed = ['walkForward', 'turnRight']
  for (const { dx, dy } of cursorSteps((key) => pressed.includes(key))) menu.move(dx, dy)
  // exe: 0x4931BC. UP from cell 5 to 1, then RIGHT to 2, the third skill; RIGHT
  // first would find 6 empty, go to SKIP TURN, and come back to 5 by UP.
  expect(menu.chosen()).toBe(3)
})

test('#1447 R4 WHEN there is nothing to list THEN no direction moves the cursor off SKIP TURN', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  menu.toggle([])
  // exe: 0x493077..0x49308A — cell 0 empty goes past all four arms.
  expect(menu.cursorMoves()).toBe(false)
  expect(from(0, 15)).toEqual([15, 15, 15, 15])
  menu.toggle([])
  expect(menu.cursorMoves(), 'a shut menu has none either').toBe(false)
  menu.toggle([{ skill: SKILL.GRENADE, amount: 0 }])
  // A cell with none left is a filled one: its skill is what is asked.
  expect(menu.cursorMoves()).toBe(true)
})
