// A MOUNT'S MAGAZINE — what a shot fired from a seat costs, and who pays it.
//
// A building and a vehicle each carry a list of cells, `{skill, amount}`, at
// `[+0x84]`: the building's filled by its constructor for the PILLBOX and the
// BIG_GUN, the vehicle's for the two tanks and the two carriers
// (`skills/menu.md` § Every writer of the three lists). In a seat the skill
// menu is that list (lib/game/indoors.ts, `choosableIn`), so what is fired
// from it comes out of it.
//
// Pure: a list of numbers and the rule for taking one off it.

import { UNLIMITED } from './inventory'
import type { Slot } from './inventory'
import { SKILL } from './skills'

/**
 * **Spend one round of `skill` from a mount's magazine**, in place. True when
 * the magazine held the skill.
 *
 * `[exe]` `Pig::Attack`'s spend (0x469610) walks the pig's OWN slots first and
 * stops there if one holds the skill (0x46975E..0x4697E1); only then does it
 * walk the object the pig sits in — a vehicle's cells for state 3
 * (0x4697E7..0x469855), a building's for state 4 (0x469857..) — so the caller
 * spends from the pig before calling this (lib/game/attack.ts).
 *
 * In the object's cells an unlimited amount is left alone (0x469826) and a
 * counted one goes down by one (0x469830) — **and the cell STAYS**, at zero,
 * where a pig's own slot is emptied and the rest re-sorted (0x4697B3). A cell
 * of amount 0 is listed and SELECT refuses it (`skills/menu.md` § The builder,
 * 0x468CEE; 0x493333), so a tank's one round of 47, once fired, is still on
 * the menu and cannot be chosen again. 62 EJECT PIG costs nothing
 * (0x46982B): its count is the passengers'.
 *
 * A cell already at zero is not taken below it: the exe never gets there,
 * since SELECT will not put a zero cell in the pig's trotters and the hands
 * are emptied at every turn's end (lib/game/battle/turnEnd.ts).
 */
export function spendMagazine(magazine: Slot[], skill: Slot['skill']): boolean {
  const cell = magazine.find((one) => one.skill === skill)
  if (cell === undefined) return false
  if (cell.amount !== UNLIMITED && skill !== SKILL.EJECT_PIG && cell.amount > 0) cell.amount -= 1
  return true
}
