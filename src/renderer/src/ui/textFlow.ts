// How the frontend's text box breaks what is printed into it into lines
// (`frontend/network-chat.md` § The lobby: the box, in the disasm repo).
//
// - A new line is the font's height and one pixel more, 17 in CHARS2
//   (0x431AC0; the spacing of 1 the constructor writes, 0x430C34).
// - A glyph that would pass the box's right edge goes to the start of the next
//   line (0x4316F9..0x431729). It is the glyph and not the word: the printer
//   looks at one character at a time.
// - A space only moves the pen, and the edge is never asked about it
//   (0x4316B2..0x4316CB).

import { FRONTEND_METRICS } from './font'
import type { Font } from './font'

/** From one line's top to the next one's, in CHARS2. */
export const FRONTEND_PITCH = 17

/** `text` as the lines it takes in a box `width` pixels wide, in the
 * frontend's `font`. */
export function flowText(font: Pick<Font, 'measure'>, text: string, width: number): string[] {
  const rows = ['']
  let pen = 0
  for (const char of text) {
    if (char === '\n') {
      rows.push('')
      pen = 0
      continue
    }
    const advance = font.measure(char)
    if (char !== ' ' && pen + advance - FRONTEND_METRICS.tracking > width) {
      rows.push('')
      pen = 0
    }
    rows[rows.length - 1] += char
    pen += advance
  }
  return rows
}
