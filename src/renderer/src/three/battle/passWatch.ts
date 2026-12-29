// THE PIG CAMERA MODE 3 IS ON (lib/game/passCamera.ts): the one the turn's end
// left badly hurt or found dead, the one that reacts to the sergeant's remark
// (0x497917), the survivor the ending's tour has come to (0x490F70), or the one a
// round has hit (0x4789B4, lib/game/battle/hitCamera.ts) — the
// cut, and the backing off from a dying one, held on where the body lay once it
// is gone. With nobody left to react to the remark the mode is on no pig, and
// the camera stays where it stands (0x4A19EE).

import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing } from './drawn'

/**
 * Put the camera where mode 3 has it; false when mode 3 has not got it, and the
 * ordinary chain goes on. `active` is the acting pig, whose visibility the
 * ordinary chain keeps, or none when it is off the field.
 */
export const watchVisited = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const { chase, state } = core
  const { visited, sergeant } = state.now
  if (visited === null && !sergeant) return false
  if (visited === null) {
    chase.rest(delta)
    state.lastView = 'rest'
  } else state.lastView = chase.visit(visited, delta)
  drawActing(core, active)
  return true
}
