// Which letters a frontend screen's title is printed in, by its kind, and where
// the big ones land (ui/titlePrinter.ts; `frontend/name-entry.md` § The title
// and `frontend/words-and-boxes.md`, in the disasm repo). That they are painted
// there, e2e/001/title-font.spec.ts.
import { test, expect } from '@playwright/test'

import type { Font } from '../src/renderer/src/ui/font'
import { TitledKind, titleBox } from '../src/renderer/src/ui/titleBox'
import { TitleLetters, printBigTitle, titleFont } from '../src/renderer/src/ui/titlePrinter'

/** CHARS3's own widths of the letters below (`FEText/chars3.tab`). */
const WIDTHS: Record<string, number> = {
  A: 9, C: 8, D: 8, E: 9, G: 8, H: 9, I: 2, L: 8, M: 11, N: 8, O: 9, P: 8, R: 8, S: 8, T: 8, U: 8, V: 9, Y: 10, '-': 8
}

interface Drawn {
  text: string
  x: number
  y: number
}

/** A font that measures as `loadFont` does, a tracking of 3 after every letter,
 * and writes down what it is asked to draw. */
const fontOf = (name: string, height: number, drawn: Drawn[] = []): Font => ({
  name,
  height,
  measure: (text) => [...text].reduce((sum, letter) => sum + WIDTHS[letter] + 3, 0),
  draw: (_, text, x, y) => drawn.push({ text, x, y })
})

/** What `printBigTitle` draws, and the rows it leaves of it. */
const print = (text: string, box: { x: number; y: number; width: number }, turn = 0): { drawn: Drawn[]; clip: number[] } => {
  const drawn: Drawn[] = []
  const clip: number[] = []
  const context = {
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    clip: () => {},
    rect: (...at: number[]) => clip.push(...at)
  } as unknown as CanvasRenderingContext2D
  printBigTitle(context, fontOf('CHARS3', 30, drawn), text, box, turn)
  return { drawn, clip }
}

const FONTS: Record<TitleLetters, Font> = {
  [TitleLetters.Big]: fontOf('CHARS3', 30),
  [TitleLetters.Lit]: fontOf('chars2L', 16),
  [TitleLetters.Plain]: fontOf('CHARS2', 16)
}
const isBig = (kind: TitledKind): boolean => titleFont(kind, FONTS).name === 'CHARS3'

test('NAME ENTRY is titled in CHARS3, not the light CHARS2', { tag: '@nodata' }, () => {
  // exe: 0x427951..0x42795D — kind 0's entry of the table 0x427BD4 takes the
  // title's printer to [0x51BA58], built from FETEXT\CHARS3 (0x426B16).
  expect(isBig(TitledKind.NameEntry)).toBe(true)
})

test('the main menu’s kind, SELECT TEAM’s and the squad’s are titled in CHARS3', { tag: '@nodata' }, () => {
  // exe: the table 0x427BD4 — kinds 1, 2, 4 and 5 go where kind 0 does. Kind 4,
  // records 4..9, has no screen here.
  expect([TitledKind.Machine, TitledKind.Team, TitledKind.Player].map(isBig)).toEqual([true, true, true])
})

test('a kind over 5 keeps CHARS2, in the shade it had', { tag: '@nodata' }, () => {
  // exe: 0x427951..0x427954 — over 5 the table is passed by, and the printer
  // stays [0x51BA54], CHARS2.
  const small = [
    TitledKind.Load,
    TitledKind.Confirm,
    TitledKind.Career,
    TitledKind.Controls,
    TitledKind.LevelSelect,
    TitledKind.Network,
    TitledKind.Lobby
  ]
  expect(small.map((kind) => titleFont(kind, FONTS).name)).toEqual([
    'CHARS2',
    'chars2L',
    'chars2L',
    'CHARS2',
    'CHARS2',
    'CHARS2',
    'CHARS2'
  ])
})

test('PLEASE NAME YOUR TEAM is 235 wide from x 200, its top the box’s 21', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md § Folded to the screen — record 15: 200..435
  // across, 21..51 down. The measure 0x431910 takes a letter as its width and
  // 3, a space as 8, and the last 3 off; the pen is (375 − 235) / 2 (0x430F63).
  const { drawn, clip } = print('PLEASE NAME YOUR TEAM', titleBox(TitledKind.NameEntry))
  expect(drawn[0]).toEqual({ text: 'PLEASE', x: 200, y: 21 })
  expect(clip).toEqual([200, 21, 235, 30])
  // Each word after a space of 8, no tracking with it (0x4316B2..0x4316C4):
  // PLEASE takes 8 + 8 + 9 + 9 + 8 + 9 and six times 3.
  expect(drawn[1]).toEqual({ text: 'NAME', x: 200 + 69 + 8, y: 21 })
  expect(drawn.map(({ text }) => text)).toEqual(['PLEASE', 'NAME', 'YOUR', 'TEAM'])
})

test('an odd rest of the box is truncated: MAIN MENU at x 341, MULTI-PLAYER at x 222', { tag: '@nodata' }, () => {
  // exe: 0x430F5C..0x430F61 — the halving truncates. 95 wide in 181 from 298,
  // and 130 in 425 from 75.
  expect(print('MAIN MENU', titleBox(TitledKind.Machine)).drawn[0]).toEqual({ text: 'MAIN', x: 341, y: 132 })
  expect(print('MULTI-PLAYER', titleBox(TitledKind.Team)).drawn[0]).toEqual({ text: 'MULTI-PLAYER', x: 222, y: 38 })
})

test('the longest name a team can have stays inside the PLAYER screen’s box', { tag: '@nodata' }, () => {
  // exe: frontend/name-entry.md — thirteen letters (0x42CFBD), and M, 11, is as
  // wide as the alphabet's letters come: 179 of the box's 250.
  const box = titleBox(TitledKind.Player)
  const [x, , width] = print('M'.repeat(13), box).clip
  expect([x, width]).toEqual([236, 179])
  expect(x + width).toBeLessThanOrEqual(box.x + box.width)
})

test('the main menu’s title is cut and dropped by its plate’s turn, by CHARS3’s own height', { tag: '@nodata' }, () => {
  // exe: frontend/words-and-boxes.md § the words riding the TURN, 0x431827..
  // 0x4318A0 — for a turn v the letter keeps 30·(100 − |v|)/100 rows and lands
  // 2·(6v/100 − 30·(100 − |v|)/200 + 15) lower, each quotient truncated. The
  // turns are widget 7's, 0x41F2C1..0x41F2E9.
  const box = { x: 0, y: 100, width: 300 }
  const at = (turn: number): [number, number] => {
    const { drawn, clip } = print('MAIN', box, turn)
    expect(clip[1], 'the rows are kept from the letter’s own top').toBe(drawn[0].y)
    return [drawn[0].y - box.y, clip[3]]
  }
  expect(at(0)).toEqual([0, 30])
  expect(at(30)).toEqual([12, 21])
  expect(at(90)).toEqual([38, 3])
  expect(at(-90)).toEqual([18, 3])
  expect(at(-40)).toEqual([8, 18])
  // Turned right over it is gone.
  expect(print('MAIN', box, 100).drawn).toEqual([])
})
