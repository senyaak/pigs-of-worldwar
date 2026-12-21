// WHAT OF THE JETPACK'S PACK IS SEEN, frame by frame: whether the pack itself
// is drawn, how solid, whether it casts a shadow, and which of the three
// effects on it still lay smoke — the grey jet 0x21, the dark smoke 0x22 and
// the rocket's trail 0x14.
//
// Read in `weapons/jetpack.md`, `effects/jetpack-exhaust.md` and
// `weapons/jetpack-doused.md` § What is on screen while the pack sinks (the
// disasm repo):
//
// - the pack is drawn on its own only once its pilot LET GO of it — the draw
//   flag `[obj+0x30]` is cleared by kind 47's constructor arm (0x432557) and
//   set again by the let-go alone (0x435DE9); a pack ridden into the water
//   stays undrawn, the douse arm 0x437CCE..0x437E58 writing no flag;
// - the douse finishes the FIRST effect parented to the pack
//   (0x437E0B..0x437E29), and so does the let-go (0x435DF8). On a ridden pack
//   that is 0x21, the grey jet, and 0x22 follows the pack down; on a pack let
//   go, 0x21 is gone already, so the douse finishes 0x22, and the trail 0x14
//   the let-go hung after it (0x435E1B) rides the pack down;
// - a doused pack, drawn, fades: its alpha is the sink counter times five
//   (0x45E1DD..0x45E1F7) in place of 0xFF (0x45E1D2) — 120 in the douse's own
//   step, whose update already took the counter to 24, and 0 in its last —
//   and it casts no shadow (0x45E343..0x45E34B).
//
// Pure: the renderer draws what this says (three/jetpackArt.ts,
// three/battle/shadows.ts).

import type { PackState } from './jetpack'

/** A model's alpha out of the draw when nothing fades it (0x45E1D2). */
export const SOLID_ALPHA = 0xff
/** …and a doused one's, a step of the sink counter `[+0x86]` (0x45E1DD..0x45E1F7). */
export const SINK_FADE = 5

/** What is seen of the pack this frame. */
export interface PackLook {
  /** Whether the pack is drawn on its own (`[obj+0x30]`). */
  drawn: boolean
  /** Its model's alpha, 0..255. */
  alpha: number
  /** Whether it casts a shadow. */
  shadow: boolean
  /** Whether the grey jet, 0x21, still lays its sparks. */
  sparking: boolean
  /** Whether the dark smoke, 0x22, is still on the pack. */
  smoking: boolean
  /** Whether the rocket's trail, 0x14, is on the pack. */
  trailing: boolean
}

export function packLook(pack: Pick<PackState, 'cut' | 'doused' | 'sinking'>): PackLook {
  const { doused } = pack
  return {
    drawn: pack.cut,
    alpha: doused ? pack.sinking * SINK_FADE : SOLID_ALPHA,
    shadow: pack.cut && !doused,
    // The first effect on the pack is finished by the let-go and by the douse:
    // 0x21 by whichever comes first, then 0x22 by the douse after a let-go.
    sparking: !pack.cut && !doused,
    smoking: !(pack.cut && doused),
    trailing: pack.cut
  }
}
