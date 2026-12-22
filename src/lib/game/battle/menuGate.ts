// The skill menu's gate read off the battle, and the open menu's own beat: what
// shuts it with no key of the player's (lib/game/menuGate.ts has the rules).

import { wholeHundredths } from '../battleClock'
import { isDead } from '../health'
import { MENU_REBUILD, MenuShut, mayHaveMenu, rebuildDue } from '../menuGate'
import { drawAgain } from './actionKey'
import type { BattleCore } from './core'
import { attacking, offTheGround, soaked, wedged } from './mayAct'
import type { BattleState } from './state'

/**
 * **0x468B90**: whether the acting pig may have the skill menu.
 *
 * Its last two tests, a shot pending and an attack running, are met only by the
 * open menu's asking: at the press the controls are already another set's
 * (`locked`, lib/game/battle/view.ts), as they are for the door's clip, which
 * the exe runs as an attack too.
 */
export const pigMayHaveMenu = (core: BattleCore): boolean => {
  const { currentPig: pig } = core.game
  return mayHaveMenu({
    airborne: offTheGround(core),
    dead: isDead(pig) || pig.gone,
    wedged: wedged(core),
    soaked: soaked(core),
    attacking: attacking(core)
  })
}

/** The input layer says whether the menu is up, on every pass. Its opening
 * stamps the clock the builds are counted from (`Game::ClearMenu`, 0x492FD7). */
export const tellMenu = (state: BattleState, up: boolean): void => {
  if (up && !state.skillMenu) state.menuBuilt = wholeHundredths(state.clock)
  state.skillMenu = up
}

/** Shut by the battle: the screen's menu goes with the event (ui/battle/open.ts). */
const shut = (core: BattleCore, by: MenuShut): void => {
  core.state.skillMenu = false
  core.emit({ kind: 'menuShut', by })
}

/**
 * One step of an open menu, after the step's own beat, whichever that was.
 *
 * - **The turn ended under it** — a blow on the acting pig, the clock run out:
 *   `Game::EndTurn` shuts it at once and leaves the skill put away
 *   (0x494466, 0x494482..0x4944A2).
 * - Otherwise the builder's gate, every fifty hundredths: a no shuts it and
 *   draws the old skill again (0x493574). The next build is counted from fifty
 *   after the last was due, not from this step (0x491713..0x491716).
 */
export const menuBeat = (core: BattleCore): void => {
  const { state } = core
  if (!state.skillMenu) return
  if (state.spent || state.walkAway !== null) {
    shut(core, MenuShut.TurnEnd)
    return
  }
  if (!rebuildDue(wholeHundredths(state.clock), state.menuBuilt)) return
  state.menuBuilt += MENU_REBUILD
  if (pigMayHaveMenu(core)) return
  shut(core, MenuShut.Gate)
  drawAgain(core)
}
