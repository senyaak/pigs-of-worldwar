// THE SCOPE'S EYE: where the rifle camera looks from, once an engine frame,
// its height lagging behind the hand the way the exe's does.
//
// `weapons/fire/rifle-cam.md` (the disasm repo): the rifle cam 0x4A2E30 puts
// the camera at bone 5, the hand, plus row 14 of the muzzle table 0x4D0EE0,
// (44, 32, 230) (0x4A2E72..0x4A2EC0); x and z are taken outright, the height
// moves a third of the way there each frame (0x4A304E..0x4A3082, the constant
// 0.333 at 0x4BD6C8). So the picture snaps sideways with the hand and drags
// vertically behind it.
//
// Two things read it: the camera that draws the view (three/chase.ts) and the
// scope's zoom ray, which starts where the camera stands (0x4A0550 reads the
// camera body's position; lib/game/scopeRay.ts).
//
// Game space (Y-down).

import type { Pig } from './game'
import { HAND_BONE } from './pose'
import type { Point, Pose } from './pose'

/** Row 14 of 0x4D0EE0, the PISTOL's muzzle offset, used as the camera's mount
 * for every gun (0x4A2E72, 0x4A2E86..0x4A2E8D). In bone 5's own space. */
export const SCOPE_MOUNT: Point = { x: 44, y: 32, z: 230 }

/** `[0x4BD6C8]`: how far toward the hand the camera's HEIGHT moves in one
 * engine frame (0x4A3072). */
export const EYE_LAG = 0.333

export interface ScopeEye {
  /**
   * One engine frame: with the scope up, the eye moves to the hand's mount,
   * its height a third of the way; with it down, the lag is forgotten, and
   * the next frame of a sighting starts at the hand. A pig with no posed body
   * to ask keeps the eye it had.
   */
  update(pig: Pig, scoped: boolean): void
  /** Where the eye is, or null while the scope is down or before any pose
   * has answered. */
  at(): Point | null
}

export function createScopeEye(pose: Pose): ScopeEye {
  let held: Point | null = null
  let up = false
  return {
    update(pig, scoped) {
      if (!scoped) {
        up = false
        return
      }
      const hand = pose.boneToWorld(pig, HAND_BONE, SCOPE_MOUNT)
      if (hand === null) return
      held = { x: hand.x, y: up && held !== null ? held.y + (hand.y - held.y) * EYE_LAG : hand.y, z: hand.z }
      up = true
    },
    at: () => (up ? held : null)
  }
}
