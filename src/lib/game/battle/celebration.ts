// THE WINNERS CELEBRATE: what `Game::NextTurn` asks of them on its way into END
// OF GAME (0x496790, called at 0x48F9BF and 0x48FA46), all of them in one step
// (`turns/winners-celebration.md` in the disasm repo).
//
// - **Which sides**: in the score game each one whose score is the highest,
//   a tie's all (0x4967B0..0x4967ED); in any other game each one still in
//   (0x496815..0x496833), the computer's after a loss, and none when nobody is
//   left. The training ground's end is the second.
// - **Which pigs**: the walker 0x4976A0 goes down the side's list and passes
//   over a pig removed or off the field, states 8 and 1 (0x4976B9..0x4976C1),
//   and nobody else. One inside a building or a vehicle draws its clip too.
// - **What each does**: `Pig::React(5)` empties the hand and the weapon channel
//   (0x472430..0x47244B) and draws one of thirteen clips, looped
//   (lib/game/turnReact.ts, `celebration`). One draw a pig here: the exe's
//   next one, for the face the clip starts on (0x4735E0), is off the battle's
//   stream, as every face's is (docs/facts/animation.md).
//
// What becomes of the clip after that is the standing state's
// (lib/game/battle/dress.ts, `dressEnding`).

import type { Player } from '../game'
import { exeRand } from '../random'
import { celebration } from '../turnReact'
import type { BattleCore } from './core'

/** The sides 0x496790 walks, in the sides' own order. */
const winners = ({ game, scoreboard }: BattleCore): Player[] => {
  // A side that is out has no pig the walker does not pass over.
  if (game.scoreGame === null) return game.players
  const scores = game.players.map((_, side) => scoreboard.score(side))
  const top = Math.max(...scores)
  return game.players.filter((_, side) => scores[side] === top)
}

/** The step the battle ends: every hand emptied, every winner in its clip. */
export const celebrate = (core: BattleCore): void => {
  const { game, anim, state } = core
  // The acting pig's weapon goes away at every handover, the last one's too
  // (0x48F5DE), and nobody else holds one.
  state.holding = null
  for (const pig of core.everyone()) {
    pig.holding = null
    anim.overlay(pig, -1, 0)
  }
  state.endingPig = game.pigAtTheEnd()
  for (const side of winners(core)) {
    for (const pig of side.pigs) {
      if (pig.gone || game.waiting(pig)) continue
      const { clip, passes } = celebration(exeRand(core.random))
      anim.replay(pig, clip, passes)
    }
  }
}
