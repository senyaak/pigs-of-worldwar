// THE BARREL THE BARREL CAM HIDES: which carrier's barrel is off the picture.
//
// Read whole in `objects/barrel-hidden.md`. The barrel cam stands just past the
// pillbox's muzzle and looks the way the barrel points, so the exe takes the
// barrel out of the picture as the view comes up (0x492E5D..0x492E5F) and puts
// it back at the first of four: the aim key let go (0x49290C), the shot
// (0x493B8C), the pause opening (0x492018), and the turn handed on (0x48F597).
//
// It is KEPT and not worked out from the view, because the view leaves first in
// one case: a turn whose clock runs out down the barrel cam. The aim key is read
// in the player's own frames alone, so letting it go in the wait after the
// clock shows nothing, and the pillbox stands without its barrel until the
// handover (`objects/barrel-hidden.md` § How long the barrel stays hidden).
//
// Nothing else hides a barrel: a tank's and a big gun's are always drawn. Pure;
// the battle says when (lib/game/battle/hands.ts, firing.ts, handover.ts), the
// renderer reads the answer off the snapshot (three/mountArt.ts).

import type { Building } from './indoors'

/** One frame of the acting pig's own controls, as the aim key reads it. */
export interface AimPass {
  /** Whether the aim key is down. */
  held: boolean
  /** Whether the view it holds up is the barrel cam: a pig that may act, with 45
   * or 46 in hand (lib/game/barrelCam.ts, `barrelCamFor`). */
  barrelCam: boolean
  /** The building or vehicle the pig sits in, or null on its feet. */
  carrier: Building['id'] | null
}

export interface HiddenBarrel {
  /**
   * One frame of the aim key. The barrel cam up hides the carrier's barrel —
   * again after anything has shown it; the key up shows it, whatever view it
   * held. The key held on another view changes nothing (0x492E7A).
   */
  aim(pass: AimPass): void
  /** The shot, the pause opening, or the turn handed on: the barrel is drawn. */
  show(): void
  /** Whose barrel is not drawn, or null when every barrel is. */
  carrier(): Building['id'] | null
}

export function createHiddenBarrel(): HiddenBarrel {
  let hidden: Building['id'] | null = null
  return {
    aim({ held, barrelCam, carrier }) {
      if (!held) hidden = null
      else if (barrelCam) hidden = carrier
    },
    show() {
      hidden = null
    },
    carrier: () => hidden
  }
}
