// Typing a name on the frontend's letter grid — the rules, with no screen.
//
// The original has no text field. It has a STRING and a cursor into it: the
// alphabet is `fetext` 0, and `[record+0x0C]` — the same field every other
// menu uses for "which item is lit" — is which character the cursor is on
// (0x4284D0). Three values past its end are three keys of their own, and their
// order is the order the art is loaded in: `chardel`, `charspc`, `charent`.
//
// Everything here is read out of `0x42AF50` and `0x42AE30`; `frontend/notes.md`
// in the disasm repo carries the addresses line by line.

/**
 * `fetext` 0, and the screen reads it from there rather than from here — this
 * copy is what the tests measure against and what a stripped install falls
 * back to. Screen 11, the level code, uses `fetext` 784, which ships
 * identical.
 */
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ-*&'+,0123456789"

/** `[0x4C1F40]`, set by the arm that opens the screen: THIRTEEN for a team's
 * name — record 18's arm writes 0xD at 0x42CFBD, as record 15's does for a
 * multi-player team — and seven for a pig's, 0x42CEB7. (Eleven is the LEVEL
 * CODE's, 0x42CE6E, which this once took for the team's.) */
export const TEAM_NAME_MAX = 13
export const PIG_NAME_MAX = 7

/** What an unfilled place shows — `fetext` 745, taken one character at a time
 * to fill out the maximum (0x4286D4). An empty team name is thirteen of these. */
export const PAD = '.'

/** The three keys past the end of the alphabet, in the order the cursor
 * reaches them. */
export const KEYS = ['delete', 'space', 'enter'] as const
export type Key = (typeof KEYS)[number]

export interface NameEntry {
  /** What has been typed. Always in capitals: the fonts have no lowercase. */
  readonly name: string
  /** The name that stood before, while nothing has been pressed: the line shows
   * it and ENTER keeps it. Null from the first letter, SPACE or DELETE on, the
   * three keys that raise the exe's flag `[0x51AAFC]` (0x42AFF2, 0x42B098,
   * 0x42B0B3); moving the cursor does not. The level code never has one
   * (0x42CE8C). */
  readonly old: string | null
  /** Where the cursor is: below `alphabet.length` a letter, above it one of
   * `KEYS`. */
  readonly cursor: number
}

export interface Alphabet {
  readonly letters: string
  /** How many letters a row holds, and how many rows they make. The original
   * computes both from the box and the font (0x431380). */
  readonly columns: number
  readonly rows: number
}

/** How many rows `letters` needs at `columns` a row — the exe's own
 * `count / columns + 1` (0x4313D7). */
export function alphabetRows(letters: string, columns: number): number {
  return Math.floor(letters.length / columns) + 1
}

/**
 * A name entry just opened: nothing typed, the cursor on ENTER
 * (0x42CEE8..0x42CEF9, 0x42CF35..0x42CF4D, 0x42CFCD..0x42CFE4) and the name
 * to be changed standing in `old`, null for the level code, which has none
 * (`frontend/name-entry-line.md`).
 */
export function newEntry(alphabet: Alphabet, old: string | null): NameEntry {
  return { name: '', old, cursor: keyCursor('enter', alphabet) }
}

/** Where the cursor is when it is on `key`. */
export function keyCursor(key: Key, alphabet: Alphabet): number {
  return alphabet.letters.length + KEYS.indexOf(key)
}

/** Which key the cursor is on, or null when it is on a letter. */
export function keyAt(entry: NameEntry, alphabet: Alphabet): Key | null {
  const past = entry.cursor - alphabet.letters.length
  return past >= 0 ? KEYS[past] ?? null : null
}

/** The letter the cursor is on, or null when it is on a key. */
export function letterAt(entry: NameEntry, alphabet: Alphabet): string | null {
  return entry.cursor < alphabet.letters.length ? alphabet.letters[entry.cursor] : null
}

/**
 * Move the cursor, wrapping both ways.
 *
 * The grid is `columns` × `rows` of letters with ONE more column beside it
 * holding the three keys — which is what the walk at 0x42AE30 does when the
 * cursor is at or past the count: it takes `cursor - count` for the row and
 * the column past the last as the column, and wraps those three among
 * themselves by 3.
 */
export function moveCursor(entry: NameEntry, dx: number, dy: number, alphabet: Alphabet): NameEntry {
  const { letters, columns, rows } = alphabet
  const count = letters.length
  const onKey = entry.cursor >= count
  let column = onKey ? columns : entry.cursor % columns
  let row = onKey ? entry.cursor - count : Math.floor(entry.cursor / columns)

  column += dx
  row += dy

  if (column > columns) column = 0
  else if (column < 0) column = columns

  // The keys' column is three tall and the letters' is `rows`.
  const height = column === columns ? KEYS.length : rows
  if (row >= height) row = 0
  else if (row < 0) row = height - 1

  if (column === columns) return { ...entry, cursor: count + row }
  // A place past the last letter — the tail of the bottom row — is empty, so
  // the cursor lands on the last letter instead rather than on nothing.
  return { ...entry, cursor: Math.min(row * columns + column, count - 1) }
}

