// THE SKY FADE'S CLOCK: when the targeting view's fade takes its steps.
//
// The step itself is lib/game/skyFade.ts's (`stepSkyFade`, the library's
// sort-list flush, `library/sky-fade.md`); what it is laid on is
// three/sky.ts's dome and three/fog.ts's fog and background. This only says
// how many steps the frames' own time holds, and with which flag.
//
// `[exe]` `library/sky-fade.md` § Who switches them: entering camera mode 9
// the view raises `afStartSkyFade`, and every other mode but 7 lowers it
// (0x44E9F0, its callers 0x49FCD7 and 0x49FD9B; mode 7 makes no call,
// 0x49FAF9..0x49FC1D, 0x49FD8F). The flush moves the level once a drawn
// frame, and a drawn frame is a battle step: the driver draws once a pass and
// only on a pass that ran a step (`scale/frame-rate.md`, 0x47FC49). So the
// fade counts whole steps of `FRAME_SECONDS` out of the frames' own time, as
// three/faces.ts counts its frames.

import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { SKY_FADE_CLEAR, stepSkyFade, type SkyFadeLevel } from '../../../lib/game/skyFade'

export interface SkyFadeClock {
  /** Where the fade stands (lib/game/skyFade.ts). */
  level: SkyFadeLevel
  /** Time toward the next drawn frame, in frames. */
  carry: number
}

export const createSkyFadeClock = (): SkyFadeClock => ({ level: SKY_FADE_CLEAR, carry: 0 })

/** `delta` seconds of pictures, with the fade's flag as it stands (`on`: the
 * targeting view has the camera): every whole step in them moves the level
 * once. Returns the level. */
export function advanceSkyFade(clock: SkyFadeClock, on: boolean, delta: number): SkyFadeLevel {
  clock.carry += delta / FRAME_SECONDS
  // A hair under a whole frame counts: 1/25 in floats can leave the sum of
  // its own steps short by an ulp.
  while (clock.carry >= 1 - 1e-9) {
    clock.carry -= 1
    clock.level = stepSkyFade(clock.level, on)
  }
  return clock.level
}
