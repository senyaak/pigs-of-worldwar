// NETWORK: CONNECT's address entry (lib/game/network/address.ts; issue #701
// R2). Every value asserted is the exe's, cited beside it
// (`frontend/network-connect.md` § The address entry, in the disasm repo).

import { test, expect } from '@playwright/test'

import {
  BACKSPACE_CHAR,
  EMPTY_SEARCH,
  ENTER_CHAR,
  Typed,
  goodAddress,
  openEntry,
  searchedAddress,
  takesChar,
  typeAddress
} from '../src/lib/game/network/address'
import type { AddressEntry } from '../src/lib/game/network/address'

/** Types a whole string into an entry opened at 0, a second later. */
const typed = (text: string): AddressEntry =>
  [...text].reduce((entry, char) => typeAddress(entry, char, 1000).entry, openEntry(0))

test('R2: only digits, dots, ENTER and BACKSPACE reach the entry', { tag: '@nodata' }, () => {
  // exe: 0x47EF4A..0x47EF87 — WM_CHAR hands `0`..`9`, `.`, ENTER and BACKSPACE
  // to 0x42E660; the WM_KEYDOWN arm returns before its key table while the
  // entry is open (0x47EC0A..0x47EC15), so ESC and the arrows do nothing.
  for (const char of '0123456789.') expect(takesChar(char)).toBe(true)
  expect(takesChar(ENTER_CHAR)).toBe(true)
  expect(takesChar(BACKSPACE_CHAR)).toBe(true)
  for (const char of ['a', ' ', ':', '\u001b', '-']) expect(takesChar(char)).toBe(false)
  expect(typeAddress(openEntry(0), 'a', 1000).typed).toBe(Typed.Ignored)
})

test('R2: the field starts empty, takes digits and dots, BACKSPACE deletes and on empty gives up', { tag: '@nodata' }, () => {
  // exe: 0x42D415..0x42D434 copies the never-written 0x51A808 into the buffer:
  // empty on every visit. 0x42E68B..0x42E6C5 appends; 0x42E766..0x42E78D
  // removes the last, or closes the entry (`[0x51ABCC]` = 0) on an empty one.
  expect(openEntry(0).text).toBe('')
  const entry = typed('192.168')
  expect(entry.text).toBe('192.168')
  const back = typeAddress(entry, BACKSPACE_CHAR, 1000)
  expect(back).toEqual({ entry: { ...entry, text: '192.16' }, typed: Typed.Changed })
  expect(typeAddress(openEntry(0), BACKSPACE_CHAR, 1000).typed).toBe(Typed.Closed)
})

test('R2: ENTER takes four numbers 0..255 joined by dots and buzzes on anything else', { tag: '@nodata' }, () => {
  // exe: 0x42E6D4..0x42E70A — four strtol reads in base 10, each with digits
  // and in 0..255, the first three followed by `.`, nothing read after the
  // fourth; a refusal plays sound 21 (0x42E739..0x42E73D), an acceptance sets
  // `[0x51ABCC]` = 2 (0x42E749..0x42E75A).
  expect(goodAddress('127.0.0.1')).toBe(true)
  expect(goodAddress('255.255.255.255')).toBe(true)
  expect(goodAddress('1.2.3.4.5')).toBe(true)
  expect(goodAddress('1.2.3.4..')).toBe(true)
  expect(goodAddress('256.0.0.1')).toBe(false)
  expect(goodAddress('1.2.3')).toBe(false)
  expect(goodAddress('1..2.3')).toBe(false)
  expect(goodAddress('1.2.3.')).toBe(false)
  expect(goodAddress('.1.2.3')).toBe(false)
  expect(typeAddress(typed('10.0.0.7'), ENTER_CHAR, 1000).typed).toBe(Typed.Confirmed)
  expect(typeAddress(typed('10.0.0'), ENTER_CHAR, 1000).typed).toBe(Typed.Refused)
})

test('R2: an empty field searches 10.11.11.116, and not in the first half second', { tag: '@nodata' }, () => {
  // exe: 0x42E70C..0x42E733 — an empty buffer is accepted only once more than
  // 500 ms (timeGetTime) have passed since the entry opened (`[0x51AC20]`,
  // 0x42E94F), ignored before; 0x42E970..0x42E9A0 hands 0x4C0E9C,
  // `10.11.11.116`, to the connection when the buffer is empty (the defect).
  expect(typeAddress(openEntry(0), ENTER_CHAR, 400).typed).toBe(Typed.Ignored)
  expect(typeAddress(openEntry(0), ENTER_CHAR, 500).typed).toBe(Typed.Ignored)
  expect(typeAddress(openEntry(0), ENTER_CHAR, 501).typed).toBe(Typed.Confirmed)
  expect(EMPTY_SEARCH).toBe('10.11.11.116')
  expect(searchedAddress(openEntry(0))).toBe('10.11.11.116')
  expect(searchedAddress(typed('10.0.0.7'))).toBe('10.0.0.7')
})

test('R2: at 31 characters the field takes no key at all, ENTER and BACKSPACE included', { tag: '@nodata' }, () => {
  // exe: 0x42E663..0x42E675 — with more than 30 characters in the buffer
  // 0x42E660 returns at once whatever the character: the defect that leaves
  // the screen with no way out.
  const thirty = typed('1'.repeat(30))
  expect(thirty.text.length).toBe(30)
  const full = typeAddress(thirty, '2', 1000)
  expect(full.entry.text.length).toBe(31)
  for (const char of ['3', '.', ENTER_CHAR, BACKSPACE_CHAR]) {
    expect(typeAddress(full.entry, char, 1000)).toEqual({ entry: full.entry, typed: Typed.Ignored })
  }
})
