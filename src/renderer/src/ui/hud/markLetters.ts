// THE LETTERS of the mark over a projectile (contracts/overlay.ts, `MarkLetters`).
//
// The exe prints the mark with the small text object `[0x51BA54]`, which in
// battle holds `FETEXT\small` — the name plate's font — down the battle text
// path: SMALL's glyphs drawn twice their height (`BATTLE_STRETCH`), white, the
// four colour bytes 0xFF (0x45E2A8) so each pixel is the texel times white
// (weapons/fire/mark-over-projectile.md § The text it prints with). That is the
// plate's own unpainted letters, which the dashboard has already loaded.

import type { MarkLetters } from '../../contracts/overlay'
import type { DashState } from './dash'

/** Paint `text` on a canvas of its own size — one pixel a line of the 480-line
 * screen; the scene scales it to the view. Null until the letters are in. */
export const markLettersOf =
  (dash: DashState): MarkLetters =>
  (text) => {
    const font = dash.plateFont
    if (font === null) return null
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(font.measure(text)))
    canvas.height = font.height
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('no 2d context to paint a mark with')
    font.draw(context, text, 0, 0)
    return canvas
  }
