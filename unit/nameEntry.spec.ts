// PHASE 002 (domain) — typing a name on the frontend's letter grid.
//
// The rules are the exe's (`frontend/notes.md` in the disasm repo): the
// alphabet is one 42-character string, the cursor is an index into it, and the
// three values past its end are DELETE, SPACE and ENTER in that order.

import { test, expect } from '@playwright/test'

import {
  ALPHABET,
  KEYS,
  PIG_NAME_MAX,
  TEAM_NAME_MAX,
  keyAt,
  letterAt,
  lineText,
  litCellShows,
  moveCursor,
  newEntry,
  oldNameShows,
  padded,
  press,
  type
} from '../src/lib/game/nameEntry'
import type { Alphabet, NameEntry } from '../src/lib/game/nameEntry'

/** The exe's own shape: ten letters across, five rows down, and the keys as
 * an eleventh column (`frontend/name-entry.md` § The shape, 0x4313B6..0x431409;
 * `ui/nameGrid.ts` works it out and `unit/nameGrid.spec.ts` holds it). */
const GRID: Alphabet = { letters: ALPHABET, columns: 10, rows: 5 }

const DELETE = 42
const SPACE = 43
const ENTER = 44

/** An entry with `text` typed, so nothing old stands on it any more. */
const typed = (text: string, cursor = 0): NameEntry => ({ name: text, old: null, cursor })
const at = (cursor: number): NameEntry => typed('', cursor)
/** An entry just opened on a name to change. */
const naming = (old: string): NameEntry => newEntry(GRID, old)

test('the alphabet is the exe\'s own 42 characters', { tag: '@nodata' }, () => {
  expect(ALPHABET).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ-*&'+,0123456789")
  expect(ALPHABET).toHaveLength(42)
  // exe: frontend/name-entry.md — record 18, PLEASE NAME YOUR TEAM, opens
  // with the maximum at 13 (0x42CFBD in its arm 0x42CFB0); 11 is the level
  // code's (0x42CE6E). Thirteen is what lets NAUGHTY PIGS, twelve, be typed.
  expect(TEAM_NAME_MAX).toBe(13)
  expect(PIG_NAME_MAX).toBe(7)
})

test('the three keys live past the end of the alphabet', { tag: '@nodata' }, () => {
  expect(KEYS).toEqual(['delete', 'space', 'enter'])
  expect(keyAt(at(41), GRID)).toBeNull()
  expect(letterAt(at(41), GRID)).toBe('9')
  expect(keyAt(at(42), GRID)).toBe('delete')
  expect(keyAt(at(43), GRID)).toBe('space')
  expect(keyAt(at(44), GRID)).toBe('enter')
  expect(letterAt(at(44), GRID)).toBeNull()
})

test('a letter appends until the name is full', { tag: '@nodata' }, () => {
  expect(press(at(0), GRID, 3).entry.name).toBe('A')
  // D would be the fourth, and three is the limit.
  expect(press(typed('ABC', 3), GRID, 3).entry.name).toBe('ABC')
})

test('DELETE drops the last character and SPACE adds one', { tag: '@nodata' }, () => {
  const del = typed('AB', DELETE)
  expect(press(del, GRID, TEAM_NAME_MAX).entry.name).toBe('A')
  // …and an empty name is left alone rather than going negative.
  expect(press({ ...del, name: '' }, GRID, TEAM_NAME_MAX).entry.name).toBe('')
  const space = typed('AB', SPACE)
  expect(press(space, GRID, TEAM_NAME_MAX).entry.name).toBe('AB ')
  expect(press(typed('ABC', SPACE), GRID, 3).entry.name).toBe('ABC')
})

test('R5 after another key ENTER refuses an empty name and otherwise hands it over', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The alphabet, 0x42AF50 — an empty buffer is
  // refused with sound 21 (0x42B03B..0x42B050, frontend/level-code.md).
  expect(press(at(44), GRID, TEAM_NAME_MAX)).toMatchObject({ refused: true })
  expect(press(typed('TOMMY', ENTER), GRID, TEAM_NAME_MAX).accepted).toBe('TOMMY')
})

test('ENTER judges the name as typed, and hands it over as typed', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § The alphabet, 0x42AF50 — ENTER refuses only
  // an EMPTY buffer (0x42B03B..0x42B050, frontend/level-code.md) and SPACE
  // appends byte 1, not 0, so a name of one SPACE is not empty: it passes.
  const oneSpace = press(typed(' ', ENTER), GRID, TEAM_NAME_MAX)
  expect(oneSpace.refused).toBeUndefined()
  expect(oneSpace.accepted).toBe(' ')
  expect(press(typed('   ', ENTER), GRID, TEAM_NAME_MAX).accepted).toBe('   ')
  // exe: the same note, 0x42B052..0x42B083 — the buffer is copied whole to
  // its destination, so spaces at either end stay.
  expect(press(typed('TOMMY  ', ENTER), GRID, TEAM_NAME_MAX).accepted).toBe('TOMMY  ')
  expect(press(typed(' A B ', ENTER), GRID, TEAM_NAME_MAX).accepted).toBe(' A B ')
})

