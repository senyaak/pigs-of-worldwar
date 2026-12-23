// THE LETTERS of every page after a battle: the campaign's debrief
// (ui/debrief.ts) and the two BATTLE RESULTS pages (ui/battleResults.ts).
//
// The debrief wrapper builds the battle's own pair before it picks a page
// (0x480D10): `[0x51BA58]` = `FETEXT\big`, which prints one thing a page, the
// heading, and `[0x51BA54]` = `FETEXT\small`, which prints every other word and
// number (`debrief/fonts.md` in the disasm repo). Both are drawn from the
// battle's atlas archive, not from the loose pictures beside their glyph
// tables: SMALL's differs from the loose one along the letters' edging.
//
// The library lays them out as it does the battle's text: twice the art's
// height and 45 at most, so SMALL stands 24 and BIG 45, a glyph's own width
// across, no letter spacing (the frontend's flag is clear, 0x430C1C) and 8 for
// a space (0x1000DF2D), untinted (0x481CE2). Still open there, as for all the
// battle's text: the art's row the library drops and its half texel
// (senyaak/pigs-of-worldwar#119).

import { BATTLE_STRETCH, loadFont } from './font'
import type { Font, Metrics } from './font'
import { loadTims } from './sprites'

/** `[g+0x3F8]`, whose entry 0 SMALL is cut from and entry 1 BIG
 * (0x481CC1..0x481CDA). */
const ATLASES = 'Language/Tims/fonttims.mad'

const METRICS: Metrics = { tracking: 0, space: 8 }

export interface DebriefLetters {
  /** The heading's. */
  big: Font
  /** Every other word's. */
  small: Font
}

export async function loadDebriefLetters(): Promise<DebriefLetters> {
  const atlases = await loadTims(ATLASES)
  const cut = (name: string): Promise<Font> =>
    loadFont(name, { atlas: atlases.get(name).image, metrics: METRICS, stretch: BATTLE_STRETCH })
  const [big, small] = await Promise.all([cut('BIG'), cut('SMALL')])
  return { big, small }
}

/**
 * The pages' one print, 0x481C20: `text` centred on `centre`, half its width
 * cut toward nought (0x481C5D..0x481C64), `y` the top of the letters. The
 * stretched rows are smoothed: the library's one filter is linear
 * (`objects/prop-texturing.md`, 0x10006521).
 */
export function printCentred(
  context: CanvasRenderingContext2D,
  font: Font,
  text: string,
  centre: number,
  y: number
): void {
  const smoothing = context.imageSmoothingEnabled
  context.imageSmoothingEnabled = true
  font.draw(context, text, centre - Math.trunc(font.measure(text) / 2), y)
  context.imageSmoothingEnabled = smoothing
}
