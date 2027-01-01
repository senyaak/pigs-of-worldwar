// Which skill stands in which cell of the skill menu: what the pig may choose
// from in order from cell 0, and SKIP TURN always in the last, 15.
//
// `skills/menu.md` § The builder (0x468BD0..0x468F43) and
// `skills/menu-cursor.md` § Where the cursor starts, in the disasm repo. When
// an open menu is built anew is unit/menuGate.spec.ts's.

import { test, expect } from '@playwright/test'

import { MAX_SLOTS, UNLIMITED } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'
import { menuCells } from '../src/renderer/src/ui/skillMenuCells'
import { walkTo } from './menuWalk'

const THREE: Slot[] = [
  { skill: SKILL.GRENADE, amount: 3 },
  { skill: SKILL.TNT, amount: 1 },
  { skill: SKILL.MORTAR, amount: 0 }
]
const SKIP = { skill: SKILL.SKIP_TURN, amount: UNLIMITED }

test('R1 WHEN a pig carries three skills THEN SKIP TURN is in cell 15 and 3..14 are empty', { tag: '@nodata' }, () => {
  const cells = menuCells(THREE)
  // exe: 0x49300A, 0x493014 — four rows of four.
  expect(cells).toHaveLength(16)
  // exe: 0x468D17..0x468F0D — filled in order from cell 0, one of 0 left too.
  expect(cells.slice(0, 3)).toEqual(THREE)
  expect(cells.slice(3, 15)).toEqual(Array.from({ length: 12 }, () => null))
  // exe: 0x468F13..0x468F39 — {65 SKIP TURN, -1} into `[game+0xB4]`, 15 · 12.
  expect(cells[15]).toEqual(SKIP)
})

test('R1 WHEN the pig carries nothing, or all it can, THEN SKIP TURN is in cell 15 still', { tag: '@nodata' }, () => {
  expect(menuCells([]).slice(0, 15).every((cell) => cell === null)).toBe(true)
  expect(menuCells([])[15]).toEqual(SKIP)
  // exe: 0x465787 — fifteen slots at most, so cells 0..14.
  const full = Array.from({ length: MAX_SLOTS }, (_, index) => ({ skill: index + 1, amount: 1 }))
  expect(menuCells(full)).toEqual([...full, SKIP])
})

test('R2 WHEN the cursor is moved on from the last skill THEN it is on SKIP TURN, in cell 15, and SELECT takes it', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  menu.toggle(THREE)
  walkTo(menu, 2)
  menu.move(1, 0)
  expect(menu.chosen()).toBe(SKILL.SKIP_TURN)
  expect(menu.selectable()).toBe(true)
  // The cell it stands on is 15 and not 3: with cells 0..14 all filled under
  // it, it is on SKIP TURN still (exe: 0x468F13).
  menu.refill(Array.from({ length: MAX_SLOTS }, (_, index) => ({ skill: index + 1, amount: 1 })))
  expect(menu.chosen()).toBe(SKILL.SKIP_TURN)
})

test('WHEN there is nothing to list THEN the menu opens on SKIP TURN, in cell 15', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  menu.toggle([])
  // exe: skills/menu-cursor.md § Where the cursor starts, 0x492AB2..0x492ACC.
  expect(menu.chosen()).toBe(SKILL.SKIP_TURN)
  expect(menu.selectable()).toBe(true)
})

test('R4 WHEN the cell under the cursor empties THEN SELECT takes nothing there, and the cursor moves off it', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  const onMortar = (): void => {
    menu.close()
    menu.toggle(THREE)
    walkTo(menu, 2)
    expect(menu.chosen()).toBe(SKILL.MORTAR)
    // exe: 0x468BD0..0x468F43 writes the cells and never the cursor.
    menu.refill(THREE.slice(0, 2))
    expect(menu.chosen()).toBeNull()
    // exe: 0x493333 — only a state above 1 is taken, and an empty cell has 0.
    expect(menu.selectable()).toBe(false)
  }
  onMortar()
  menu.move(1, 0)
  expect(menu.chosen()).toBe(SKILL.SKIP_TURN)
  onMortar()
  menu.move(-1, 0)
  expect(menu.chosen()).toBe(SKILL.TNT)
})

test('WHEN the menu is shut THEN a build changes nothing of it', { tag: '@nodata' }, () => {
  const menu = createSkillMenu()
  menu.toggle(THREE)
  menu.close()
  menu.refill([])
  expect(menu.open()).toBe(false)
  expect(menu.chosen()).toBeNull()
})
