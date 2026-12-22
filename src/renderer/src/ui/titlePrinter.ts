// The letters a frontend screen's TITLE is printed in, by the screen's kind,
// and the printing of the big ones. Where the title stands is `ui/titleBox.ts`.
//
// The frontend holds two text objects, CHARS2 and CHARS3, and its per-frame
// function picks the title's by the KIND (0x427951..0x42795D, the table
// 0x427BD4; `frontend/name-entry.md` § The printer is CHARS3, in the disasm
// repo): kinds 0, 1, 2, 4 and 5 are titled in CHARS3, thirty pixels tall, kind
// 3 and every kind over 5 in CHARS2, sixteen. No menu here is of kind 3 or 4.
//
// CHARS3 is one atlas, so the title's colour picks no shade of it; CHARS2 is
// three, picked by the mean of the title's colour (0x4317ED..0x431823), and the
// shade stands beside the kind in the table below: plain for (100, 100, 60),
// the generic enter's (0x41B35E..0x41B379), light for the confirm box's
// (120, 120, 80) (0x41B607..0x41B615). CAREER PATH's is
// senyaak/pigs-of-worldwar#874.

import type { LineBox } from './frontendBox'
import { FRONTEND_METRICS } from './font'
import type { Font } from './font'
import { TitledKind } from './titleBox'

/** What a title can be printed in. */
export enum TitleLetters {
  /** CHARS3. */
  Big = 'big',
  /** CHARS2's light shade, `chars2L`. */
  Lit = 'lit',
  /** CHARS2 itself. */
  Plain = 'plain'
}

const LETTERS: Record<TitledKind, TitleLetters> = {
  [TitledKind.NameEntry]: TitleLetters.Big,
  [TitledKind.Machine]: TitleLetters.Big,
  [TitledKind.Team]: TitleLetters.Big,
  [TitledKind.Player]: TitleLetters.Big,
  [TitledKind.Load]: TitleLetters.Plain,
  [TitledKind.Confirm]: TitleLetters.Lit,
  [TitledKind.Career]: TitleLetters.Lit,
  [TitledKind.Controls]: TitleLetters.Plain,
  [TitledKind.LevelSelect]: TitleLetters.Plain,
  [TitledKind.Network]: TitleLetters.Plain,
  [TitledKind.Lobby]: TitleLetters.Plain
}

/** The font `kind`'s title is printed in, out of the frontend's
 * (`loadFrontend`). */
export const titleFont = (kind: TitledKind, fonts: Record<TitleLetters, Font>): Font => fonts[LETTERS[kind]]

/** How wide `text` measures: every letter its width and the tracking, a space
 * its own 8 and no tracking, and the last tracking taken off again
 * (0x431910..0x431A3D). */
const measured = (font: Font, words: string[]): number =>
  words.reduce((sum, word) => sum + font.measure(word), 0) +
  (words.length - 1) * FRONTEND_METRICS.space -
  FRONTEND_METRICS.tracking

/**
 * Print a CHARS3 title: one line centred across `box`, its top at the box's own
 * (0x430F41..0x430F63 centres across only).
 *
 * `turn` is how far the plate under it has turned, −100..100, 0 at rest: each
 * letter keeps the top `100 − |turn|` per cent of its height and drops by what
 * it lost and `12·turn/100` more, every quotient the exe's own (0x431827..
 * 0x4318A0).
 *
 * The exe breaks a line wider than its box; no title the game ships or a player
 * can type is one, so nothing here does.
 */
export function printBigTitle(
  context: CanvasRenderingContext2D,
  font: Font,
  text: string,
  box: LineBox,
  turn = 0
): void {
  const words = text.split(' ')
  const width = measured(font, words)
  const kept = 100 - Math.abs(turn)
  const rows = Math.trunc((font.height * kept) / 100)
  if (rows <= 0) return
  const drop =
    2 *
    (Math.trunc((6 * turn) / 100) - Math.trunc((font.height * kept) / 200) + Math.trunc(font.height / 2))
  const top = box.y + (turn === 0 ? 0 : drop)
  let pen = box.x + Math.trunc((box.width - width) / 2)
  context.save()
  context.beginPath()
  context.rect(pen, top, width, rows)
  context.clip()
  for (const word of words) {
    font.draw(context, word, pen, top)
    pen += font.measure(word) + FRONTEND_METRICS.space
  }
  context.restore()
}
