// THE ONCE-A-ROUND BLOCK at the turn's top: the bar's strength strip
// (lib/game/strengthStrip.ts, `turns/strength-strip.md` in the disasm repo) and
// SUDDEN DEATH (lib/game/suddenDeath.ts, `turns/sudden-death.md`) — when
// `Game::NextTurn` cuts the bar, when it counts the round, and what its first
// turn brings.

import { roundOf } from '../deathMatch'
import type { Game } from '../game'
import { queueStrip } from '../strengthStrip'
import { strikeSuddenDeath, strikesAt } from '../suddenDeath'
import type { BattleCore } from './core'

/** `Game::NextTurn` has begun: the battle clock is zeroed and the bar cut
 * (0x48F4E5, 0x48F4F7), before the game is asked whether it is over. */
export const nextTurnBegins = ({ state, emit }: BattleCore): void => {
  state.turnFrom = state.clock
  emit({ kind: 'nextTurn' })
}

/** `NextPlayer` has counted on from `before`, one for every side it stepped onto: a
 * count that divides by the number of sides opens a round (0x4965F9..0x496613). Each
 * is asked after, for the loop asks at a wiped-out side's place too
 * (0x4965DD..0x496628). */
export const handoversCounted = ({ game, roundLatch }: BattleCore, before: Game['handovers']): void => {
  for (let count = before + 1; count <= game.handovers; count++) roundLatch.handedOver(count, game.players.length)
}

/**
 * The turn's top: 0x496E00's once-a-round block queues the strip on a round's
 * first turn (0x497304..0x497324) and, when that round `[game+0x410]` is
 * SUDDEN DEATH's, puts every pig with health left on one point
 * (0x497329..0x497344). `NextTurn` sums every side's health again after it
 * (0x48FC83), which is what the strip reads as it is drawn. `NextTurn` reaches
 * 0x496E00 on the ordinary path and on both of mode 3's alike (all three meet
 * at 0x48F961; `damage/respawn.md`), so every turn's top runs this.
 */
export const roundStrip = (core: BattleCore): void => {
  const due = core.roundLatch.turnStarted()
  const { game } = core
  if (due && strikesAt(roundOf(game.handovers, game.players.length), game.suddenDeath)) strikeSuddenDeath(game)
  game.sumStrength()
  if (due) queueStrip(core.training, core.emit)
}
