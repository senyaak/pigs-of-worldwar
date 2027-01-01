// THE SCOPE'S EYE: where the rifle camera looks from, once an engine frame,
// its height lagging behind the hand the way the exe's does.
//
// `weapons/fire/rifle-cam.md` (the disasm repo): the rifle cam 0x4A2E30 puts
// the camera at bone 5, the hand, plus the first two numbers of row 14 of the
// muzzle table 0x4D0EE0, 44 and 32, with 0 along the barrel (0x4A2E72..0x4A2EC0):
// beside the hand, not at the barrel's end. X and z are taken outright, the
// height moves a third of the way there each frame (0x4A304E..0x4A3082, the
// constant 0.333 at 0x4BD6C8). So the picture snaps sideways with the hand and
// drags vertically behind it. Last of all it is held no lower than the ground
// under it (0x4A316D..0x4A31B0), and the next frame's third starts from there.
//
// Two things read it: the camera that draws the view (three/chase.ts) and the
// scope's zoom ray, which starts where the camera stands (0x4A0550 reads the
// camera body's position; lib/game/scopeRay.ts).
//
// Game space (Y-down).

import { onMap } from './cameraProbe'
import type { Pig } from './game'
import { HAND_BONE } from './pose'
import type { Point, Pose } from './pose'
import type { GroundAt } from './pressCamera'

/** The camera's mount for every gun, in bone 5's own space: x and y of row 14 of
 * 0x4D0EE0, the PISTOL's muzzle offset (0x4A2E72, 0x4A2E86..0x4A2E8D), and 0 for
 * the way along the barrel, which the handler never reads (0x4A2E9A). */
export const SCOPE_MOUNT: Point = { x: 44, y: 32, z: 0 }

/** `[0x4BD6C8]`: how far toward the hand the camera's HEIGHT moves in one
 * engine frame (0x4A3072). */
export const EYE_LAG = 0.333

export interface ScopeEye {
  /**
   * One engine frame: with the scope up, the eye moves to the hand's mount,
   * its height a third of the way; with it down, the lag is forgotten, and
   * the next frame of a sighting starts at the hand. Inside the map's ±15000 it
   * is never left under the ground (0x4A316D..0x4A31B0). A pig with no posed body
   * to ask keeps the eye it had.
   */
  update(pig: Pig, scoped: boolean): void
  /** Where the eye is, or null while the scope is down or before any pose
   * has answered. */
  at(): Point | null
}

/** `ground` is the collision ground's height, `Map::SampleHeight` 0x4A5140, in
 * game space. */
export function createScopeEye(pose: Pose, ground: GroundAt): ScopeEye {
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
      const y = up && held !== null ? held.y + (hand.y - held.y) * EYE_LAG : hand.y
      held = { x: hand.x, y: onMap(hand) ? Math.min(y, ground(hand.x, hand.z)) : y, z: hand.z }
      up = true
    },
    at: () => (up ? held : null)
  }
}
