// The control bindings (lib/game/controlBindings.ts).
//
// Every number asserted here is read out of the exe; the comment beside each
// says where (`frontend/control-bindings.md` and `frontend/controller-setup.md`
// in the disasm repo, and the addresses).

import { test, expect } from '@playwright/test'

import {
  JOY_BUTTON_TEXT,
  KEY_DEFAULTS,
  KEY_NAME_TEXT,
  NAMED_CODES,
  PAD_DEFAULTS,
  ROW_WORDS,
  UNKNOWN_KEY_TEXT,
  defaultBindings,
  keyNameText,
  padButtonNumber,
  rowTakesPad,
  storeKey,
  storePad
} from '../src/lib/game/controlBindings'

test('the defaults are the globals 0x482340 writes', { tag: '@nodata' }, () => {
  // exe: 0x482345..0x4823C9 — UP, DOWN, LEFT, RIGHT, BACKSPACE, SPACE, R.SHIFT,
  // RETURN, R.CTRL, PAD7, PAGE DOWN, PAGE UP, PAD/, PAD*, ESC, PAD. by word.
  expect(KEY_DEFAULTS).toEqual([0xc8, 0xd0, 0xcb, 0xcd, 0x0e, 0x39, 0x36, 0x1c, 0x9d, 0x47, 0xd1, 0xc9, 0xb5, 0x37, 0x01, 0x53])
  // exe: 0x4823D2..0x482432 — the pad masks of words 4..15; PAUSE (word 14) is
  // button index 8, mask 0x100 (0x482417).
  expect(PAD_DEFAULTS.slice(4)).toEqual([0x10, 0x01, 0x08, 0x02, 0x40, 0x80, 0x04, 0x20, 0x400, 0x800, 0x100, 0x200])
  const fresh = defaultBindings()
  expect(fresh.rebound).toBe(false)
  expect(fresh.keys).toEqual(KEY_DEFAULTS)
})

test('the twelve rows bind words 0..8, 10, 11 and 14', { tag: '@nodata' }, () => {
  // exe: the table 0x4D3010 read through 0x482490 — PAUSE, row 11, is word 14.
  expect(ROW_WORDS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 14])
  // exe: 0x42E053 and 0x42E270 — only words of 4 and up carry a pad line.
  expect(Array.from({ length: 12 }, (_, row) => rowTakesPad(row))).toEqual([
    false, false, false, false, true, true, true, true, true, true, true, true
  ])
})

test('a key is named by its place in the DirectInput table, else UNKNOWN KEY', { tag: '@nodata' }, () => {
  // exe: the table at 0x4C0110 holds 97 codes ended by -1; the name is fetext
  // 361 + the place (0x42DFE3), 458 when it is not there (0x42DFF7).
  expect(NAMED_CODES).toHaveLength(97)
  expect(keyNameText(0x01)).toBe(KEY_NAME_TEXT) // ESC, the first
  expect(keyNameText(0x39)).toBe(KEY_NAME_TEXT + 55) // SPACE: 0x38 is not in the table
  expect(keyNameText(0xc8)).toBe(KEY_NAME_TEXT + 88) // UP KEY
  expect(keyNameText(0x38)).toBe(UNKNOWN_KEY_TEXT) // LEFT ALT has no name
  expect(KEY_NAME_TEXT).toBe(361)
  expect(UNKNOWN_KEY_TEXT).toBe(458)
  expect(JOY_BUTTON_TEXT).toBe(459)
})

test('JOY BUTTON is the lowest set bit plus one, 0 for none', { tag: '@nodata' }, () => {
  // exe: 0x42DE80 returns the lowest set bit or -1, and 0x42E069 adds one.
  expect(padButtonNumber(0x100)).toBe(9)
  expect(padButtonNumber(0x0a)).toBe(2)
  expect(padButtonNumber(0)).toBe(0)
})

test('the key store swaps with the FIRST other word holding the key, passing over 12 and 13', { tag: '@nodata' }, () => {
  const bindings = defaultBindings()
  // FIRE (row 5, word 5) takes RETURN, which WEAPONS MENU (word 7) held: the
  // two swap, and the flag is set (exe: 0x42E1F5..0x42E240, 0x42E208).
  storeKey(bindings, 5, 0x1c)
  expect(bindings.keys[5]).toBe(0x1c)
  expect(bindings.keys[7]).toBe(0x39)
  expect(bindings.rebound).toBe(true)

  // Words 12 and 13 are skipped by the walk (0x42E215..0x42E223): binding
  // KEYPAD / (word 12's) to FORWARD leaves word 12 holding it too.
  const skipped = defaultBindings()
  storeKey(skipped, 0, 0xb5)
  expect(skipped.keys[0]).toBe(0xb5)
  expect(skipped.keys[12]).toBe(0xb5)

  // One swap at most: the walk stops at the first match (0x42E240 → 0x42E248).
  const twice = defaultBindings()
  twice.keys[9] = 0x2d
  twice.keys[15] = 0x2d
  storeKey(twice, 0, 0x2d)
  expect(twice.keys[9]).toBe(0xc8)
  expect(twice.keys[15]).toBe(0x2d)

  // A key no word holds changes the row's word alone.
  const plain = defaultBindings()
  storeKey(plain, 6, 0x2d)
  expect(plain.keys[6]).toBe(0x2d)
  expect(plain.keys.filter((code, word) => code !== KEY_DEFAULTS[word])).toEqual([0x2d])
})

test('the pad store refuses FORWARD..RIGHT and swaps with every equal word', { tag: '@nodata' }, () => {
  const refused = defaultBindings()
  // exe: 0x42E270 — rows 0..3 store nothing and set nothing.
  expect(storePad(refused, 2, 0x01)).toBe(false)
  expect(refused.pad).toEqual(PAD_DEFAULTS)
  expect(refused.rebound).toBe(false)

  const bindings = defaultBindings()
  // JUMP (row 6, word 6) takes button 0, FIRE's: FIRE gets JUMP's old 0x08
  // (exe: 0x42E2B3..0x42E2C8, 0x42E2E6).
  expect(storePad(bindings, 6, 0x01)).toBe(true)
  expect(bindings.pad[6]).toBe(0x01)
  expect(bindings.pad[5]).toBe(0x08)
  expect(bindings.rebound).toBe(true)

  // Every other equal word swaps, not only the first (the loop runs to
  // 0x520918 with no break, 0x42E2CF).
  const many = defaultBindings()
  many.pad[9] = 0x4000
  many.pad[15] = 0x4000
  storePad(many, 4, 0x4000)
  expect(many.pad[4]).toBe(0x4000)
  expect(many.pad[9]).toBe(0x10)
  expect(many.pad[15]).toBe(0x10)

  // The word keeps the low sixteen bits (0x42E2B3), and the swap compares the
  // whole mask, so a mask past bit 15 never matches a word.
  const wide = defaultBindings()
  storePad(wide, 4, 0x10001)
  expect(wide.pad[4]).toBe(0x0001)
  expect(wide.pad[5]).toBe(0x0001)
})
