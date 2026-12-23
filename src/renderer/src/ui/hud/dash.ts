// What the dashboard keeps between frames: the art it painted, the letters it
// decoded, and the plates' own clocks.

import { newAimDial } from '../../../../lib/game/aimDial'
import type { AimDial } from '../../../../lib/game/aimDial'
import type { Font } from '../font'
import type { PaintableSprite, Sprite } from '../sprites'
import type { CardFonts } from './pregameCard'
import type { ScreenTriangle } from './sights'

export interface DashState {
  /** The same letters painted the heal's own colour — the pink a heal's number
   * comes up in (lib/game/damage.ts) — and the heart beside it. */
  healFont: Font | null
  healHeart: Sprite | null
  /** The battle's big letters as its text object draws them, 45 tall
   * (`BATTLE_STRETCH`, ui/font.ts), for the chat line. */
  lineFont: Font | null
  /** The plate's own letters (PLATE_FONT), unpainted — the fallback while a
   * team's painted copy is still decoding. */
  plateFont: Font | null
  /** …and the same letters painted BLACK, which is what the outline is drawn
   * with (`LAYOUT.plate.outline`). */
  plateOutline: Font | null
  /** The pregame card's letters, by their grey (ui/hud/pregameCard.ts). */
  cardFonts: CardFonts | null
  /** The clock's ten digit faces. */
  digits: Sprite[]
  /** The dial's two fans, `wedge1` and `wedge2`, painted each of the face's
   * two colours (lib/game/aimDial.ts). Empty until the art has loaded. */
  fans: { green: Sprite[]; red: Sprite[] }
  /** The dial's face, stops and needle, picture by picture
   * (lib/game/aimDial.ts). */
  dial: AimDial
  /** The same heart baked poisoned-green — swapped in per plate, never both. */
  sickHeart: Sprite | null
  /** …and baked frozen-blue (lib/game/heartTint.ts). */
  coldHeart: Sprite | null
  loaded: boolean
  /** Where the heart's beat stands (PULSE_STEP). A pause freezes it with
   * everything else: the delta it advances by is zero there. */
  heartBeat: number
  /** Which colours the tints were baked with, so a console change to them
   * repaints instead of being quietly ignored. */
  painted: string
  /** The fans, the heart and the plates' arrow as the files ship them, for
   * painting. */
  white: { fans: PaintableSprite[]; heart: PaintableSprite; pointer: PaintableSprite } | null
  /** The sights mask's triangles on the screen, laid once the model has loaded
   * (ui/hud/sights.ts). */
  mask: ScreenTriangle[]
}

export const createDashState = (): DashState => ({
  healFont: null,
  healHeart: null,
  lineFont: null,
  plateFont: null,
  plateOutline: null,
  cardFonts: null,
  digits: [],
  fans: { green: [], red: [] },
  dial: newAimDial(),
  sickHeart: null,
  coldHeart: null,
  loaded: false,
  heartBeat: 0,
  painted: '',
  white: null,
  mask: []
})
