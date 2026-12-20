// The sky fade: the level the targeting view steps down and back, and the
// fog it pushes away.
//
// `afStartSkyFade` (`_d3d.dll` 0x1000F980) sets a flag the sort-list flush
// reads once a drawn frame (0x10003380..0x10003463,
// `library/sky-fade.md`): while it is set the fade level steps down 16 a
// frame to 0, while it is clear it steps back up 16 a frame to 255, and after
// every change FOGSTART and FOGEND are `afSetFog`'s own two plus
// `(255 − level)·30`. The camera's mode 9, the targeting view, sets the flag
// on entering and clears it on leaving (0x44E9F0).
//
// What switches the flag, and the dome and the background dimming to black
// on the same level, belong to the camera, not here: this is the level's step
// and the fog's own thinning.

import { FOG_SCALE, type SkyFog } from './sky'

/** The fade level, 0..255: 255 no fade, 0 the targeting view's full fade. */
export type SkyFadeLevel = number

/** The level with no fade at all, where every battle starts (`.data`
 * 0x1002BE68). */
export const SKY_FADE_CLEAR: SkyFadeLevel = 255

/** How far the level moves a drawn frame, either way (0x100033A9..0x100033BC
 * down, 0x100033EB..0x1000340B up): 16 frames from 255 to 0 and back. */
const STEP = 16

/** How far the fog's start and end move per level below 255, in the fog's own
 * units (0x100033C2..0x100033D5, 0x10003411..0x10003424). */
const FOG_PER_LEVEL = 30

/** The next drawn frame's level: down while the fade is on, back up while it
 * is off, held at either end. */
export function stepSkyFade(level: SkyFadeLevel, on: boolean): SkyFadeLevel {
  return on ? Math.max(0, level - STEP) : Math.min(SKY_FADE_CLEAR, level + STEP)
}

/** The mood's fog at this level: both ends `(255 − level)·30` further out, in
 * the fog's units of 1/8 world unit (lib/game/sky.ts, `FOG_SCALE`). At 0 that
 * is 7650, 61 200 world units, past anything on a map: no fog. */
export function fogAtFade(fog: SkyFog, level: SkyFadeLevel): SkyFog {
  const further = (SKY_FADE_CLEAR - level) * FOG_PER_LEVEL * FOG_SCALE
  return { near: fog.near + further, far: fog.far + further, color: fog.color }
}
