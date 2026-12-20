// LOAD GAME and SAVE ARMY, records 10 and 21: the eight slots, where the
// cursor may stand on each and what SELECT takes. Pure, no Electron, no
// installation.
//
// `[exe]` (the disasm repo's `frontend/load-save.md`): one screen, kinds 8 and
// 9, and the kind is all that the differences below ask.

import { test, expect } from '@playwright/test'

import {
  OPENING_ROW,
  SLOTS,
  SlotPress,
  SlotScreen,
  pressSlot,
  standingRow,
  stepSlot
} from '../src/lib/game/saveSlots'

/** Eight slots with armies in these rows. */
const armiesIn = (...rows: number[]): boolean[] => SLOTS.map((_, row) => rows.includes(row))

test('there are eight slots, savearmy0 to savearmy7', { tag: '@nodata' }, () => {
  // exe: the name is built from the row at 0x42C3E7, and the scan on the way in
  // walks 0..7 (0x42D321..0x42D401).
  expect(SLOTS).toEqual([
    'savearmy0',
    'savearmy1',
    'savearmy2',
    'savearmy3',
    'savearmy4',
    'savearmy5',
    'savearmy6',
    'savearmy7'
  ])
})

test('SAVE ARMY opens on the first slot and steps over all eight, empty ones too, wrapping', { tag: '@nodata' }, () => {
  // exe: 0x42DD97: opening a record puts its light on row 0; the push off an
  // empty slot asks for kind 8 (0x4277A1), and SAVE ARMY is kind 9.
  expect(standingRow(SlotScreen.Save, armiesIn(3), OPENING_ROW)).toBe(0)
  // exe: 0x42A749, 0x42A8BD: the hop over an empty slot asks for kind 8 too;
  // the wrap is the general arms' (0x42A739, 0x42A8A9).
  const walked: number[] = []
  for (let row = OPENING_ROW, i = 0; i < 8; i++) walked.push((row = stepSlot(SlotScreen.Save, armiesIn(3), row, 1)))
  expect(walked).toEqual([1, 2, 3, 4, 5, 6, 7, 0])
  expect(stepSlot(SlotScreen.Save, armiesIn(), 0, -1)).toBe(7)
})

test('SAVE ARMY takes whatever slot is lit: full, empty or unreadable, and never asks', { tag: '@nodata' }, () => {
  // exe: 0x42C399: action 25 reads no slot and opens no box before it writes.
  // An unreadable file is an empty slot by the scan (0x42D3E3: 0xFF, `---`).
  for (let row = 0; row < 8; row++) {
    expect(pressSlot(SlotScreen.Save, armiesIn(0, 1), row)).toBe(SlotPress.Take)
  }
})

test('LOAD GAME stands only on a slot that holds an army', { tag: '@nodata' }, () => {
  // exe: 0x4277A1: off an empty slot, down to the next full one.
  expect(standingRow(SlotScreen.Load, armiesIn(2, 5), OPENING_ROW)).toBe(2)
  expect(standingRow(SlotScreen.Load, armiesIn(2, 5), 5)).toBe(5)
  // exe: 0x42A749 and 0x42A8BD: the step goes on past an empty slot, round
  // the ends as well.
  expect(stepSlot(SlotScreen.Load, armiesIn(2, 5), 2, 1)).toBe(5)
  expect(stepSlot(SlotScreen.Load, armiesIn(2, 5), 5, 1)).toBe(2)
  expect(stepSlot(SlotScreen.Load, armiesIn(2, 5), 2, -1)).toBe(5)
  // With all eight empty the light stays.
  expect(stepSlot(SlotScreen.Load, armiesIn(), 0, 1)).toBe(0)
})

test('LOAD GAME takes a full slot, and goes back when all eight are empty', { tag: '@nodata' }, () => {
  expect(pressSlot(SlotScreen.Load, armiesIn(2), 2)).toBe(SlotPress.Take)
  // exe: 0x42C52D: a read that fails looks at the eight files, and only when
  // none is there does the screen go back.
  expect(pressSlot(SlotScreen.Load, armiesIn(2), 0)).toBe(SlotPress.Nothing)
  expect(pressSlot(SlotScreen.Load, armiesIn(), 0)).toBe(SlotPress.Back)
})
