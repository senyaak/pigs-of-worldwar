// MARDY PIGS — the team name that makes the team Team Lard.
//
// Every rule here is the exe's (`frontend/mardy-pigs.md` in the disasm repo):
//
// - **The way in is the team's NAME.** The team-name compare 0x42B1F0 tests
//   fetext 749, MARDY PIGS, after NAUGHTY PIGS (`push 0x2ED` at 0x42B268): a
//   plain `strcmp`, exact letters and the one space. It runs on the squad's
//   entry (record 12's enter action, 0x42CEAD), which is where the
//   campaign's typed name is first acted on, and on the name entry's accept
//   over a multi-player PLAYER screen (0x42B190).
// - **Once**: a team whose nation is already 6 is skipped (0x42B2AF).
// - **Otherwise `Team::Create(6)`** (0x42B2C4 → 0x482660) remakes the team:
//   the name fetext 226, TEAM LARD (0x482668..0x4826A2); the nation 6
//   (0x4826A6); eight pigs made anew, each a Grunt with no record, rolled out
//   of Team Lard's twenty rows (0x4826B2..0x4826CF, lib/game/nameRoll.ts);
//   the campaign back to boot camp, no points, no career chosen, no drafts
//   (0x4826D3..0x4826F2); and the whole campaign's enemies drawn again
//   (0x4826F6), which with nation 6 take all six nations
//   (0x482976..0x482988, lib/game/enemies.ts).
// - **On a multi-player PLAYER screen** the same remake turns the side into
//   Team Lard on the spot, its classes lost to Grunts (0x4826C2 over
//   0x450B20's), its hand-typed names too; the nation the screen keeps for the
//   side is not written (lib/game/multiPlayerSetup.ts, `picked`).
//
// Pure: a campaign or the sides, the words and a roll in; the same out.

import { drawEnemies } from './enemies'
import { LARD_NAME_TEXT, rollTeam } from './nameRoll'
import type { NameRow } from './nameRoll'
import { LARD } from './nations'
import type { Random } from './random'
import { newGame } from './save'
import type { SaveGame } from './save'
import type { Pig } from './roster'
import { NEW_PIG } from './multiPlayerSetup'
import type { SetUpPig, SetUpSide, SideNumber } from './multiPlayerSetup'
import { freshRotations } from './voiceRotations'

/** fetext 749, MARDY PIGS — the second name 0x42B1F0 compares the team's
 * with (`push 0x2ED` at 0x42B268). */
export const MARDY_PIGS_TEXT = 749

/** fetext 226, TEAM LARD — `Team::Create`'s name, `0xA6 + 10·6`
 * (0x48266D). */
export const LARD_TEAM_TEXT = 0xa6 + 10 * LARD

/** The class `Team::Create` gives every pig: 0, GRUNT (0x4826C2). */
const GRUNT = 0

/** The strings the remake reads, the frontend's. */
export interface LardWords {
  /** fetext `MARDY_PIGS_TEXT`. */
  mardy: SaveGame['name']
  /** fetext `LARD_TEAM_TEXT`. */
  team: SaveGame['name']
  /** A row's name, fetext `LARD_NAME_TEXT + row.name` (0x482604..0x482636). */
  nameOf: (row: NameRow) => Pig['name']
}

/** The fetext number of a row's name. */
export const lardNameText = (row: NameRow): number => LARD_NAME_TEXT + row.name

/** Whether the compare matches: exact letters, the one space; an empty string,
 * the words not yet read, matches nothing (0x42B273..0x42B2A7). */
export const isMardyPigs = (team: SaveGame['name'], mardy: SaveGame['name']): boolean =>
  mardy !== '' && team === mardy

/**
 * The compare over a campaign: a team named MARDY PIGS whose nation is not
 * yet 6 becomes Team Lard, a new team at boot camp; any other campaign comes
 * back as it was, the same object.
 *
 * The squad's eight are rolled over the identities the old team's slots held
 * (lib/game/nameRoll.ts, `rollTeam`), then the enemies, the routine's own
 * order (0x4826BD, 0x4826F6). What the remake keeps beside the exe's record —
 * the training ground's flag — is the old team's and goes with it, as on any
 * new team (`newGame`).
 */
export function mardyCampaign(save: SaveGame, words: LardWords, random: Random, now: SaveGame['savedAt']): SaveGame {
  if (!isMardyPigs(save.name, words.mardy) || save.nation === LARD) return save
  const squad: Pig[] = rollTeam(
    LARD,
    save.squad.map((pig) => pig.identity),
    random
  ).map((row) => ({
    name: words.nameOf(row),
    identity: row.identity,
    face: row.face,
    origin: row.nation,
    rank: GRUNT,
    missions: 0,
    score: 0,
    fell: -1,
    // `Pig::Init(0)` zeroes them and writes −1 into the order of death
    // (0x482216..0x48224C), and the slot is written 2 (0x4826C5).
    deathOrder: -1,
    rotations: freshRotations(),
    lossMark: false
  }))
  return newGame(words.team, LARD, squad, now, drawEnemies(LARD, random))
}

/**
 * The compare over side `at` of a multi-player game, after its team name was
 * typed: MARDY PIGS on a side not yet Lard makes it TEAM LARD, all eight pigs
 * rolled anew as Grunts; the slots' hand-typed marks and the nation the screen
 * keeps for the side stay as they were. Anything else: the sides unchanged.
 */
export function mardySide(sides: readonly SetUpSide[], at: SideNumber, words: LardWords, random: Random): SetUpSide[] {
  const side = sides[at]
  if (!isMardyPigs(side.name, words.mardy) || side.nation === LARD) return [...sides]
  const pigs: SetUpPig[] = rollTeam(
    LARD,
    side.pigs.map((pig) => pig.identity),
    random
  ).map((row) => ({ name: words.nameOf(row), identity: row.identity, face: row.face, origin: row.nation, rank: GRUNT, ...NEW_PIG }))
  return sides.map((one, index) => (index === at ? { ...side, nation: LARD, name: words.team, pigs } : one))
}
