// THE BAR'S STRENGTH STRIP at the turn's top (lib/game/strengthStrip.ts,
// `turns/strength-strip.md` in the disasm repo): when `Game::NextTurn` cuts the
// bar, when it counts the round, and when it queues the strip.

import { queueStrip } from '../strengthStrip'
import type { BattleCore } from './core'

/** `Game::NextTurn` has begun: the battle clock is zeroed and the bar cut
 * (0x48F4E5, 0x48F4F7), before the game is asked whether it is over. */
export const nextTurnBegins = (core: BattleCore): void => core.emit({ kind: 'nextTurn' })

/** `NextPlayer` has counted the handover: a count that divides by the number of
 * sides opens a round (0x4965F9..0x496613). */
export const handoverCounted = (core: BattleCore): void =>
  core.roundLatch.handedOver(core.game.handovers, core.game.players.length)

/**
 * The turn's top: 0x496E00's once-a-round block queues the strip on a round's
 * first turn (0x497304..0x497324), and `NextTurn` sums every side's health
 * again after it (0x48FC83), which is what the strip reads as it is drawn.
 * `NextTurn` reaches 0x496E00 on the ordinary path and on both of mode 3's alike
 * (all three meet at 0x48F961; `damage/respawn.md`), so every turn's top runs
 * this.
 */
export const roundStrip = (core: BattleCore): void => {
  const due = core.roundLatch.turnStarted()
  core.game.sumStrength()
  if (due) queueStrip(core.training, core.emit)
}
