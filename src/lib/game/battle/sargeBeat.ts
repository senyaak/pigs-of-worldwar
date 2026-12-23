// THE SERGEANT: the score both of his moments turn on, the remark at the end of
// a turn, and the beat that remark holds before the handover
// (lib/game/sergeant.ts).

import { scoreWinOrLose } from '../deathMatch'
import { isDead } from '../health'
import { noPassTally } from '../sargeMultiplayer'
import { SARGE_FLOOR, SARGE_WON, noTally, sargeAfterTurn, winOrLose } from '../sergeant'
import type { SargeLine } from '../sergeant'
import { RemarkWord, remarkPig, remarkReact } from '../turnReact'
import { weaponOf } from '../weapons'
import type { BattleCore } from './core'
import { standIdle } from './dress'
import { flyOn } from './flight'
import { handOver } from './handover'
import { nationAfterTurn } from './sargeMultiplayer'
import { clockRunsOn } from './turnEnd'

/**
 * The acting side's WIN OR LOSE value — its total health against every other
 * side's (lib/game/sergeant.ts, 0x498620), and in the score game its score
 * first (lib/game/deathMatch.ts, `scoreWinOrLose`; `turns/win-or-lose.md`).
 * Both of the sergeant's moments turn on it, and it is the ACTING side's in
 * each: the exe takes `[turn+0x4fc]`'s own total and compares that one to the
 * rest.
 *
 * A side's health is 0x4991A0's: the sum over its pigs not in state 1, so a
 * pig waiting off the field — the computer's reinforcements, a death match's
 * pig coming back — adds nothing (0x4991BB).
 */
export const standing = (core: BattleCore): number => {
  const { game } = core
  const health = game.players.map((player) =>
    player.pigs.filter((pig) => !game.waiting(pig)).reduce((sum, pig) => sum + Math.max(0, pig.health), 0)
  )
  const mine = game.players.indexOf(game.currentPlayer)
  if (game.scoreGame !== null) {
    const weights = health.map((one, side) => ({ score: core.scoreboard.score(side), health: one }))
    return scoreWinOrLose(weights[mine], weights.filter((_, side) => side !== mine))
  }
  return winOrLose(health[mine] ?? 0, health.filter((_, side) => side !== mine))
}

/**
 * Open the sergeant's beat, or answer false for a turn he sits out: the turn
 * then goes straight to the next one (0x4978A3..0x4978B1).
 *
 * **Not a word with SPEECH off, or while a line of his still plays.** Both
 * gates stand over the whole routine, ahead of the split by players (0x498356,
 * 0x498393; `turns/turn-end-arm.md`), so nothing is rolled and no line of
 * either arm is used up. The two flags are the acting machine's, the same at
 * every machine of a network battle (lib/game/network/frameRecord.ts).
 *
 * **The remark is gated on the SCORE as well as on the kill** and that is the
 * arm, not a taste (0x4983CD): well done for killing only while your side
 * leads on total health, bad luck for losing one only while it trails. A kill
 * from behind is met with silence.
 *
 * **A game of more than one player has an arm of its own** (0x4983AC): the
 * acting side's own nation praises or commiserates, over any side's turn
 * (lib/game/battle/sargeMultiplayer.ts).
 *
 * The tally is cleared here rather than at the handover because the exe
 * clears it at the START of a turn (0x48FD92) — same moment, and doing it
 * here keeps the two reads of it, this one and the clear, side by side.
 */
export const beginSarge = (core: BattleCore): boolean => {
  const { game, computerTurn, state } = core
  if (!state.speechOn || state.sargeSpeaking) {
    clearTally(core)
    return false
  }
  const value = standing(core)
  if (game.playerCount > 1) {
    const remark = nationAfterTurn(core, value)
    clearTally(core)
    if (remark === null) return false
    speak(core, remark.said, remark.praise)
    return true
  }
  const said = sargeAfterTurn(state.tally, value, state.sargeLines)
  clearTally(core)
  if (!said) return false
  // **He speaks to the PLAYER and to nobody else** — `[play]`, and the
  // turn-start goad asks the same (lib/game/sergeant.ts). This remark reads
  // the ACTING side's own tally, so on the machine's turn it congratulated the enemy for killing
  // one of ours. The tally above is still cleared, because that happens at
  // every turn's start whoever took it (0x48FD92).
  if (computerTurn()) return false
  speak(core, said, said.section === SARGE_WON)
  return true
}

/** Both of the turn's tallies, cleared together (0x48FD92..0x48FDBC). */
const clearTally = ({ state }: BattleCore): void => {
  state.tally = noTally()
  state.passTally = noPassTally()
}

/** The remark said: the beat held on it, and the pig that took the turn
 * reacting to it — kind 15 for a praise, 16 for the rest: the out-word the
 * speech hands back, asked at the end of the pass (0x4978F5..0x49790B;
 * lib/game/turnReact.ts). */
const speak = (core: BattleCore, said: SargeLine, praised: boolean): void => {
  const { game, anim, emit, state } = core
  const reacting = remarkPig(game.currentPig, game.currentPlayer.pigs, (pig) => game.waiting(pig))
  state.sarge = { floor: SARGE_FLOOR, reacting }
  // The camera comes off the blow, or the pig the pass left it on, and onto the
  // pig that reacts, in mode 3 (0x497917, 0x497926; lib/game/passCamera.ts).
  // With nobody to react it is on no pig at all, and stands where it stood
  // (0x4A19EE; three/battle/passWatch.ts).
  state.aftermath = null
  state.visited = reacting
  if (reacting !== null) {
    // A model in its hand (`[pig+0x58]`, 0x472784): the pig's own, since the
    // hand was emptied at the top of the turn's end (lib/game/battle/turnEnd.ts).
    const inHand = weaponOf(reacting.holding).model !== 0
    const word = praised ? RemarkWord.Praise : RemarkWord.Commiseration
    // The coin is one of the exe's `rand()`s off the battle's stream.
    const react = remarkReact(word, inHand, () => Math.floor(core.random() * 0x8000))
    anim.replay(reacting, react.clip, react.passes)
  }
  emit({ kind: 'sergeant', section: said.section, line: said.line })
}

/** The sergeant's remark, while he says it; true while it has the frame. */
export const sargeBeat = (core: BattleCore, delta: number): boolean => {
  const { attack, state } = core
  // **THE SERGEANT'S REMARK.** The turn is over, nobody is driving, and the
  // camera is on the pig that reacts while he says his piece.
  if (state.sarge) {
    clockRunsOn(core, delta)
    state.jumpRequested = false
    attack.swallow()
    // A pig the last blow threw is still in the air — its flight owns its
    // position for as long as it lasts, remark or no remark (the same
    // rule the turn's end holds before this).
    flyOn(core, delta)
    // The pig reacting stands about through the beat, as the standing state
    // has it in mode 13: its reaction's passes, then the idle picker
    // (0x46F3A6..0x46F4C7). Not in the air, which the flight owns, nor dead.
    const { reacting } = state.sarge
    const flying =
      reacting !== null &&
      (core.tumbles.has(reacting) || (reacting === core.game.currentPig && state.loco.airborne !== null))
    if (reacting !== null && !flying && !isDead(reacting)) standIdle(core, reacting)
    state.sarge.floor = Math.max(0, state.sarge.floor - delta)
    if (state.sarge.floor <= 0 && !state.sargeSpeaking) {
      state.sarge = null
      handOver(core)
    }
    return true
  }
  return false
}
