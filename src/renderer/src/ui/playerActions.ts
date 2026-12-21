// RECORD 12'S ACTIONS — the campaign squad screen's rows that are not pigs.
//
// The exe's record 12 has TWO, START MISSION and SAVE TEAM, fetext 50 and 51:
// its enter hook splits the items at `[0x4C0D44]` = 2 (0x42CEA3), the items
// before it are those two words in boxes 17 and 18, and every item from it on
// is a pig row (`frontend/player-screen.md` § The actions' words) — ten items
// in all, the record's count (`frontend/cheat-mission-select.md` § When the
// list gets its 26 rows). There is no third row: the campaign has no screen
// between missions (`frontend/cheat-mission-select.md`, 0x42C106).
//
// The remake keeps its places in its own order, the eight pigs first and the
// actions after them (ui/playerScreen.ts): which place is which is ours, the
// rows and their words are the exe's.

import { SQUAD_SIZE } from '../../../lib/game/roster'

/** The actions' words, fetext ids, in their rows' order. */
export enum ActionText {
  StartMission = 50,
  SaveTeam = 51
}

/** Record 12's actions, top to bottom. */
export const ACTIONS: readonly ActionText[] = [ActionText.StartMission, ActionText.SaveTeam]

/** START MISSION's place: the actions live past the eight pigs. */
export const START = SQUAD_SIZE
/** SAVE TEAM's place, which opens SAVE ARMY, record 21. */
export const SAVE = SQUAD_SIZE + 1
/** How many places the light walks round: the pigs and the actions. */
export const PLACES = SQUAD_SIZE + ACTIONS.length
