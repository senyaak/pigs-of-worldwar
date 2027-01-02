// THE MISSION IS OVER: the exe's mode 2, END OF GAME (lib/game/endOfGame.ts) —
// the tour of the survivors, and who it may look at.

import { advanceEndOfGame } from '../endOfGame'
import type { EndOfGame } from '../endOfGame'
import type { Pig } from '../game'
import { HAND_LOOK } from '../handLook'
import type { BattleCore } from './core'
import { dressEnding } from './dress'
import { flyOn } from './flight'

/**
 * Whom the tour goes on to: the next on the pig list after the pig the camera is
 * on, round to the list's head again, or the head's own first when it is on none
 * (0x490F0C..0x490FA5). Passed over are the removed and those off the field,
 * states 8 and 1 (0x490F46..0x490F53), and nobody else: a pig inside a building
 * or a vehicle is shown, and so is one still dying. Null when there is no other.
 */
const nextOnTour = ({ game }: BattleCore, watching: EndOfGame['watching']): Pig | null =>
  game.nextOnList(watching, (pig) => !pig.gone && !game.waiting(pig))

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
    const over = advanceEndOfGame(state.ending, delta, (on) => nextOnTour(core, on)?.id ?? null, leave)
    if (state.ending.watching !== null && state.ending.watching !== watching) lookAt(core, state.ending.watching)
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
 * (0x48FB51), whose look above its pig goes over to a pig the camera backs off
 * from (0x49F78C).
 */
const lookAt = (core: BattleCore, id: Pig['id']): void => {
  const pig = core.everyone().find((one) => one.id === id)
  if (pig === undefined) {
    console.warn(`the tour is on pig ${id}, which is in no squad`)
    return
  }
  if (core.state.visited === null) core.state.leftLook = HAND_LOOK
  core.state.visited = pig
}
