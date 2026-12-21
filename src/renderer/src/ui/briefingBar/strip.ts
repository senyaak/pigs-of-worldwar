// THE STRENGTH STRIP on the tall bar, and the death match's score lines beside
// it, as the briefing bar draws them (lib/game/strengthStrip.ts for what they
// show; `turns/strength-strip.md` in the disasm repo).

import { TEAM_COLOURS } from '../../../../lib/game/nations'
import {
  SCORE_LINES,
  STRIP_ROW,
  STRIP_UNDER,
  scoreLine,
  scoreRanks,
  stripShade
} from '../../../../lib/game/strengthStrip'
import type { StripSlice } from '../../../../lib/game/strengthStrip'
import { BATTLE_STRETCH, loadFont } from '../font'
import type { Font } from '../font'
import { PLATE_FONT } from '../hud/layout'
import { TALL_DROP } from './tall'
import { reportFailure } from '../../failures/report'

/** One side as the strip reads it on a frame: its health on the field
 * (`Player.strength`, `[side+0xE4]`) and its first pig's skin, which picks its
 * colour (0x498FA0, 0x45F0F2). */
export interface StripSide {
  strength: number
  skin: number
}

/** One side's score line: the team's name, the side's score `[side+0x100]`
 * and the skin `[side+0xD8]`, its first pig's (0x45F785..0x45F7D2). */
export interface ScoreSide {
  name: string
  score: number
  skin: number
}

/** What a strip message reads on every frame it is drawn. */
export interface StripFrame {
  /** Every side, in the side list's order. */
  sides: StripSide[]
  /** The score lines in the score game (`[game+0x33D]`, 0x45EA9D..0x45EAAE),
   * null in any other battle. */
  scores: ScoreSide[] | null
  /** A network game (`[0x51ABC8]`): the strip's dwell is a flat 400 of the
   * turn's clock rather than 400 past the clock it dropped in at
   * (0x45E762..0x45E783). */
  networkGame: boolean
}

export type StripSource = () => StripFrame

/** The strip's y is `curve · 105 / 100 − 139 + 64`, 30 at rest (0x45EFB3..
 * 0x45EFF6, 0x45F0B5..0x45F0C8): it moves with the bar. */
const STRIP_Y = 139 - 64
/** It starts a pixel in from the bar's left end, `[bar+8] + 1` (0x45F035..
 * 0x45F03E). */
const STRIP_INSET = 1

/** The colour of a skin, the 0x4CF1E0 record's R, G, B (lib/game/nations.ts). */
const colourOf = (skin: number): readonly [number, number, number] => {
  const colour = TEAM_COLOURS[skin]
  if (colour !== undefined) return colour
  console.warn(`no colour record for skin ${skin}; the strip paints it white`)
  return [255, 255, 255]
}

const css = ([red, green, blue]: readonly [number, number, number]): string => `rgb(${red}, ${green}, ${blue})`

/** One row: a quad with the side's colour on two corners and the second colour
 * on the other two, shading from one edge to the other. */
const row = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  top: readonly [number, number, number],
  bottom: readonly [number, number, number]
): void => {
  const shade = context.createLinearGradient(0, y, 0, y + STRIP_ROW)
  shade.addColorStop(0, css(top))
  shade.addColorStop(1, css(bottom))
  context.fillStyle = shade
  context.fillRect(x, y, width, STRIP_ROW)
}

/**
 * The strip's slices (lib/game/strengthStrip.ts, `stripFrame`) at a step of
 * the drop-in curve. Each slice is two rows 8 high. Row 1 (flags 0x501) has its
 * second colour, the side's darkened (`stripShade`), on the quad's first two
 * vertices; row 2 (flags 0x901) has 0xFF807810 on its last two. The library
 * lays a quad's vertices out top left, top right, bottom right, bottom left
 * (`_d3d.dll` 0x1000F30F..0x1000F37D), so row 1 runs from the dark shade at its
 * top to the colour at its bottom, and row 2 from the colour at its top to the
 * olive at its bottom (`turns/strength-strip.md` § The strip).
 */
export const drawStrip = (
  context: CanvasRenderingContext2D,
  slices: readonly StripSlice[],
  sides: readonly StripSide[],
  left: number,
  percent: number
): void => {
  const y = Math.trunc((percent * TALL_DROP) / 100) - STRIP_Y
  for (const slice of slices) {
    const side = sides[slice.side]
    if (side === undefined) continue
    const colour = colourOf(side.skin)
    const x = left + STRIP_INSET + slice.x
    row(context, x, y, slice.width, stripShade(colour), colour)
    row(context, x, y + STRIP_ROW, slice.width, colour, STRIP_UNDER)
  }
}

/**
 * The letters of the score lines in each team's colour: the battle's printer
 * `[0x51BA54]`, `FETEXT\small` with the library's doubled quad, the name
 * plates' own (ui/hud/layout.ts, `PLATE_FONT`), painted the 0x4CF1E0 record
 * (0x45F79C..0x45F7D2). Each colour is made the first frame it is asked for;
 * until it is ready that line is not drawn.
 */
export const createScoreFonts = (): ((skin: number) => Font | null) => {
  const fonts = new Map<number, Font>()
  const asked = new Set<number>()
  return (skin) => {
    const had = fonts.get(skin)
    if (had) return had
    if (asked.has(skin)) return null
    asked.add(skin)
    const [red, green, blue] = colourOf(skin)
    loadFont(PLATE_FONT, { colour: [red, green, blue], stretch: BATTLE_STRETCH })
      .then((font) => {
        fonts.set(skin, font)
      })
      .catch((error: unknown) => reportFailure('loading the score lines\u2019 letters', error))
    return null
  }
}

/**
 * The score lines, 0x45F700: every side's `NAME : score` in its colour at the
 * screen's top left, x 10 and y 10 + 24 · rank, highest score first. They do
 * not move with the bar.
 */
export const drawScores = (
  context: CanvasRenderingContext2D,
  scores: readonly ScoreSide[],
  fontFor: (skin: number) => Font | null
): void => {
  const ranks = scoreRanks(scores.map((side) => side.score))
  scores.forEach((side, at) => {
    const font = fontFor(side.skin)
    if (font === null) return
    font.draw(context, scoreLine(side.name, side.score), SCORE_LINES.x, SCORE_LINES.top + SCORE_LINES.step * ranks[at])
  })
}
