// HOW SOLID A PROJECTILE'S MODEL IS DRAWN: whole while it flies, and fading
// out while the water takes it down.
//
// The generic draw gives the model an alpha of 0xFF (0x45E1D2), and a doused
// one's — the quiet flag `[+0x84]` set — the sink counter `[+0x86]` times five
// instead (0x45E1DD..0x45E1F7). The douse's own step has already taken the
// counter to 24 when it is first drawn, so the alpha runs 120, 115, … down to
// 5 and, on the 25th step, 0; the step after it is gone. The draw asks no kind:
// a round, a lob, a missile and the jetpack's pack all go this way.
// `weapons/fire/water-douse.md` § Step by step (the disasm repo).
//
// Pure: the renderer draws what this says (three/meshFade.ts).

import type { Sink } from './waterSink'

/** A model's alpha out of the draw when nothing fades it (0x45E1D2). */
export const SOLID_ALPHA = 0xff
/** …and a doused one's, a step of the sink counter `[+0x86]` (0x45E1DD..0x45E1F7). */
export const SINK_FADE = 5

/** The alpha, 0..255, of a projectile with this sink, or with none. */
export const sinkAlpha = (sink: Pick<Sink, 'frames'> | null): number =>
  sink === null ? SOLID_ALPHA : sink.frames * SINK_FADE
