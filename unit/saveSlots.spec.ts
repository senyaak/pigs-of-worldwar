// The save slots, and which one a new campaign takes (#200). Pure, no Electron,
// no installation.
//
// The eight names are the exe's (`army/notes.md` in the disasm repo, 0x42C3E7
// and 0x42C52D). Which slot a new game takes is the remake's own — ours
// autosaves where the original asks on a SAVE ARMY screen — and the rule is
// the one #200 states: a new game writes only over the oldest of the eight,
// only when none is free, and never over another file in the folder or a save
// that could not be read.

import { test, expect } from '@playwright/test'

import { SLOTS, slotForNewGame } from '../src/lib/game/saveSlots'

test('there are eight slots, savearmy0..7', { tag: '@nodata' }, () => {
  // exe: army/notes.md — `sprintf("%s%d", "savearmy", slot)` at 0x42C3E7, and
  // the no-save arm at 0x42C52D walks slots 0..7.
  expect(SLOTS).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => `savearmy${i}`))
})

test('a new game takes the first free slot', { tag: '@nodata' }, () => {
  expect(slotForNewGame([], [])).toBe('savearmy0')
  expect(slotForNewGame(['savearmy0', 'savearmy2'], [])).toBe('savearmy1')
})

test('a file that is not a slot does not take a slot, and is never the oldest', { tag: '@nodata' }, () => {
  // #200: eight saves and an older stray file — the listing's last name is the
  // stray, and the campaign goes over the oldest SLOT instead.
  const newestFirst = [...SLOTS.filter((s) => s !== 'savearmy5'), 'savearmy5', 'stray']
  expect(slotForNewGame(newestFirst, [])).toBe('savearmy5')
  // Fewer than eight slots and a stray: the stray does not fill a slot.
  expect(slotForNewGame(['stray', 'savearmy0'], [])).toBe('savearmy1')
})

test('a save that could not be read keeps its slot', { tag: '@nodata' }, () => {
  // #200: the listing leaves an unreadable save out, but its slot is not free.
  expect(slotForNewGame([], ['savearmy0'])).toBe('savearmy1')
  expect(slotForNewGame(['savearmy1'], ['savearmy0'])).toBe('savearmy2')
})

test('all eight taken, the oldest READABLE slot is the one written over', { tag: '@nodata' }, () => {
  // savearmy7 is the oldest of all, but could not be read.
  const readable = SLOTS.filter((s) => s !== 'savearmy7').reverse()
  expect(slotForNewGame(readable, ['savearmy7'])).toBe('savearmy0')
})

test('eight slots, none of them readable, leave no slot to take', { tag: '@nodata' }, () => {
  expect(slotForNewGame(['stray'], SLOTS)).toBeNull()
})
