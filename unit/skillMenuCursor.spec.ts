// The skill menu's cursor: where it stands when the menu opens.
//
// `tutorial/steps.md` § Clip 4 and `skills/menu.md` § The builder, in the
// disasm repo: NORMAL MODE's handler opens the menu by calling
// `Game::ClearMenu` (0x492A8B → 0x492FD0) before the builder, and that routine
// zeroes the cursor's column and row (0x492FFD, 0x493003) with no branch. So
// every opening starts on the first cell, wherever the last one was left.

import { test, expect } from '@playwright/test'

import { UNLIMITED } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import { createSkillMenu } from '../src/renderer/src/ui/skillMenu'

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
  menu.move(2, 0)
  expect(menu.chosen()).toBe(SKILL.MORTAR)
  menu.toggle(carrying)
  menu.toggle(carrying)
  expect(menu.chosen(), 'reopened on cell 0 after its own key shut it').toBe(SKILL.GRENADE)
})
