// THE PASS OVER WHO WAS HURT, and MODE 16: once the end-of-turn beat is over,
// each pig the turn brought to nothing dies and each one left under twenty
// points has the camera, in turn, then the sergeant's remark or the handover
// (lib/game/hurtWatch.ts carries the watch's read, lib/game/reaction.ts the
// walk's).

import { cutHurtWatch, hurtWatchOver, watchHurt } from '../hurtWatch'
import type { BattleCore } from './core'
import { handOver } from './handover'
import { beginSarge } from './sargeBeat'
import { beginStillness } from './stillness'

/**
 * The pass 0x497760. The walk finds the next pig that is dead and lying, the
 * ones it has just killed itself among them: it is marked, and its dying runs
 * (0x49778A; lib/game/corpses.ts, `mark`). Mode 15 watches that (0x4977FC), and
 * the pass runs again after one more wait for the field to come to rest, mode
 * 14's (0x4919B0, 0x495340; `beginStillness`), which holds through the clip too.
 *
 * Or it finds the next pig left badly hurt, and the camera is put on it in
 * mode 16 (0x49780B..0x497868). With nobody left, the turn's end goes on to the
 * sergeant's remark (0x49787E, 0x498310) or the next turn (0x4978B1).
 */
export const turnEndPass = (core: BattleCore): void => {
  const { reaction, state } = core
  const found = reaction.settle()
  // Dead or hurt, it is the camera's subject, in mode 3 (0x49780B..0x497821).
  if (found !== null) state.visited = found.pig
  if (found !== null && found.dead) {
    core.corpses.mark(found.pig)
    beginStillness(core)
    return
  }
  if (found !== null) {
    state.hurtWatch = watchHurt(found.pig.id)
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
