// HOW SOLID A PROJECTILE'S MODEL IS DRAWN: whole while it flies, and fading
// out while the water takes it down.
//
// The generic draw asks for an alpha of 0xFF for the model (0x45E1D2), and for
// a doused one's — the quiet flag `[+0x84]` set — the sink counter `[+0x86]`
// times five instead (0x45E1DD..0x45E1F7). The douse's own step has already taken
// the counter to 24 when it is first drawn, so it asks for 120, 115, … down to
// 0 on the 25th step; the step after it is gone. The draw asks no kind: a round,
// a lob, a missile and the jetpack's pack all go this way.
// `weapons/fire/water-douse.md` § Step by step (the disasm repo).
//
// That is a TARGET. What the faces are drawn with goes a sixth of the way to it
// at each draw, the fraction dropped (dll 0x1000D571..0x1000D597, 0x1000D5B0;
// `frontend/overlay-draw.md` § The alpha is eased). A projectile has a record of
// its own, made with 255 (0x45E40C, dll 0x1000D2DE..0x1000D2E6) and asked for
// 255 all its flight, so every sink starts from solid: at one picture a step
// 232, 212, 194, … and 24 on the 25th. It is never drawn at nought. Counted in
// the sink's own steps, not in screen refreshes.
//
// Pure: the renderer draws what this says (three/meshFade.ts).

import { SINK_FRAMES } from './waterSink'
import type { Sink } from './waterSink'

/** A model's alpha when nothing fades it (0x45E1D2). */
export const SOLID_ALPHA = 0xff
/** What a doused one's goes toward, a step of the sink counter `[+0x86]`
 * (0x45E1DD..0x45E1F7)… */
const SINK_FADE = 5
/** …and how much of the way it goes at each draw (dll 0x1000D571..0x1000D597). */
const EASE = 0.166667

/** The alpha, 0..255, of a projectile with this sink, or with none. */
export function sinkAlpha(sink: Pick<Sink, 'frames'> | null): number {
  let alpha = SOLID_ALPHA
  if (sink === null) return alpha
  // Every picture of the sink so far, the douse's own the first.
  for (let count = SINK_FRAMES - 1; count >= sink.frames; count--) {
    alpha = Math.trunc(alpha + (count * SINK_FADE - alpha) * EASE)
  }
  return alpha
}
