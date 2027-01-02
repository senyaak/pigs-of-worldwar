// THE ENDING'S FIRST TWO SECONDS: the camera on its acting pig, in the turn's own
// view, until the tour first hands it on (0x48FB43, 0x48FB51;
// lib/game/battle/ending.ts). Nothing on the way asks the pig's state, so it may
// be one whose body is gone: the view stands behind the place it went from.

import { HAND_VIEW } from '../chase'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'
import { drawActing } from './drawn'
import { watch } from './watch'

/**
 * Put the camera where the ending has it; false while there is a game to play,
 * and the ordinary chain goes on. `active` is the last pig to have played, or
 * none when it is off the field.
 */
export const watchEnding = (core: SceneCore, active: Soldier | undefined, delta: number): boolean => {
  const { chase, game, squad, state } = core
  const { ending, handRow } = state.now
  if (ending === null) return false
  drawActing(core, active)
  // On no pig, one taken off the field to come back: the camera stands.
  if (ending.watching === null) {
    chase.rest(delta)
    state.lastView = 'rest'
    return true
  }
  const soldier = squad.of(ending.watching)
  if (soldier !== undefined) {
    watch(core, soldier, delta)
    return true
  }
  const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === ending.watching)
  if (pig === undefined) {
    console.warn(`the ending is on pig ${ending.watching}, which is in no squad`)
    return true
  }
  const { position, heading, body } = pig
  state.lastView = HAND_VIEW[handRow]
  chase.follow({ ...position, heading, swimming: false }, position.y - body.footOffset, 0, delta, state.lastView)
  return true
}
