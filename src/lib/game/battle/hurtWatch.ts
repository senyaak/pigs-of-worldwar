// THE PASS OVER WHO WAS HURT, and MODES 15 AND 16: once the end-of-turn beat is
// over, each pig the turn brought to nothing dies and each one left under
// twenty points has the camera, in turn, then the sergeant's remark or the
// handover (lib/game/hurtWatch.ts carries the watch's read, lib/game/reaction.ts
// the walk's).

import type { Pig } from '../game'
import { isDead } from '../health'
import { cutHurtWatch, hurtWatchOver, watchDying, watchHurt } from '../hurtWatch'
import type { HurtWatch } from '../hurtWatch'
import type { BattleCore } from './core'
import { flyOn } from './flight'
import { handOver } from './handover'
import { beginSarge } from './sargeBeat'
import { beginStillness } from './stillness'
import { clockRunsOn } from './turnEnd'

/**
 * The pass 0x497760. The walk finds the next pig that is dead and lying, the
 * ones it has just killed itself among them: it is marked, and its dying runs
 * (0x49778A; lib/game/corpses.ts, `mark`). Mode 15 watches that (0x4977FC):
 * its watch, and the body gone; then mode 14's wait for the field to come to
 * rest (0x4919B0, 0x495340; `beginStillness`), and the pass again.
 *
 * Or it finds the next pig left badly hurt, and the camera is put on it in
 * mode 16 (0x49780B..0x497868). With nobody left, the turn's end goes on to the
 * sergeant's remark (0x49787E, 0x498310) or the next turn (0x4978B1).
 */
export const turnEndPass = (core: BattleCore): void => {
  const { game, reaction, state } = core
  const found = reaction.settle()
  const own = found !== null && game.currentPlayer.pigs.includes(found.pig)
  // Dead or hurt, it is the camera's subject, in mode 3 (0x49780B..0x497821).
  if (found !== null) state.visited = found.pig
  if (found !== null && found.dead) {
    // …and the sergeant's count, by side (0x4977C8..0x4977DF).
    if (own) state.tally.found.own++
    else state.tally.found.foes++
    core.corpses.mark(found.pig)
    state.hurtWatch = watchDying(found.pig.id)
    return
  }
  if (found !== null) {
    // A foe left hurt is counted for him too (0x497842..0x49784A).
    if (!own) state.tally.wounded++
    state.hurtWatch = watchHurt(found.pig.id)
    return
  }
  if (!beginSarge(core)) handOver(core)
}

/**
 * Whether the watched pig lets its arm go on, this step. Mode 15's dying pig:
 * dead and gone, state 8 — or, in the score game, also back off the field
 * waiting (state 1) or flying (state 5) (0x49197C..0x4919B0). Or on its feet
 * again, when its own blast broke the building it was still listed in
 * (lib/game/revival.ts): there the exe can wait for a state 8 that never comes
 * (`objects/dead-pig-put-out.md` § The pass's own pig, and mode 15), a stall the
 * remake leaves out (docs/facts/exe-fixes.md). Mode 16's hurt
 * pig: its line is done (0x491A5B), and the remake keeps no line for a pig
 * the pass finds (docs/facts/turns.md).
 */
const watchedDone = (core: BattleCore, watch: HurtWatch): boolean => {
  if (!watch.dying) return true
  const pig = core.everyone().find((one) => one.id === watch.pig)
  if (pig === undefined) {
    console.warn(`mode 15 watches pig ${watch.pig}, which is in no squad`)
    return true
  }
  return pig.gone || !isDead(pig) || (core.game.scoreGame !== null && offOrAloft(core, pig))
}

const offOrAloft = (core: BattleCore, pig: Pig): boolean => core.game.waiting(pig) || core.tumbles.has(pig)

/** Modes 15 and 16's beat; true while it has the frame. When the watch is
 * over, mode 14's wait after a dying (0x4919B0), the pass again after a hurt
 * pig (0x491A67). */
export const hurtWatchBeat = (core: BattleCore, delta: number): boolean => {
  const { attack, computerTurn, state } = core
  const watch = state.hurtWatch
  if (watch === null) return false
  clockRunsOn(core, delta)
  // Nobody drives anything in modes 15 and 16.
  state.jumpRequested = false
  attack.swallow()
  // The dying pig's blast goes off in mode 15 (`turns/aftermath.md` § After a
  // death, 0x46FB88), and a pig it throws flies on through the watch.
  flyOn(core, delta)
  // The computer's side answers the arm with a key on every frame
  // (`frontend/battle-input-bits.md`, lib/game/hurtWatch.ts).
  if (computerTurn()) cutHurtWatch(watch)
  if (hurtWatchOver(watch, delta, watchedDone(core, watch))) {
    state.hurtWatch = null
    if (watch.dying) beginStillness(core)
    else turnEndPass(core)
  }
  return true
}

/** Any key of the player's while the camera is on a dying or hurt pig: it only
 * OFFERS the press, as `beginTurn` does — the first half of the watch takes
 * none (lib/game/hurtWatch.ts). */
export const offerHurtWatchKey = (core: BattleCore): void => {
  const { state } = core
  if (state.hurtWatch !== null) cutHurtWatch(state.hurtWatch)
}
