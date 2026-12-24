// WHAT ENDS START OF TURN, the card at the top of a turn: a key or the time-out
// (lib/game/game.ts), and neither while a line of the sergeant's plays
// (docs/facts/turn-start-card.md).

import type { BattleCore } from './core'
import { sargeUp } from './sargeVoice'

/**
 * The sergeant's line is still playing, and the card stays whatever would end it
 * (exe: 0x491300..0x491308, `turns/start-waits.md`). A pig's own line and the
 * training instructor's do not hold it (exe: `speech/sarge-builder.md`,
 * 0x43BB67, 0x43BB75).
 *
 * In a network battle this is the ACTING machine's flag, from its frame records
 * (lib/game/network/frameRecord.ts), with a line this frame asked for
 * (./sargeVoice.ts), so every machine ends the card on the same step.
 */
export const turnStartHeld = ({ state }: BattleCore): boolean => sargeUp(state)

/** A press on the card, the player's or the computer's: it only offers. */
export const offerTurnStart = (core: BattleCore): void => {
  if (!turnStartHeld(core)) core.game.beginTurn()
}
