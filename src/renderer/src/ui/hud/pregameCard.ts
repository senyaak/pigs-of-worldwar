// THE PREGAME CARD on the screen (`turns/pregame-card.md` § The card, in the
// disasm repo; lib/game/pregameCard.ts has its numbers): the dark band across the
// bottom, the two items in the battle's small letters, and a coded level's code.

import {
  PREGAME_BAND_ALPHA,
  PREGAME_GREY,
  PREGAME_LAYOUT,
  PREGAME_SLASH,
  PREGAME_TEXT,
  PregameItem
} from '../../../../lib/game/pregameCard'
import type { GeneratedLevel } from '../../../../lib/game/generated/launch'
import { BATTLE_STRETCH, loadFont } from '../font'
import type { Font } from '../font'
import { PLATE_FONT } from './layout'

/** What the dashboard is told of the card. */
export interface PregameShown {
  lit: PregameItem
  /** The code line's code, or null where the level has none to show. */
  code: GeneratedLevel['code'] | null
}

/** The card's letters at each of its greys. */
export type CardFonts = Record<keyof typeof PREGAME_GREY, Font>

export async function loadCardFonts(): Promise<CardFonts> {
  const at = (grey: number): Promise<Font> =>
    loadFont(PLATE_FONT, { colour: [grey, grey, grey], stretch: BATTLE_STRETCH })
  const [lit, dim, code] = await Promise.all([at(PREGAME_GREY.lit), at(PREGAME_GREY.dim), at(PREGAME_GREY.code)])
  return { lit, dim, code }
}

/** A run of the card's line: words in one grey. */
interface Run {
  font: Font
  text: string
}

/** The runs as one line, centred on the view with its letters' tops at `y`. */
const drawLine = (context: CanvasRenderingContext2D, runs: readonly Run[], width: number, y: number): void => {
  const total = runs.reduce((sum, { font, text }) => sum + font.measure(text), 0)
  let x = Math.trunc(width / 2) - Math.trunc(total / 2)
  for (const { font, text } of runs) {
    font.draw(context, text, x, y)
    x += font.measure(text)
  }
}

/** The band, which lies UNDER everything else the dashboard draws: the exe files
 * it last into the bucket the clock's pictures are in, whose newest is drawn
 * first (dll 0x100091A9, 0x10009286), and the map is drawn after every bucket
 * (dll 0x10004AEE). */
export function drawPregameBand(context: CanvasRenderingContext2D, width: number, height: number): void {
  const { band } = PREGAME_LAYOUT
  context.fillStyle = `rgba(0, 0, 0, ${PREGAME_BAND_ALPHA})`
  context.fillRect(0, height - band.up, width, band.height)
}

/** What `draw` paints, cut off at the band's edges: the name plates lie behind
 * the band, drawn before them at depth 0, and nothing of one shows through it
 * (0x45BAF8; dll 0x1000F3DA, 0x1000DF00, 0x1000F3EF). */
export function behindPregameBand(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  draw: () => void
): void {
  const { band } = PREGAME_LAYOUT
  const top = height - band.up
  const under = top + band.height
  context.save()
  context.beginPath()
  context.rect(0, 0, width, top)
  context.rect(0, under, width, height - under)
  context.clip()
  draw()
  context.restore()
}

/** The words over it, whose bucket is nearer than the band's (0x10008F5F). */
export function drawPregameWords(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  { lit, code }: PregameShown,
  strings: readonly string[],
  width: number,
  height: number
): void {
  const { choice, code: codeLine } = PREGAME_LAYOUT
  const words = (at: number): string => strings[at] ?? ''
  const fontOf = (item: PregameItem): Font => (item === lit ? fonts.lit : fonts.dim)
  drawLine(
    context,
    [
      { font: fontOf(PregameItem.Play), text: words(PREGAME_TEXT.play) },
      { font: fonts.lit, text: PREGAME_SLASH },
      { font: fontOf(PregameItem.Another), text: words(PREGAME_TEXT.another) }
    ],
    width,
    height - choice.up
  )
  if (code !== null) {
    drawLine(context, [{ font: fonts.code, text: `${words(PREGAME_TEXT.code)} ${code}` }], width, height - codeLine.up)
  }
}
