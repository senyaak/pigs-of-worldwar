// WHAT OF THE JETPACK'S PACK IS SEEN, frame by frame: whether the pack itself
// is drawn, how solid, and whether it casts a shadow. What hangs on it, the exhaust
// and the rocket's trail, is in the battle's list (lib/game/projectileEffects.ts).
//
// Read in `weapons/jetpack.md` and `weapons/jetpack-doused.md` § What is on screen while the pack sinks (the
// disasm repo):
//
// - the pack is drawn on its own only once its pilot LET GO of it — the draw
//   flag `[obj+0x30]` is cleared by kind 47's constructor arm (0x432557) and
//   set again by the let-go alone (0x435DE9); a pack ridden into the water
//   stays undrawn, the douse arm 0x437CCE..0x437E58 writing no flag;
// - a doused pack, drawn, fades as every doused projectile does, 232 of 255 in
//   the douse's own step down to 24 in its last (lib/game/sinkFade.ts), and it
//   casts no shadow (0x45E343..0x45E34B).
//
// Pure: the renderer draws what this says (three/jetpackArt.ts,
// three/battle/shadows.ts).

import type { PackState } from './jetpack'
import { sinkAlpha } from './sinkFade'

/** What is seen of the pack this frame. */
export interface PackLook {
  /** Whether the pack is drawn on its own (`[obj+0x30]`). */
  drawn: boolean
  /** Its model's alpha, 0..255. */
  alpha: number
  /** Whether it casts a shadow. */
  shadow: boolean
}

export function packLook(pack: Pick<PackState, 'cut' | 'doused' | 'sinking'>): PackLook {
  const { doused } = pack
  return {
    drawn: pack.cut,
    alpha: sinkAlpha(doused ? { frames: pack.sinking } : null),
    shadow: pack.cut && !doused
  }
}
