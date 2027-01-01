// START MISSION — where the squad screen's first action goes.
//
// Every rule here is the exe's (`frontend/cheat-mission-select.md` and
// `frontend/confirm-box.md` in the disasm repo): record 12's action 15 backs
// the team up (0x42C106) and goes on to the campaign's NEXT mission, the one
// the position byte names — there is no screen between missions and no replay
// of a finished one. Position 0 asks PLAY TRAINING MISSION?, record 39, first
// (0x42C10E); anywhere else it goes to record 22, the launch. A team named
// NAUGHTY PIGS gets CHEAT LEVEL SELECT, record 44, instead of either: the
// arm swaps its parameter to 44 after the position test, so the flag wins
// (0x42C11D, lib/game/cheatLevelSelect.ts).
//
// Pure: a save and the cheat's flag in, a destination out.

import type { SaveGame } from './save'

/** The three records START MISSION can open. */
export enum StartGoes {
  /** Record 22: the launch of the mission the position names. */
  Launch,
  /** Record 39, PLAY TRAINING MISSION?, at position 0. */
  AskTraining,
  /** Record 44, CHEAT LEVEL SELECT, for a team named NAUGHTY PIGS. */
  Cheat
}

/** Where START MISSION goes from `save`, `naughty` being the flag the team's
 * name raised on entering the squad (`isNaughtyPigs`). */
export function startMissionGoes(save: Pick<SaveGame, 'position'>, naughty: boolean): StartGoes {
  if (naughty) return StartGoes.Cheat
  if (save.position === 0) return StartGoes.AskTraining
  return StartGoes.Launch
}
