// THE CAMERA A BLAST TOOK: camera mode 2 after 51 SUICIDE, 56 SHOCKWAVE,
// a strike's bomb, a shot's end, a blade's or a round's hit, standing and looking where the engine has it
// (lib/game/blastCamera.ts) — it holds where the view before left it and
// follows the pig the blast throws; SHOCKWAVE's comes back to its user.

import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing } from './drawn'

/**
 * Put the camera where the blast's mode 2 has it; false when mode 2 does not
 * have it, and the ordinary chain goes on.
 *
 * Mode 2 is the exe's own camera for a body the blast threw: it follows the
 * pig moving fastest (`weapons/fire/follow-camera.md`).
 * `active` is the acting pig, whose visibility the ordinary chain keeps, or
 * none when it is off the field: 51 SUICIDE's always is (lib/game/suicide.ts).
 */
export const watchBlast = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const pose = core.state.now.blast
  if (pose === null) return false
  core.chase.target(pose, delta)
  drawActing(core, active)
  core.state.lastView = 'blast'
  return true
}
