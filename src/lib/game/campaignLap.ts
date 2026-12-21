// THE FRONT END'S LAP TESTS — what the squad's entry after a mission does to a
// team that has gone round the campaign (`army/campaign-lap.md` § 2).
//
// After a battle of one player comes back to the front end — a won mission, an
// EDIT SQUAD — and after the PRYING PIGS show, the host opens the front end in
// mode 1 (0x47E823..0x47E82E, 0x47E894..0x47E89B), whose arm
// (0x426F9A..0x4270FB) ends with two tests of the lap byte (lib/game/missionStep.ts):
//
// - **lap 1, and the team not yet nation 6** (0x427037..0x427044):
//   `Team::SetNation(6)` (0x427048), the team's name becomes fetext 749
//   MARDY PIGS (0x42704D..0x42708F) and the sergeant says section 21's line
//   7, `SGEN2207.wav` (0x427067..0x427097), which only plays with SPEECH on
//   (0x43B856). The `≠ 6` test makes it once.
// - **lap 2** (0x4270A2): the name becomes fetext 751 PRYING PIGS
//   (0x4270A8..0x4270E1), on every entry; the name compare that follows
//   (0x4270E3) raises the PRYING PIGS flag (lib/game/pryingPigs.ts).
//
// `SetNation` writes the team's `+0x28E` and every slot's `+7`, which nothing
// on the player's side reads (§ 3): the pigs wear Team Lard's skin through the
// team, and each keeps its identity, its face and its origin, so its voice and
// its tongue. A LOAD goes to the squad without this arm.
//
// Pure: a campaign and the words in, the campaign and whether he speaks out.

import { LARD } from './nations'
import { LAPS_DONE, SECOND_LAP } from './missionStep'
import type { SaveGame } from './save'

/** The sergeant's section and line at 0x427097: `0x43B850(21, 7, −1, …)`. */
export const MARDY_SARGE = { section: 21, line: 7 } as const

/** The names the two tests write, the frontend's strings. */
export interface LapWords {
  /** fetext 749, MARDY PIGS (`push 0x2ED`, 0x427053; lib/game/mardyPigs.ts). */
  mardy: SaveGame['name']
  /** fetext 751, PRYING PIGS (`push 0x2EF`, 0x4270AE; lib/game/pryingPigs.ts). */
  prying: SaveGame['name']
}

/** What the arm leaves: the campaign, and whether the sergeant's line is
 * asked for. */
export interface LapEntry {
  save: SaveGame
  sergeant: boolean
}

/** The two lap tests on the campaign the squad is entered on. */
export function lapEntry(save: SaveGame, words: LapWords): LapEntry {
  if (save.lap === SECOND_LAP && save.nation !== LARD) {
    return { save: { ...save, nation: LARD, name: words.mardy }, sergeant: true }
  }
  if (save.lap === LAPS_DONE) return { save: { ...save, name: words.prying }, sergeant: false }
  return { save, sergeant: false }
}
