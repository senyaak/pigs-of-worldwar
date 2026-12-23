// THE SKILLS THE MENU FIRES: 53 MEDIC and 55 HIDE go off as SELECT takes them,
// with no press of FIRE.
//
// `[exe]` `turns/clock-hold.md` § 53 MEDIC and 55 HIDE. SELECT ends in a tail of
// its own, 0x493580: a byte map over the skill just taken (0x493604) sends these
// two to a call of the fire routine (0x4935E3, 0x4935E5), and every other skill
// a menu lists to a bare return (0x4935EA), 65 SKIP TURN among them. 63 MAP VIEW
// has an arm of its own there. The map sends 60, 61 and 66 to the fire routine
// too, and no menu ever holds those: 60 and 61 are the door's
// (lib/game/battle/doors.ts).
//
// The computer's request for a skill goes down the same tail (0x4906A7).

import type { Pig } from './game'
import { SKILL } from './skills'

/** Whether taking `skill` out of the menu fires it. */
export const firesFromMenu = (skill: Pig['holding']): boolean => skill === SKILL.MEDIC || skill === SKILL.HIDE
