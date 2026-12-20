// PHASE 002 (domain) — CHEAT LEVEL SELECT, record 44: who gets it, what its
// seven boxes print, how its cursor moves and what SELECT does to the
// campaign. Pure, no Electron, no installation.
//
// Every number is the exe's: `frontend/cheat-mission-select.md` in the
// disasm repo, each address beside the assertion it backs.

import { test, expect } from '@playwright/test'

import {
  CHEAT_BOXES,
  CHEAT_ITEMS,
  CHEAT_PIN,
  CHEAT_TITLE,
  NAUGHTY_PIGS_TEXT,
  cheatOpen,
  cheatPick,
  cheatRows,
  cheatStep,
  isNaughtyPigs
} from '../src/lib/game/cheatLevelSelect'
import { CAMPAIGN_LENGTH } from '../src/lib/game/missions'
import { newGame } from '../src/lib/game/save'
import { newSquad } from '../src/lib/game/roster'
import { Shade } from '../src/lib/game/textShade'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const MADE_AT = '2026-12-09T10:00:00.000Z'
const PICKED_AT = '2026-12-09T10:05:00.000Z'
/** fetext 747 as `Language/Text` holds it — the words the compare is
 * against (`frontend/mardy-pigs.md` § The compare, the table's first row). */
const NAUGHTY = 'NAUGHTY PIGS'

test('the strings are fetext 747 and 151', { tag: '@nodata' }, () => {
  // exe: 0x42B1FD — `push 0x2EB`, fetext 747, the name compared with.
  expect(NAUGHTY_PIGS_TEXT).toBe(0x2eb)
  // exe: frontend/menus.js, record 44 — title 151 "CHEAT LEVEL SELECT".
  expect(CHEAT_TITLE).toBe(151)
})

test('only the exact name NAUGHTY PIGS opens the level select', { tag: '@nodata' }, () => {
  // exe: 0x42B212..0x42B246 — an inline strcmp of the team's name against
  // fetext 747, byte for byte; a match raises the flag (0x42B253).
  expect(isNaughtyPigs(NAUGHTY, NAUGHTY)).toBe(true)
  expect(isNaughtyPigs('NAUGHTY PIG', NAUGHTY)).toBe(false)
  expect(isNaughtyPigs('NAUGHTY  PIGS', NAUGHTY)).toBe(false)
  expect(isNaughtyPigs('MARDY PIGS', NAUGHTY)).toBe(false)
  expect(isNaughtyPigs('TEST', NAUGHTY)).toBe(false)
  // The words not read yet match nothing — not even an empty name.
  expect(isNaughtyPigs('', '')).toBe(false)
})

test('the list is the 26 campaign maps by their raw names', { tag: '@nodata' }, () => {
  // exe: 0x427DE1 — the record's count written as 0x1A; the campaign is the
  // same 26 (0x4D17F0, the end at 0x450A23).
  expect(CHEAT_ITEMS).toBe(26)
  expect(CHEAT_ITEMS).toBe(CAMPAIGN_LENGTH)
  // exe: 0x4291D8..0x4291EB — the items within three of the cursor; 0x427D9F,
  // the lit one in box 3.
  expect(CHEAT_PIN).toBe(3)
  expect(CHEAT_BOXES).toBe(7)
  // exe: 0x429280..0x4292AE — box text is the pointer table 0x4D1990 at the
  // campaign order 0x4D17F0: CAMP (10), ESTU (25), ROAD (0), TRENCH (1).
  // Box `3 + item − cursor` (0x429201..0x429205), so at the top of the list
  // the three boxes above the lit one are empty.
  expect(cheatRows(0).map((row) => row.text)).toEqual(['', '', '', 'CAMP', 'ESTU', 'ROAD', 'TRENCH'])
  // …and at the bottom the three below: 0x4D17F0's last four entries are 20,
  // 22, 23 and 24 — KEEP, TESTER, FOOT and FINAL, the lit one.
  expect(cheatRows(25).map((row) => row.text)).toEqual(['KEEP', 'TESTER', 'FOOT', 'FINAL', '', '', ''])
  // Mid-list, seven names with the cursor's own in the middle: order 4..10
  // is 3, 2, 5, 4, 6, 9, 7.
  expect(cheatRows(7).map((row) => row.text)).toEqual(['DEVI', 'RUMBLE', 'ZULUS', 'TWIN', 'SNIPER', 'MASHED', 'GUNS'])
})

test('every row is plain, the lit one too', { tag: '@nodata' }, () => {
  // exe: 0x429191..0x4291BA — record 44 skips the lit row's (120, 120, 75)
  // and every row asks for (80, 80, 45), mean 68: the plain atlas.
  for (const row of cheatRows(12)) expect(row.shade).toBe(Shade.Plain)
})

test('the list opens on the campaign position and the arrows stop at the ends', { tag: '@nodata' }, () => {
  // exe: 0x42D2AC..0x42D2BD — the enter action seeds the row with position + 3
  // and the cursor with 0; the arrival's selection call folds the difference
  // into the cursor (0x42A502 → 0x427D96..0x427DAA): the cursor IS the
  // position.
  expect(cheatOpen(0)).toBe(0)
  expect(cheatOpen(9)).toBe(9)
  // …clamped to the last row (0x427DE9..0x427DF1): a finished campaign's 26.
  expect(cheatOpen(26)).toBe(25)
  // exe: 0x427DAD..0x427DB1 and 0x427DE9..0x427DF1 — a move clamps at 0 and
  // at 25; the list never wraps.
  expect(cheatStep(0, -1)).toBe(0)
  expect(cheatStep(0, 1)).toBe(1)
  expect(cheatStep(25, 1)).toBe(25)
  expect(cheatStep(25, -1)).toBe(24)
})

test('SELECT moves the campaign to the chosen position', { tag: '@nodata' }, () => {
  const save = newGame(NAUGHTY, 0, newSquad(NAMES, [0, 1, 2, 3, 4, 5, 6, 7], 0), MADE_AT)
  // exe: 0x41A2DE..0x41A2F7 — the launch takes the map off the cursor and
  // writes the cursor into the team's position byte.
  const jumped = cheatPick({ ...save, position: 4 }, 11, PICKED_AT)
  expect(jumped.position).toBe(11)
  expect(jumped.savedAt).toBe(PICKED_AT)
  // Back down the list as well: the campaign goes where the cursor says.
  expect(cheatPick({ ...save, position: 20 }, 2, PICKED_AT).position).toBe(2)
  // Nothing else of the team moves.
  expect(jumped.squad).toEqual(save.squad)
  expect(jumped.tokens).toBe(save.tokens)
  expect(jumped.enemies).toEqual(save.enemies)
  // The position it already stands on is the same save: nothing to write.
  const stay = { ...save, position: 5 }
  expect(cheatPick(stay, 5, PICKED_AT)).toBe(stay)
})
