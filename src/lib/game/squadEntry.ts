// THE SQUAD'S ENTRY — what coming to the squad screen, record 12, does to the
// campaign before the screen stands: the team-name compare 0x42B1F0, and after
// a battle the front end's lap tests over it.
//
// Every rule here is the exe's (`frontend/mardy-pigs.md` § Who runs it, in the
// disasm repo):
//
// - **Every navigation to the squad runs the compare** (record 12's enter
//   action, 0x42CEAD): a new team's name accepted, LOAD GAME, SAVE ARMY, a NO,
//   and the back routine onto it from a record that is no overlay (0x42DBB2).
//   The compare sets a NAUGHTY PIGS team's points to 99 and raises the level
//   select's flag (0x42B24D, 0x42B253), and makes a MARDY PIGS team Team Lard.
//   It clears the flag first, whatever the name (0x42B202).
// - **An overlay closing onto the squad runs nothing** (0x42DBAA skips the
//   enter action while the squad has an overlay over it): the pig menu, CAREER
//   PATH, and a RENAME given up. A RENAME accepted runs the compare on its own,
//   on the TEAM's name (0x42B190).
// - **After a battle the compare comes first and the lap tests after it**
//   (0x426FDE, then 0x427037..0x4270E1), so a NAUGHTY PIGS team that has gone
//   round the campaign has its 99 and its flag, and is MARDY PIGS on top of
//   them: only lap 2's test runs the compare again, on its new name (0x4270E3).
//
// Pure: a campaign, how the squad is come to, the words; the campaign and the
// flag out.

import { lapEntry } from './campaignLap'
import type { LapEntry, LapWords } from './campaignLap'
import { isNaughtyPigs, naughtyPoints } from './cheatLevelSelect'
import { mardyCampaign } from './mardyPigs'
import type { LardWords } from './mardyPigs'
import { LAPS_DONE } from './missionStep'
import type { Random } from './random'
import type { SaveGame } from './save'

/** How the squad screen is come to. */
export enum SquadEntry {
  /** A navigation into record 12, forward or back (0x42DDD0, 0x42DBB2). */
  Navigated,
  /** The front end opened on it after a battle (0x426F9A..0x4270FB). */
  AfterBattle,
  /** A pig's new name accepted, its overlay closing (0x42B18B, 0x42B190). */
  PigNamed,
  /** Any other overlay closing back onto it (0x42DBAA). */
  OverlayClosed
}

/** The level select's flag, `[0x51AB9C]`. */
export type NaughtyFlag = boolean

/** The strings the compare and the lap tests read, the frontend's. */
export interface SquadWords extends LardWords, LapWords {
  /** fetext 747, NAUGHTY PIGS (`push 0x2EB` at 0x42B1FD). */
  naughty: SaveGame['name']
}

/** The squad as its entry leaves it. */
export interface SquadEntered {
  save: SaveGame
  naughty: NaughtyFlag
  /** Whether the lap tests ask for the sergeant's line. */
  sergeant: LapEntry['sergeant']
}

/** The campaign and the flag after the squad is come to by `entry`; `naughty`
 * is the flag as it stood. */
export function enterSquad(
  before: SaveGame,
  naughty: NaughtyFlag,
  entry: SquadEntry,
  words: SquadWords,
  random: Random,
  now: SaveGame['savedAt']
): SquadEntered {
  const compare = (save: SaveGame, sergeant: LapEntry['sergeant']): SquadEntered => ({
    // The names are three, so at most one arm answers.
    save: mardyCampaign(naughtyPoints(save, words.naughty), words, random, now),
    naughty: isNaughtyPigs(save.name, words.naughty),
    sergeant
  })
  if (entry === SquadEntry.OverlayClosed) return { save: before, naughty, sergeant: false }
  const compared = compare(before, false)
  if (entry !== SquadEntry.AfterBattle) return compared
  const lap = lapEntry(compared.save, words)
  return compared.save.lap === LAPS_DONE ? compare(lap.save, lap.sergeant) : { ...compared, ...lap }
}
