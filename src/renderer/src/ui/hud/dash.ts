// What the dashboard keeps between frames: the art it painted, the letters it
// decoded, and the plates' own clocks.

import type { Font } from '../font'
import type { Sprite } from '../sprites'
import type { ScreenTriangle } from './sights'

export interface DashState {
  /** The same letters painted the heal's own colour — the pink a heal's number
   * comes up in (lib/game/damage.ts) — and the heart beside it. */
  healFont: Font | null
  healHeart: Sprite | null
  /** The plate's own letters (PLATE_FONT), unpainted — the fallback while a
   * team's painted copy is still decoding. */
  plateFont: Font | null
  /** …and the same letters painted BLACK, which is what the outline is drawn
   * with (`LAYOUT.plate.outline`). */
  plateOutline: Font | null
  /** The clock's ten digit faces. */
  digits: Sprite[]
  /** The dial's face, painted (`LAYOUT.dial.green`). */
  fans: Sprite[]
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
  white: { fans: Sprite[]; heart: Sprite; pointer: Sprite } | null
  /** The sights mask's triangles on the screen, laid once the model has loaded
   * (ui/hud/sights.ts). */
  mask: ScreenTriangle[]
}

export const createDashState = (): DashState => ({
  healFont: null,
  healHeart: null,
  plateFont: null,
  plateOutline: null,
  digits: [],
  fans: [],
  sickHeart: null,
  coldHeart: null,
  loaded: false,
  heartBeat: 0,
  painted: '',
  white: null,
  mask: []
})
