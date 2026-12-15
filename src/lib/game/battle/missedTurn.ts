// THE MISSED TURN: the handover reached a pig that cannot play (frozen, or
// poisoned on ten points or fewer), its side loses the turn, and the card
// ">S MISSES A TURN!" holds the battle until the next side's handover
// (lib/game/missedTurn.ts carries the read).

import { cutMissedTurn, missTurn, missedTurnOver } from '../missedTurn'
import type { BattleCore } from './core'
import { handOver } from './handover'
import { endTurnBeat } from './turnEnd'

/**
 * Put the card up for the pig the handover has just reached. No turn begins:
 * no GET READY, no opening line, no clock — mode 3 is not mode 4. `died` is
 * a pig the poison has just killed on a turn that is not lost
 * (lib/game/missedTurn.ts, `MissedTurn.died`).
 */
export const enterMissedTurn = (core: BattleCore, died: boolean): void => {
  const { game, state, emit } = core
  const pig = game.currentPig
  state.missed = missTurn(pig.id, died)
  emit({ kind: 'turnMissed', pig: pig.id, player: game.players.indexOf(game.currentPlayer) })
}

/** The card's beat; true while it has the frame. When it is over, the next
 * side's handover — `Game::NextTurn` again (0x4910A1) — or, for a pig the
 * poison killed, the end of a turn like any other, whose pass clears it. */
export const missedTurnBeat = (core: BattleCore, delta: number): boolean => {
  const { state } = core
  if (state.missed === null) return false
  if (missedTurnOver(state.missed, delta)) {
    const { died } = state.missed
    state.missed = null
    if (died) endTurnBeat(core)
    else handOver(core)
  }
  return true
}

/** Any key, while the card is up: it only OFFERS the press, as `beginTurn`
 * does — the first two seconds take none (lib/game/missedTurn.ts). */
export const offerMissedTurnKey = (core: BattleCore): void => {
  const { state } = core
  if (state.missed !== null) cutMissedTurn(state.missed)
}
