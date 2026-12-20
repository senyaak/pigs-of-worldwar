// THE PIG THE TURN'S END LOOKS AT: camera mode 3 on one the pass left badly hurt
// or found dead — the cut, and the backing off from a dying one, held on where
// the body lay once it is gone (lib/game/passCamera.ts).

import { unseen } from '../../../../lib/game/snapshot'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { pigShot } from './drawn'

/**
 * Put the camera where mode 3 has it; false when the turn's end is looking at
 * nobody, and the ordinary chain goes on. `active` is the acting pig, whose
 * visibility the ordinary chain keeps.
 */
export const watchVisited = (core: SceneCore, active: Soldier, delta: number): boolean => {
  const { chase, state } = core
  const { visited } = state.now
  if (visited === null) return false
  const cut = chase.visit(visited, delta)
  const shot = pigShot(core, active.pig.id)
  active.node.visible = shot === undefined || !unseen(shot)
  state.lastView = cut ? 'cut' : 'backOff'
  return true
}
