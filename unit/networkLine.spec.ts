// NETWORK: PLAYERS's typed line and the menus' UP and DOWN on records 47 and 48
// (lib/game/network/line.ts, lobby.ts; issue #701 R2, R3, R8; ENTER, issue #719
// R2). Every value
// asserted is the exe's, cited beside it (`frontend/network-lobby.md` § The
// keys on record 49, `frontend/network-connect.md` § What the five screens
// share, in the disasm repo).

import { test, expect } from '@playwright/test'

import { LINE_MOST, LineTyped, chatTakes, typeLine } from '../src/lib/game/network/line'
import { stepRow } from '../src/lib/game/network/lobby'

test('R8: letters, a space and , . ? \' make the line; digits and the rest do nothing', { tag: '@nodata' }, () => {
  // exe: 0x47EE9F..0x47EF37 — WM_CHAR hands the chat line a letter, a space,
  // `,` `.` `?` `'`, BACKSPACE, ENTER or ESC; anything else, digits included,
  // does nothing.
  for (const char of ['a', 'Z', ' ', ',', '.', '?', "'", '\b', '\r', '\u001b']) expect(chatTakes(char), char).toBe(true)
  for (const char of ['1', '0', '!', '-', '\t', ';']) expect(chatTakes(char), char).toBe(false)
  let line = ''
  for (const char of "hi, ok?'") line = typeLine(line, char).line
  expect(line).toBe("hi, ok?'")
  expect(typeLine('ab', '7')).toEqual({ line: 'ab', typed: LineTyped.Kept })
})

test('R8: BACKSPACE deletes, and on an empty line goes back; ESC goes back', { tag: '@nodata' }, () => {
  // exe: 0x42ED92..0x42EDA0 — BACKSPACE takes the last character off, and on
  // an empty line goes back; 0x42ED3B..0x42ED45 — ESC goes back whatever the
  // line holds.
  expect(typeLine('ab', '\b')).toEqual({ line: 'a', typed: LineTyped.Changed })
  expect(typeLine('', '\b')).toEqual({ line: '', typed: LineTyped.Back })
  expect(typeLine('ab', '\u001b')).toEqual({ line: 'ab', typed: LineTyped.Back })
})

test('R8: the line holds at most 106 characters', { tag: '@nodata' }, () => {
  // exe: 0x42ED26..0x42ED31 — a character is added only while the line is under
  // 106.
  expect(LINE_MOST).toBe(106)
  const full = 'a'.repeat(106)
  expect(typeLine(full, 'b')).toEqual({ line: full, typed: LineTyped.Kept })
  expect(typeLine('a'.repeat(105), 'b').line).toHaveLength(106)
})

test('#719 R2: ENTER sends the line and clears it; on an empty line it does nothing', { tag: '@nodata' }, () => {
  // exe: 0x42ED4D..0x42ED4F — an empty line returns; 0x42ED6B, 0x42ED8A — any
  // other is sent and cleared.
  expect(typeLine('hello', '\r')).toEqual({ line: '', typed: LineTyped.Sent })
  expect(typeLine('', '\r')).toEqual({ line: '', typed: LineTyped.Kept })
})

test('R1, R3: UP and DOWN wrap over the rows; a screen of none ignores both', { tag: '@nodata' }, () => {
  // exe: 0x42A6F0..0x42A6F4 — kinds over 17 take the default arms: 0x42A739
  // (less 1, plus the count when negative) and 0x42A8A9 (plus 1, less the count
  // when it reaches it); 0x42A6D8 — a record of no rows returns first.
  expect(stepRow(0, -1, 3)).toBe(2)
  expect(stepRow(2, 1, 3)).toBe(0)
  expect(stepRow(1, 1, 3)).toBe(2)
  expect(stepRow(0, 1, 0)).toBe(0)
})
