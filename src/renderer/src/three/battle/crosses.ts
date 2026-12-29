// THE TARGETING VIEW'S PIGS: while it is up none is drawn, and each that has a cross
// (lib/game/targetCross.ts) has it where it is drawn otherwise.

import { crossAt, crossColour, hasCross } from '../../../../lib/game/targetCross'
import type { TargetCross } from '../targetCrossArt'
import type { SceneCore } from './core'
import { pigShot } from './drawn'

/** Once a frame, after `show` has placed every pig and said which is drawn. */
export function crossPigs(core: SceneCore): void {
  const { crossArt, game, squad, state } = core
  const crosses: TargetCross[] = []
  // Mode 9 has the camera, its flight up included, until the mode changes (0x440B2B).
  if (state.now.target !== null && state.lastView === 'target') {
    const onTurn = game.players.indexOf(game.currentPlayer)
    for (const { pig, node, mesh, side } of squad.members) {
      // No model of it (0x440B34..0x440C23): what it holds and wears goes with it.
      node.visible = false
      const shot = pigShot(core, pig.id)
      if (shot === undefined) continue
      const whose = { pigClass: pig.pigClass, onTurn: pig.id === state.now.acting, ownTurn: side === onTurn }
      if (!hasCross(shot, whose, state.now.turnClock)) continue
      const { x, y, z } = node.position
      crosses.push({ pig: pig.id, at: crossAt({ x, y: y + mesh.footOffset, z }, shot.seat), colour: crossColour(pig.nation) })
    }
  }
  crossArt.draw(crosses)
}
