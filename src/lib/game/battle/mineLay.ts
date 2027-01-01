// A MINE LAID, 35 or 36: what the lay leaves the pig, which comes at the end of
// its clip.
//
// Read in `turns/mine-four-seconds.md` (the disasm repo). Two counts decide it, and
// they agree on a turn's second mine and not on its first:
//
// - **The hand** goes by the mines laid: the first leaves the next one in it, the
//   second empties it as it goes down (0x47B374; lib/game/attack.ts, `keepsMine`).
//   With no mine left the hands come down at the clip's end (0x46E764).
// - **The four seconds** go by the mines laid or by the clock: forced on the second,
//   and on any pressed with four seconds or less left (0x4942F6..0x494313). They
//   are counted from the clip's end, and the skill menu is shut with them
//   (0x4945C9..0x494627).
//
// So a first mine pressed that late is handed back with its four seconds begun,
// the next mine in the hand, and the press flag `[game+0x45D]` still up, which the
// press handler takes for a press (0x493B57): **the pig lays a second by itself**,
// and the four seconds start again at the end of that. A defect of the exe's,
// built as the exe has it (docs/facts/exe-fixes.md).

import type { Pig } from '../game'
import { amountOf } from '../inventory'
import { isMine } from '../mines'
import { PLANTED_SECONDS } from '../spend'
import type { BattleCore } from './core'
import { pigMayAct, stowsAloud } from './mayAct'
import { normalMode } from './normalMode'

/** A mine being laid. */
export interface MineLay {
  /** Whether its clip's end gives the pig its four seconds, `[game+0x516]`. */
  owed: boolean
}

/** Whether the clock, in the exe's whole hundredths, has four seconds left or less
 * (0x4942FF..0x494313). */
const underFour = (left: number): boolean => Math.round(left * 100) <= PLANTED_SECONDS * 100

/** The press: the mine counted, and whether its wait is forced. */
export const layMine = ({ game, state }: BattleCore): void => {
  state.minesLaid++
  state.mineAgainFrom = null
  state.mineLay = { owed: state.minesLaid >= 2 || underFour(game.timeLeft) }
}

/**
 * The step after the clip's end, which hands the pig back (0x4951DB..0x4951ED).
 * A turn a blow has ended meanwhile gives nothing back.
 */
export const mineLaid = (core: BattleCore): void => {
  const { game, attack, emit, state } = core
  const lay = state.mineLay
  if (lay === null || attack.busy()) return
  state.mineLay = null
  if (state.spent) return
  const { currentPig: acting } = game
  const { holding } = acting
  if (holding !== null && isMine(holding) && amountOf(acting.carrying, holding) === 0) {
    if (stowsAloud(core, holding)) emit({ kind: 'holstered', pig: acting.id })
    acting.holding = null
  }
  if (!lay.owed) return
  game.hurryTurn(PLANTED_SECONDS)
  state.chargeWait = true
  if (isMine(acting.holding)) state.mineAgainFrom = state.clock
}

/**
 * Whether the press flag a late first mine left up presses now: on the first step
 * after the pig was handed back that it may act. Its put-away lowers the flag, and
 * is the one way out (0x4936D1..0x49372B).
 */
export const pressStands = (core: BattleCore, acting: Pig): boolean => {
  const { state } = core
  if (state.mineAgainFrom === null) return false
  if (!isMine(acting.holding)) {
    state.mineAgainFrom = null
    return false
  }
  return state.clock > state.mineAgainFrom && normalMode(core) && pigMayAct(core)
}
