// THE SERGEANT IN A GAME OF MORE THAN ONE PLAYER, as the battle feeds him:
// the clock's line on each step, and the nation's praise and commiseration at
// the two ends of a turn (lib/game/sargeMultiplayer.ts;
// `turns/sarge-multiplayer.md` in the disasm repo).

import { ClockHold } from '../clockHold'
import { isDead } from '../health'
import { skinOf } from '../nations'
import {
  WOUNDED_UNDER,
  freshNationLines,
  sargeClock,
  sargeNationAfterTurn,
  sargeNationAtTurnStart
} from '../sargeMultiplayer'
import type { NationLines, NationRemark } from '../sargeMultiplayer'
import type { SargeLine } from '../sergeant'
import type { BattleCore } from './core'
import { normalMode } from './normalMode'

/** The acting side's two line bytes, made as the side is (0x498C97, 0x498CA4). */
const linesOf = (core: BattleCore): NationLines => {
  const { game, state } = core
  const side = game.players.indexOf(game.currentPlayer)
  let lines = state.sargeNations.get(side)
  if (lines === undefined) {
    lines = freshNationLines()
    state.sargeNations.set(side, lines)
  }
  return lines
}

/** The acting pig's SKIN, `[[side+0x10]+0x1E4]`: `Pig::Pig` keeps `SkinOf`
 * of its side's nation there (0x466B4F, `army/skins.md`). */
const skin = (core: BattleCore): number => skinOf(core.game.currentPlayer.nation)

/**
 * The top of a turn (0x498276): praise in the side's own file when it leads
 * (`value`, the WIN OR LOSE value), one turn in eight — and a line said raises
 * the end-of-turn remark's byte (0x4982D2), so this turn ends without one.
 * The routine's gates are `announceTurn`'s (lib/game/battle/handover.ts).
 */
export const nationAtTurnStart = (core: BattleCore, value: number): SargeLine | null => {
  const said = sargeNationAtTurnStart(value, skin(core), linesOf(core), core.random)
  if (said !== null) core.state.sargeSpoken = true
  return said
}

/**
 * The end of a turn (0x498310 with `[0x5206F0]` > 1), the routine's gates and
 * then its arm (0x4984AA): nothing once a remark has been said this turn
 * (0x498325), on the training ground (0x498331), or with the acting side down
 * to no pig on the map (0x498343). The routine's two speech gates are
 * `beginSarge`'s (lib/game/battle/sargeBeat.ts).
 *
 * A pig is on the map until its death has played out — state 8, `Pig.gone`
 * (0x499070) — so the side whose last pig has only just been killed still
 * counts as standing. In the score game nobody need be: `[game+0x33D]` set
 * passes the test (0x4984AA..0x4984B2).
 */
export const nationAfterTurn = (core: BattleCore, value: number): NationRemark | null => {
  const { game, state } = core
  const acting = game.currentPlayer
  if (state.sargeSpoken || core.training) return null
  if (!acting.pigs.some((pig) => !pig.gone)) return null
  const others =
    game.scoreGame !== null ||
    game.players.some((player) => player !== acting && player.pigs.some((pig) => !pig.gone))
  // `[0x537F20]`: a foe the pass would stop on alive — hurt this turn and
  // under twenty points (0x49771E, 0x49784A).
  const wounded = core
    .everyone()
    .filter(
      (pig) =>
        state.passTally.hurt.has(pig.id) &&
        !acting.pigs.includes(pig) &&
        !pig.gone &&
        !isDead(pig) &&
        pig.health < WOUNDED_UNDER
    ).length
  const tally = {
    kills: state.tally.kills,
    atSite: state.passTally.atSite,
    found: state.passTally.found,
    wounded
  }
  return sargeNationAfterTurn(tally, value, others, skin(core), linesOf(core), core.random)
}

/**
 * The clock's line, once a step of play (normal mode 0x4915CF, the skill
 * menu 0x491745). Said aloud only with SPEECH on: off, the builder refuses
 * and the pool is stepped all the same (0x43B856). In no other mode: not over
 * a gesture or the wait after it, whether the clock is held or not.
 */
export const clockLine = (core: BattleCore): void => {
  const { game, state, attack, emit } = core
  if (!state.skillMenu && !normalMode(core)) return
  const said = sargeClock(
    {
      players: game.playerCount,
      training: core.training,
      length: game.turnSeconds,
      left: game.timeLeft,
      menu: state.skillMenu,
      charging: attack.charging(),
      held: state.clockHold !== ClockHold.Down,
      speaking: state.sargeSpeaking
    },
    state.sargeClock,
    core.random
  )
  if (said !== null && state.speechOn) emit({ kind: 'sergeant', section: said.section, line: said.line })
}
