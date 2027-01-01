// A MULTI-PLAYER side's PLAYER screen, record 34: its rows, the light's walk
// over them, its words, its badges and the portrait that breathes
// (lib/game/sideRows.ts; issue #693 R2,
// R3, R4). Every value asserted is the exe's, cited beside it
// (`frontend/multi-player-setup.md`, `frontend/player-screen.md` in the
// disasm repo).

import { test, expect } from '@playwright/test'

import {
  FIRST_PIG,
  SIDE_BADGES,
  SideAction,
  actionTexts,
  breathes,
  pigOf,
  sideBadge,
  sideClassText,
  stepSideRow
} from '../src/lib/game/sideRows'

test('R2: the rows are four actions, then the five pigs', { tag: '@nodata' }, () => {
  // exe: the entry sets `[0x4C0D44]` = 4, the first pig's row (0x42D126);
  // NEXT PLAYER is row 3, where the light comes up (0x42D21E..0x42D225).
  expect(FIRST_PIG).toBe(4)
  expect(SideAction.NextPlayer).toBe(3)
  expect(pigOf(3)).toBeNull()
  expect(pigOf(4)).toBe(0)
  expect(pigOf(8)).toBe(4)
})

test('R3: up and down walk the actions or the pigs, stop at the ends and never cross', { tag: '@nodata' }, () => {
  // exe: 0x42AD21..0x42ADE8 — the actions a column clamped to 0..3, the pigs
  // one clamped to 0..4, no wrap.
  expect(stepSideRow(0, -1)).toBe(0)
  expect(stepSideRow(2, 1)).toBe(3)
  expect(stepSideRow(3, 1)).toBe(3)
  expect(stepSideRow(4, -1)).toBe(4)
  expect(stepSideRow(5, -1)).toBe(4)
  expect(stepSideRow(8, 1)).toBe(8)
})

test('R4: the actions read RENAME TEAM, CHANGE TEAM, CHANGE RANKS and NEXT PLAYER, START GAME on the last side', { tag: '@nodata' }, () => {
  // exe: fetext 130..133 (frontend/player-screen.md § The actions' words), and
  // 0x428F18..0x428F58 prints the string after NEXT PLAYER's, 134, for the
  // last side.
  expect(actionTexts(false)).toEqual([130, 131, 132, 133])
  expect(actionTexts(true)).toEqual([130, 131, 132, 134])
})

test("R2: a pig's class is fetext 482 + class on this board", { tag: '@nodata' }, () => {
  // exe: 0x4289B3..0x4289E7 — with more teams than one the class line is
  // fetext 482 + class.
  expect(sideClassText(4)).toBe(486)
  expect(sideClassText(0)).toBe(482)
})

test("R2: the badges are the record's own table, a GRUNT's and a COMMANDO's among them", { tag: '@nodata' }, () => {
  // exe: table 0x4D29F8 (0x41D585..0x41D5A2, 0x41D66C), classes 0..16 — GRUNT
  // FEBMP 211 `Hgren`, COMMANDO 212 `Hpara`, and one picture a career; 14..16
  // have the heavy's.
  expect(Array.from({ length: 17 }, (_, rank) => sideBadge(rank))).toEqual([
    'Hgren',
    ...Array(3).fill('pcHweap'),
    'Hpara',
    ...Array(3).fill('sappr'),
    ...Array(3).fill('snipr'),
    ...Array(3).fill('pcmedic'),
    ...Array(3).fill('pcHweap')
  ])
  expect(SIDE_BADGES).toHaveLength(6)
})

test('only the swap-armed portrait breathes; with nothing armed none does', { tag: '@nodata' }, () => {
  // exe: 0x41D356..0x41D363 — a slot's portrait takes the fcos width only when
  // the slot is `[0x4C0C58]`, every other is drawn at 0x1000; `[0x4C0C58]` is
  // the menu's pig only while SWAP POSITION is armed (0x42C812) and −1 after
  // (0x42BD6C, 0x42D7F8, 0x42DDAB) — frontend/player-screen.md, the paragraph
  // on the swap-armed portrait. The lit pig is no part of it.
  const slots = [0, 1, 2, 3, 4]
  expect(slots.map((slot) => breathes(slot, null))).toEqual([false, false, false, false, false])
  expect(slots.map((slot) => breathes(slot, 2))).toEqual([false, false, true, false, false])
})
