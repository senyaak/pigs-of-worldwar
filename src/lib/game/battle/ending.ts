// THE MISSION IS OVER: the exe's mode 2, END OF GAME (lib/game/endOfGame.ts) —
// the tour of the survivors, and who it may look at.

import { advanceEndOfGame } from '../endOfGame'
import type { Pig } from '../game'
import { isDead } from '../health'
import type { BattleCore } from './core'
import { dressEnding } from './dress'
import { flyOn } from './flight'

/**
 * Who the ending's camera may look at: alive, and not shut inside a building —
 * the exe skips exactly those two (`[pig+0x2EC]` of 1 or 8, 0x490F46), and a
 * pig in a shelter is not drawn at all (lib/game/indoors.ts).
 */
export const watchable = ({ indoors, everyone }: BattleCore): number[] =>
  everyone()
    .filter((pig) => !isDead(pig) && !indoors.inside(pig))
    .map((pig) => pig.id)

/** The END OF GAME beat; true once the mission is over, every frame from then. */
export const endingBeat = (core: BattleCore, delta: number): boolean => {
  const { emit, attack, state } = core
  // **THE MISSION IS OVER**, and this beat is the last thing the battle does:
  // the exe's mode 2, END OF GAME (lib/game/endOfGame.ts). The clock does not
  // run, nothing is driven, and the camera walks the survivors one every two
  // seconds until a key — or twenty — puts the battle away.
  if (state.ending) {
    state.jumpRequested = false
    state.doorRequested = false
    state.actionRequested = null
    state.doorInto = null
    attack.swallow()
    // The LAST death's blast may have thrown the acting pig — the flight
    // owns its position for as long as it lasts, tour or no tour. Everyone
    // else's air is `tumbles`, which the engine steps regardless; the
    // acting pig's lives on `loco` and only `flyOn` moves it. Without this
    // the velocity was written and never read: the pig that killed the
    // last enemy point-blank stood still through its own knockback (play,
    // 2026-08-28).
    flyOn(core, delta)
    // The winners were set celebrating as the battle ended
    // (lib/game/battle/celebration.ts); from here everybody stands about, the
    // camera on them or not.
    if (state.endingPig !== null) dressEnding(core, state.endingPig)
    const leave = state.leaveRequested
    state.leaveRequested = false
    // Everything still running runs on: the engine steps it after this call,
    // which is what lets the last crate finish coming down behind the tour.
    const { watching } = state.ending
    const over = advanceEndOfGame(state.ending, delta, watchable(core), leave)
    if (state.ending.watching !== watching) lookAt(core, state.ending.watching)
    if (over && !state.ended) {
      state.ended = true
      emit({ kind: 'missionEnded' })
    }
    return true
  }
  return false
}

/**
 * The tour hands the camera on: the next survivor is camera mode 3's subject
 * (0x490F70, 0x490F7F; lib/game/passCamera.ts). Until it first does, the
 * ending's camera is not mode 3's: the last handover left it in mode 4
 * (0x48FB51).
 */
const lookAt = (core: BattleCore, id: Pig['id']): void => {
  const pig = core.everyone().find((one) => one.id === id)
  if (pig === undefined) {
    console.warn(`the tour is on pig ${id}, which is in no squad`)
    return
  }
  core.state.visited = pig
}