export interface Pressed {
  entry: NameEntry
  /** The finished name, once ENTER has taken it — exactly as typed, or the
   * old one as it stood. */
  accepted?: string
  /** ENTER took the old name: nothing was typed, so nothing is written
   * (0x42B033 → 0x42B085). */
  kept?: boolean
  /** ENTER on an emptied name, which the original answers with sound 21 at
   * 100 (0x42B045..0x42B048). */
  refused?: boolean
}

/**
 * Press whatever the cursor is on.
 *
 * A letter appends unless the name is already at `max`; SPACE appends a space
 * under the same limit (the exe writes byte 1, which is a space in the game's
 * `ASCII - 0x1F`); DELETE drops the last character. Any of the three lets go
 * of the old name, one that changes nothing too. ENTER before them keeps the
 * old name; after them it refuses a name with nothing in it and otherwise
 * hands it over.
 *
 * ENTER judges the name AS TYPED and hands it over as typed: the exe refuses
 * only an empty buffer and otherwise copies the buffer whole to its
 * destination (0x42AF50: the refusal 0x42B03B..0x42B050, the copy
 * 0x42B052..0x42B083; `frontend/name-entry.md` § The alphabet,
 * `frontend/level-code.md`). SPACE is byte 1, not 0, so a name of one SPACE
 * is not empty and passes, and spaces at either end are kept.
 */
export function press(entry: NameEntry, alphabet: Alphabet, max: number): Pressed {
  const key = keyAt(entry, alphabet)
  if (key === 'delete') {
    return { entry: { ...entry, old: null, name: entry.name.slice(0, -1) } }
  }
  if (key === 'enter') {
    if (entry.old !== null) return { entry, accepted: entry.old, kept: true }
    if (entry.name.length === 0) return { entry, refused: true }
    return { entry, accepted: entry.name }
  }
  const character = key === 'space' ? ' ' : letterAt(entry, alphabet)
  if (character === null) return { entry }
  const name = entry.name.length < max ? entry.name + character : entry.name
  return { entry: { ...entry, old: null, name } }
}

/** The keys of the keyboard that type: the window hands on A to Z and SPACE
 * and no other (0x47EBE3..0x47EBF0). */
const TYPES = /^[A-Z ]$/

/**
 * A letter or SPACE off the keyboard (0x42E440..0x42E4F8): the cursor goes to
 * its cell, the cell is pressed, and the cursor ends on ENTER, so that RETURN
 * accepts. A full name takes no more, and the press is a press all the same.
 * Null for a key that types nothing.
 */
export function type(entry: NameEntry, alphabet: Alphabet, max: number, character: string): NameEntry | null {
  if (!TYPES.test(character)) return null
  const cursor = character === ' ' ? keyCursor('space', alphabet) : alphabet.letters.indexOf(character)
  const pressed = press({ ...entry, cursor }, alphabet, max).entry
  return { ...pressed, cursor: keyCursor('enter', alphabet) }
}

/** What has been typed, then dots out to the maximum (0x4286D4). */
export function padded(name: string, max: number): string {
  return name + PAD.repeat(Math.max(0, max - name.length))
}

/** The old name's blink: on for 20 frames and off for 21, the off ones first
 * (0x42869B..0x4286CD). */
const OLD_NAME = { off: 21, on: 20 }

/** Whether the old name shows on the `frame`-th front-end frame it stands for,
 * from 1. */
export function oldNameShows(frame: number): boolean {
  return (frame - 1) % (OLD_NAME.off + OLD_NAME.on) >= OLD_NAME.off
}

/** The lit cell's blink: ten frames round, a letter or the word OK drawn for
 * the first six of them (0x4318AB) and an icon for seven (0x431C51), the count
 * stepped before it is read (0x431650..0x431675). */
const LIT_CELL = { round: 10, word: 6, icon: 7 }

/** Whether the cell under the cursor shows on the `frame`-th front-end frame,
 * from 1: `icon` for DELETE and SPACE, whose keys are pictures. */
export function litCellShows(frame: number, icon: boolean): boolean {
  return frame % LIT_CELL.round < (icon ? LIT_CELL.icon : LIT_CELL.word)
}

/**
 * What the typed line reads on the `frame`-th front-end frame the old name has
 * stood: that name as it is, blinking, and from the first key on what is typed
 * with its dots, steady.
 */
export function lineText(entry: NameEntry, max: number, frame: number): string {
  if (entry.old === null) return padded(entry.name, max)
  return oldNameShows(frame) ? entry.old : ''
}
