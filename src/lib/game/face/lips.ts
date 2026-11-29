// A speaking pig's LIPS: which mouth comes next, and for how many frames.
//
// While a pig has a line in the air the exe swaps its mouth every few frames
// with 0x472D00 (`anim/faces.md` in the disasm repo, § When a face is drawn
// again). It reads only the mouth the pig wears now, `[pig+0x98]` less one:
//
// - after a grin or an open mouth (0 or 3, 0x472D0A, 0x472D0F): a coin
//   (0x472D83), then the frown for two frames (0x472D68) or the open mouth for
//   `2 + rand&3` frames (0x472D27..0x472D2E);
// - after any other: a coin (0x472D19), then the flat mouth for `2 + rand&3`
//   frames or gritted teeth for two (0x472D4F, 0x472D68).
//
// So a talking pig never grins, and once its mouth is off the grin and the
// open mouth it only ever goes flat or gritted. When the frames run out is
// ./roll.ts.
//
// Pure: the rolls come from the `Random` handed in.

import type { Random } from '../random'
import { below, Mouth } from './pick'

/** The next mouth, and the frames it holds — the exe's `[pig+0x3C2]`. */
export interface Lips {
  mouth: Mouth
  frames: number
}

/** The short hold, `mov byte [pig+0x3C2], 2` (0x472D68). */
export const LIPS_SHORT = 2
/** …and the long one, `2 + rand&3` (0x472D22..0x472D2A). */
export const LIPS_SHORTEST = 2
export const LIPS_SPREAD = 4

/** The lip picker 0x472D00: the mouth after `mouth`, and how long it holds. */
export function pickLips(mouth: Mouth, random: Random): Lips {
  // `rand() & 1`: the arm's coin, drawn before the hold.
  const odd = below(random, 2) === 1
  const long = (next: Mouth): Lips => ({ mouth: next, frames: LIPS_SHORTEST + below(random, LIPS_SPREAD) })
  if (mouth === Mouth.Grin || mouth === Mouth.Open) {
    return odd ? long(Mouth.Open) : { mouth: Mouth.Frown, frames: LIPS_SHORT }
  }
  return odd ? { mouth: Mouth.Gritted, frames: LIPS_SHORT } : long(Mouth.Flat)
}
