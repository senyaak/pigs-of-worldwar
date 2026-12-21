// THE GUIDED MISSILE'S AIM PATCH — off in the shipped game (lib/game/patches.ts,
// `Patches['guidedPitch']`; docs/facts/exe-fixes.md § A computer pig with 16
// never fires it under 44.6°).
//
// The computer solves 16 GUIDED MISSILE's pitch `[ai+0x114]` along the line to
// its target like any straight gun, and nothing raises it for 16, while
// `Pig::ChangeAimAngle` floors 16's drawn aim at 0x200, 45° up. Under about
// 44.6° the fire's pitch step never comes within 5 of the solved pitch, so it
// never presses FIRE and the turn ends on its clock (`ai/guided-missile-aim.md`
// § The fire's pitch step against the floor). The core builds that: the brain
// hands the fire the solved pitch (lib/game/grunt.ts) and the fire works the
// keys against the floored aim (lib/game/fireStep.ts, lib/game/aim.ts).
//
// The exe raises the solved pitch to the same 0x200 for 28 MORTAR, in the kind
// 0x20000 arm (0x4457A1..0x4457B4) and in the aimed error
// (0x446F48..0x446F5C), and has no such line for 16. This patch is that line
// for 16.
//
// Pure: plain values in and out.

import { AIM_LOB } from './aim'
import type { Slot } from './inventory'
import type { Patches } from './patches'
import { SKILL } from './skills'

/**
 * **The pitch the fire is handed.** `[exe-fix]`
 *
 * With the patch on, 16's pitch under the floor is raised to it, the floor
 * `ChangeAimAngle` holds 16's aim at: 0x200 (0x46A87C). The fire then finds
 * the aim within its window of 5 (0x448DBA) and presses at 45°. With the
 * patch off, or any other skill, the pitch is handed on as it is.
 */
// exe-fix: ai/guided-missile-aim.md § The defect, for a fix, 0x46A87C
export const guidedPitch = (patches: Patches, skill: Slot['skill'], pitch: number): number =>
  patches.guidedPitch && skill === SKILL.GUIDED_MISSILE ? Math.max(AIM_LOB, pitch) : pitch
