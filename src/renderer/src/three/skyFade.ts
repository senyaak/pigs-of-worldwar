// THE SKY FADE: how far the targeting view has dimmed the sky and pushed the
// haze back. Pure — a level and the numbers it stands for; three/sky.ts lays
// them on the dome, the fog and the background.
//
// `[exe]` `library/sky-fade.md` (the disasm repo). Entering camera mode 9 the
// view calls `afStartSkyFade(1)`, and every other mode but 7 calls it with 0
// (0x44E9F0, its callers 0x49FCD7 and 0x49FD9B). The library's sort-list flush
// (`_d3d.dll` 0x10003380..0x10003463) then moves one level once a drawn
// frame: down 16 while the flag is up, never below 0; up 16 while it is down,
// never above 255. The level greys the sky dome (the triangle builder's arm
// for the sky, 0x1000841D..0x1000843C), blacks out the background with an
// alpha of 255 less it (0x1000B809..0x1000B841), and stands both fog distances
// `(255 − level) × 30` further out than `afSetFog` put them (0x100033C2..
// 0x10003463).
//
// A drawn frame is a battle step: the driver draws once a pass and only on a
// pass that ran a step (`scale/frame-rate.md`, 0x47FC49), so a machine that
// keeps pace draws one picture a step. The fade counts whole steps of
// `FRAME_SECONDS` out of the frames' own time, as three/faces.ts counts its
// frames.

import { FRAME_SECONDS } from '../../../lib/game/ballistics'

/** The level at rest: the sky as painted, the haze where `afSetFog` put it
 * (`[0x1002BE68]`, 255 in the dll's `.data`). */
export const FADE_FULL = 255
/** What one drawn frame moves the level (0x100033A9..0x100033BC,
 * 0x100033EB..0x1000340B). */
export const FADE_STEP = 16
/** How far one level of fade pushes the fog out, in `afSetFog`'s units:
 * `(255 − level) × 30` (0x100033C2..0x100033D5). */
export const FOG_PUSH = 30

export interface SkyFade {
  /** 0..255: 255 is no fade, 0 the sky black and the haze 7650 further out. */
  level: number
  /** Time toward the next drawn frame, in frames. */
  carry: number
}

export const createSkyFade = (): SkyFade => ({ level: FADE_FULL, carry: 0 })

/** One drawn frame, with the fade's flag up (`overhead`) or down. */
export function stepSkyFade(fade: SkyFade, overhead: boolean): void {
  if (overhead) fade.level = Math.max(0, fade.level - FADE_STEP)
  else fade.level = Math.min(FADE_FULL, fade.level + FADE_STEP)
}

/** `delta` seconds of pictures, with the flag as it stands: every whole step in
 * them moves the level once. Returns the level. */
export function advanceSkyFade(fade: SkyFade, overhead: boolean, delta: number): number {
  fade.carry += delta / FRAME_SECONDS
  // A hair under a whole frame counts: 1/25 in floats can leave the sum of
  // its own steps short by an ulp.
  while (fade.carry >= 1 - 1e-9) {
    fade.carry -= 1
    stepSkyFade(fade, overhead)
  }
  return fade.level
}

/** How far a level stands the fog's start and end beyond where `afSetFog` put
 * them, in `afSetFog`'s units: 0 at rest, 7650 at a full fade. */
export const fogPush = (level: number): number => (FADE_FULL - level) * FOG_PUSH