test('the cursor wraps both ways over the grid', { tag: '@nodata' }, () => {
  // exe: 0x42AE30 — ±1 in x and y over the 10 × 5, wrapping both ways, the
  // keys' column one past the last (frontend/name-entry.md § The shape).
  // Row 0 is A..J; one left of A is the keys' column.
  expect(moveCursor(at(0), -1, 0, GRID).cursor).toBe(42)
  // One right of J wraps to the keys' column too, then round to A.
  expect(moveCursor(at(9), 1, 0, GRID).cursor).toBe(42)
  expect(moveCursor(at(42), 1, 0, GRID).cursor).toBe(0)
  // Down a row is ten along; up from the top row lands on the bottom one,
  // where 8 stands alone with 9.
  expect(moveCursor(at(0), 0, 1, GRID).cursor).toBe(10)
  expect(moveCursor(at(0), 0, -1, GRID).cursor).toBe(40)
})

test('the keys are a column three tall and wrap among themselves', { tag: '@nodata' }, () => {
  expect(moveCursor(at(42), 0, 1, GRID).cursor).toBe(43)
  expect(moveCursor(at(44), 0, 1, GRID).cursor).toBe(42)
  expect(moveCursor(at(42), 0, -1, GRID).cursor).toBe(44)
})

test('a place past the last letter lands on the last letter', { tag: '@nodata' }, () => {
  // The shipped grid's bottom row is 8 and 9 alone: down from 7, the last
  // column, lands on 9.
  expect(moveCursor(at(39), 0, 1, GRID).cursor).toBe(41)
  // And a smaller one, to see the tail.
  const ragged: Alphabet = { letters: 'ABCDEFGH', columns: 3, rows: 3 }
  // Row 2 is G, H and an empty place; moving down onto it lands on H.
  expect(moveCursor(at(5), 0, 1, ragged).cursor).toBe(7)
})

test('the field pads the name out with dots', { tag: '@nodata' }, () => {
  expect(padded('', TEAM_NAME_MAX)).toBe('.............')
  expect(padded('TOMMY', TEAM_NAME_MAX)).toBe('TOMMY........')
  expect(padded('TOOLONGANAME', 4)).toBe('TOOLONGANAME')
})

/** The three screens of kind 0, each with its maximum: 0x42CFBD, 0x42CEB7,
 * 0x42CE6E. */
const SCREENS = [
  { screen: 'the team', max: TEAM_NAME_MAX, old: 'PIGS' },
  { screen: 'the pig', max: PIG_NAME_MAX, old: 'NOBBY' },
  { screen: 'the level code', max: 11, old: null }
]
for (const { screen, max, old } of SCREENS) {
  test(`#1317 R1, R2 ${screen}: a letter or SPACE typed is its cell pressed, and the cursor ends on OK`, { tag: '@nodata' }, () => {
    // exe: frontend/name-entry-back.md § A key of the keyboard,
    // 0x42E440..0x42E4F8; SPACE 0x42E4BF..0x42E4CA.
    for (const [character, cell] of [['A', 0], ['Z', 25], [' ', SPACE]] as const) {
      const from = { ...newEntry(GRID, old), cursor: 7 }
      const cellPressed = press({ ...from, cursor: cell }, GRID, max).entry
      expect(type(from, GRID, max, character)).toEqual({ ...cellPressed, cursor: ENTER })
      expect(type(from, GRID, max, character)).toEqual({ name: character, old: null, cursor: ENTER })
    }
    // exe: 0x42AFF8..0x42AFFA, 0x42B09E..0x42B0A0 — a full name takes neither,
    // and the cursor still goes to OK: the key was a press.
    const full = typed('X'.repeat(max))
    expect(type(full, GRID, max, 'A')).toEqual({ ...full, cursor: ENTER })
    expect(type(full, GRID, max, ' ')).toEqual({ ...full, cursor: ENTER })
  })
}

test('#1317 digits, marks and every other key type nothing, in the alphabet or not', { tag: '@nodata' }, () => {
  // exe: 0x47EBE3..0x47EBF0 — A..Z and SPACE alone are handed on.
  for (const other of ['0', '9', '-', '*', '&', "'", '+', ',', '!', 'a', '', 'AB']) {
    expect(type(at(0), GRID, TEAM_NAME_MAX, other), other).toBeNull()
  }
})

