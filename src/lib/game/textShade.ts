// Which of its three shades the frontend writes a line in.
//
// The frontend builds one text object out of CHARS2L, CHARS2 and CHARS2D and
// writes every screen with it; a line asks for a COLOUR and the glyph drawer
// picks the atlas by that colour's mean: under 50 the dark one, over 100 the
// light one, otherwise plain (`frontend/words-and-boxes.md`, 0x4317ED..
// 0x431823).
//
// Pure: a colour in, a shade out.

/** The three atlases: CHARS2L, CHARS2 and CHARS2D. */
export enum Shade {
  Lit = 'lit',
  Plain = 'plain',
  Dark = 'dark'
}

/** A colour a line is asked to be written in, 0..255 each. */
export type TextColour = readonly [red: number, green: number, blue: number]

/** The shade a colour picks: the mean, truncated, under 50 dark and over 100
 * light (0x4317ED..0x43181A). */
export function shadeOf([red, green, blue]: TextColour): Shade {
  const mean = Math.trunc((red + green + blue) / 3)
  if (mean < 50) return Shade.Dark
  if (mean > 100) return Shade.Lit
  return Shade.Plain
}
