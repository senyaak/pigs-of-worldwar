// A SKILL THE MENU FIRED, seen from the turn (lib/game/menuFired.ts): 53 MEDIC
// or 55 HIDE going off on the step after it was chosen, the player's off the
// menu's own `chose` (lib/game/battle/listeners.ts), the computer's off its
// request (lib/game/battle/core.ts).
//
// `[exe]` `turns/clock-hold.md` § 53 MEDIC and 55 HIDE. It is the fire routine
// 0x493E40 with the press 0x493620 never run, and what only the press does is
// not done: `Pig::MayAct` is not asked (0x493739; the menu itself does not open
// on a pig that may not have one), and the turn clock's hold is not raised
// (0x493B50). So the clock runs on through the gesture and the wait after it.

import type { Pig } from '../game'
import { firesFromMenu } from '../menuFired'
import { cutTick } from './clockTick'
import type { BattleCore } from './core'
import { useWeapon } from './firing'

/** `skill` has been taken out of the menu, or asked for by the computer: owed
 * to this step's fire if it is one the menu fires. */
export const takenFromMenu = ({ state }: Pick<BattleCore, 'state'>, skill: Pig['holding']): void => {
  if (firesFromMenu(skill)) state.menuFire = skill
}

/** The skill the menu owes, fired. */
export const menuFire = (core: BattleCore, acting: Pig): void => {
  const { attack, state } = core
  const skill = state.menuFire
  if (skill === null) return
  state.menuFire = null
  if (!attack.chosen(acting, skill)) {
    console.warn(`skill ${skill} chosen by ${acting.name} did not go off`)
    return
  }
  // The fire routine stops the clock's tick (0x4942A2..0x4942C9), and with no
  // hold up it starts over.
  cutTick(core)
  useWeapon(core, acting, skill)
}