test('R2 a name entry opens on OK, and OK there and then keeps the old name', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry-line.md § The cursor starts on OK,
  // 0x42CEE8..0x42CEF9, 0x42CF35..0x42CF4D, 0x42CFCD..0x42CFE4.
  expect(naming('NOBBY').cursor).toBe(ENTER)
  expect(newEntry(GRID, null).cursor).toBe(ENTER)
  // exe: 0x42B033 → 0x42B085 — with nothing pressed ENTER accepts, and the
  // empty buffer is not copied over the name.
  expect(press(naming('NOBBY'), GRID, PIG_NAME_MAX)).toMatchObject({ accepted: 'NOBBY', kept: true })
  // The old name is not held to the maximum: it is taken as it stands.
  expect(press(naming("TOMMY'S TROTTERS"), GRID, TEAM_NAME_MAX).accepted).toBe("TOMMY'S TROTTERS")
})

test('R3 the first letter, SPACE or DELETE lets go of the old name', { tag: '@nodata' }, () => {
  // exe: 0x42AFF2, 0x42B098, 0x42B0B3 — the three stores that raise the flag
  // [0x51AAFC]; the buffer has been empty since the entry (0x42D524), so a
  // letter starts a new name and adds nothing to the old.
  const pressAt = (cursor: number): NameEntry => press({ ...naming('NOBBY'), cursor }, GRID, PIG_NAME_MAX).entry
  expect(pressAt(0)).toMatchObject({ name: 'A', old: null })
  expect(pressAt(SPACE)).toMatchObject({ name: ' ', old: null })
  expect(pressAt(DELETE)).toMatchObject({ name: '', old: null })
  // The cursor's keys are none of the flag's stores.
  expect(moveCursor(naming('NOBBY'), 1, 0, GRID).old).toBe('NOBBY')
  expect(moveCursor(naming('NOBBY'), 0, 1, GRID).old).toBe('NOBBY')
})

test('R5 an emptied name is refused and SPACE alone is a name, whatever stood before', { tag: '@nodata' }, () => {
  const after = (key: number): NameEntry => ({
    ...press({ ...naming('NOBBY'), cursor: key }, GRID, PIG_NAME_MAX).entry,
    cursor: ENTER
  })
  // exe: 0x42B03B..0x42B050 — the refusal leaves the screen and the flag as
  // they were, so the next ENTER is refused as well.
  const refused = press(after(DELETE), GRID, PIG_NAME_MAX)
  expect(refused).toMatchObject({ refused: true, entry: { name: '', old: null } })
  expect(refused.accepted).toBeUndefined()
  expect(press(refused.entry, GRID, PIG_NAME_MAX).refused).toBe(true)
  // exe: 0x42B0A2 — SPACE is byte 1, so the buffer is not empty.
  const space = press(after(SPACE), GRID, PIG_NAME_MAX)
  expect(space.accepted).toBe(' ')
  expect(space.kept).toBeUndefined()
  // exe: 0x42CE8C — the level code is entered with the flag up: the first
  // ENTER is refused already.
  expect(press(newEntry(GRID, null), GRID, 11).refused).toBe(true)
})

test('R2 the old name is off for 21 frames and on for 20', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry-line.md § What it prints, 0x42869B..0x4286CD —
  // the counter goes down from 0: hidden at -1..-20 and on the frame that puts
  // it back to 20, shown at 19..0.
  const shown = Array.from({ length: 82 }, (_, i) => oldNameShows(i + 1))
  const round = [...Array<boolean>(21).fill(false), ...Array<boolean>(20).fill(true)]
  expect(shown).toEqual([...round, ...round])
})

test('R6 the lit cell shows six frames in ten, an icon key seven', { tag: '@nodata' }, () => {
  // exe: 0x431650..0x431675 — the count steps first, and the cell is drawn at
  // ten times its last digit; a glyph is not blitted at 60 or more (0x4318AB),
  // an icon at more than 60 (0x431C51).
  const over = (icon: boolean): string =>
    Array.from({ length: 20 }, (_, i) => (litCellShows(i + 1, icon) ? '#' : '.')).join('')
  expect(over(false)).toBe('#####....######....#')
  expect(over(true)).toBe('######...#######...#')
})

test('R2 and R3 the line: the old name bare and blinking, then what is typed with its dots, steady', { tag: '@nodata' }, () => {
  // exe: 0x4286C0..0x4286CD — the old name is printed as it stands, no dots.
  expect(lineText(naming('NOBBY'), PIG_NAME_MAX, 1)).toBe('')
  expect(lineText(naming('NOBBY'), PIG_NAME_MAX, 22)).toBe('NOBBY')
  // exe: 0x4286D4..0x428740 — the buffer padded to the maximum, every frame.
  for (const frame of [1, 22]) {
    expect(lineText(at(DELETE), PIG_NAME_MAX, frame)).toBe('.......')
    expect(lineText(typed('PO'), TEAM_NAME_MAX, frame)).toBe('PO...........')
    // The level code, eleven dots from the start (0x42CE8C, 0x42CE6E).
    expect(lineText(newEntry(GRID, null), 11, frame)).toBe('...........')
  }
})
