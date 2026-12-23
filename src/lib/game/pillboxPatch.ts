// THE PILLBOX GUNNER'S AIM PATCH — off in the shipped game (lib/game/patches.ts,
// `Patches['pillboxPitch']`; docs/facts/exe-fixes.md § A computer gunner in a
// PILLBOX does not fire at a target that is more than 45° below his barrel when
// he aims).
//
// The computer solves a pillbox's guns along the line from the barrel's hinge
// to the target, once, as the pillbox faces before it turns. The exe has no
// floor for that pitch, while the barrel stops at −0x200 (0x440225..0x440251). Under
// −0x205 the fire's pitch step never comes within 5 (0x448DBA): it answers aim
// down on every step, the motor runs, and the turn ends on its clock
// (`ai/mount-pitch.md` § When it is never met). The core builds that; this
// patch is the floor, and the floor alone: the exe's cut at 0x200 has two ways
// past it (0x44706F, 0x446DFD), and a pitch over the ceiling stays there with
// the patch on.
//
// Pure: plain values in and out.

import type { AiFacts } from './ai'
import { barrelRange } from './buildings'
import type { Patches } from './patches'

/**
 * **The pitch the fire is handed.** `[exe-fix]`
 *
 * With the patch on, a pitch under the floor of the barrel of the building the
 * pig sits in is raised to it: −0x200 for a PILLBOX. The BIG_GUN's floor, 0,
 * no lob goes under. With the patch off, on foot, in a vehicle or in a
 * building with no barrel the pitch is handed on as it is.
 */
// exe-fix: ai/mount-pitch.md § The defect, for a fix, 0x440225
export const pillboxPitch = (patches: Patches, inside: AiFacts['acting']['inside'], pitch: number): number => {
  if (!patches.pillboxPitch || inside === null || inside.mount !== 'building') return pitch
  const range = barrelRange(inside.kind)
  return range === null ? pitch : Math.max(range[0], pitch)
}
