// THE MISSED TURN: the handover reached a frozen pig, its side loses the turn,
// and the card ">S MISSES A TURN!" holds the battle until the next side's
// handover (lib/game/missedTurn.ts carries the read). A pig the poison kills
// there has no card unless its whole side is out (lib/game/battle/handover.ts).

import { cutMissedTurn, missTurn, missedTurnOver } from '../missedTurn'
import type { BattleCore } from './core'
import { handOver } from './handover'

/**
 * Put the card up for the pig the handover has just reached. No turn begins:
 * no GET READY, no opening line, no clock — mode 3 is not mode 4.
 */
export const enterMissedTurn = (core: BattleCore): void => {
  const { game, state, emit } = core
  const pig = game.currentPig
  state.missed = missTurn(pig.id)
  emit({ kind: 'turnMissed', pig: pig.id, player: game.players.indexOf(game.currentPlayer) })
}

/** The card's beat; true while it has the frame. When it is over, the next
 * side's handover — `Game::NextTurn` again (0x4910A1), with no pass. */
export const missedTurnBeat = (core: BattleCore, delta: number): boolean => {
  const { state } = core
  if (state.missed === null) return false
  if (missedTurnOver(state.missed, delta)) {
    state.missed = null
    handOver(core)
  }
  return true
}

/** Any key, while the card is up: it only OFFERS the press, as `beginTurn`
 * does — the first two seconds take none (lib/game/missedTurn.ts). */
export const offerMissedTurnKey = (core: BattleCore): void => {
  const { state } = core
  if (state.missed !== null) cutMissedTurn(state.missed)
}
