// THE PASS OVER WHO WAS HURT, and MODE 16: once the end-of-turn beat is over,
// the camera goes to each pig the turn left under twenty points in turn, then
// the sergeant's remark or the handover (lib/game/hurtWatch.ts carries the
// watch's read, lib/game/reaction.ts the walk's).

import { cutHurtWatch, hurtWatchOver, watchHurt } from '../hurtWatch'
import type { BattleCore } from './core'
import { handOver } from './handover'
import { beginSarge } from './sargeBeat'

/**
 * The pass 0x497760: the walk finds the next pig left badly hurt, and the
 * camera is put on it in mode 16 (0x49780B..0x497868); with nobody left, the
 * turn's end goes on to the sergeant's remark (0x49787E, 0x498310) or the
 * next turn (0x4978B1).
 */
export const turnEndPass = (core: BattleCore): void => {
  const { reaction, state } = core
  const found = reaction.settle()
  if (found !== null) {
    state.hurtWatch = watchHurt(found)
    return
  }
  if (!beginSarge(core)) handOver(core)
}

/** Mode 16's beat; true while it has the frame. When the watch is over, the
 * pass again (0x491A67). */
export const hurtWatchBeat = (core: BattleCore, delta: number): boolean => {
  const { attack, computerTurn, state } = core
  const watch = state.hurtWatch
  if (watch === null) return false
  // Nobody drives anything in mode 16.
  state.jumpRequested = false
  attack.swallow()
  // The computer's side answers the arm with a key on every frame
  // (`frontend/battle-input-bits.md`, lib/game/hurtWatch.ts).
  if (computerTurn()) cutHurtWatch(watch)
  if (hurtWatchOver(watch, delta)) {
    state.hurtWatch = null
    turnEndPass(core)
  }
  return true
}

/** Any key of the player's while the camera is on a hurt pig: it only OFFERS
 * the press, as `beginTurn` does — the first half of the watch takes none
 * (lib/game/hurtWatch.ts). */
export const offerHurtWatchKey = (core: BattleCore): void => {
  const { state } = core
  if (state.hurtWatch !== null) cutHurtWatch(state.hurtWatch)
}
