// WHAT A BATTLE THAT IS NOT THE CAMPAIGN HANDS ITS RESULTS PAGE: each side's
// name, nation and first five pigs with their tallies, each side's score, and
// the OUTCOME the level runner pushes to the page (`debrief/skirmish-table.md`,
// `debrief/death-match-page.md` in the disasm repo).
//
// The pages read the roster the writeback 0x497930 fills from the battle
// (0x47E508): per slot the best turn `+0x0C`, the damage dealt `+0x10`, the
// enemies killed `+0x18` and the friends killed `+0x19`, and per team the
// score `+0x2A4`. The remake reads them straight off the battle's scoreboard
// (lib/game/scoreboard.ts) and its sides.
//
// The outcome (`[g+0x47C]`):
//
// - the battle ended itself with end code 3 — in a game of human sides only,
//   any side left alone (`turns/game-over-counters.md`): the leading side from
//   0x45F6B0, which in a survival game is the side with strictly the most
//   health on its pigs still in (0x45F1D0, 0x45F26A..0x45F286, summed by
//   0x4991A0), −1 on a tie at the top (0x47E512..0x47E523);
// - any other end code, nobody left (1) or a computer side left alone (2), and
//   the outcome is −1 (0x47E50D, 0x47E531);
// - the pause menu's ABORT: −2 (0x47E643).
//
// A death match ends on its target score with code 1, the emptied game's
// (0x4966EA..0x49672C; lib/game/battle/handover.ts), so its outcome is −1 by
// the second rule: no leader, whoever is ahead on score.
//
// Pure: the battle's sides and tally in, the results out.

import { EndCode } from './endOfGame'
import type { Pig, Player } from './game'
import { isDead } from './health'
import type { ScoreboardTally } from './scoreboard'

/** A side's index in turn order, or one of the two outcomes that name none. */
export type SideIndex = number

/** No side leads: a tie at the top, or an end that was not code 3 (0x47E531). */
export const NO_LEADER: SideIndex = -1
/** The pause menu's ABORT (0x47E643). */
export const ABORTED = -2

/** How many slots of a team the pages read (0x483DC2..0x483E2C). */
export const PAGE_SLOTS = 5

/** How the battle was left: with the code it ended itself with, or on the pause
 * menu's ABORT. */
export type BattleEnd = EndCode | typeof ABORTED

/** One pig's line of the tally (the roster slot's four fields). */
export interface ResultPig {
  name: Pig['name']
  /** Enemies killed, `+0x18`. */
  kills: number
  /** Pigs of its own side killed on its turns, `+0x19`. */
  friends: number
  /** The most enemies killed in one of its turns, `+0x0C`. */
  bestTurn: number
  /** Points of damage dealt to enemies, `+0x10` in 128ths. */
  dealt: number
}

export interface ResultSide {
  name: Player['name']
  nation: Player['nation']
  pigs: ResultPig[]
  /** The score game's score, `team+0x2A4`. */
  score: number
}

export interface BattleResults {
  sides: ResultSide[]
  outcome: SideIndex
}

/** The side with strictly the most, or `NO_LEADER` when the top is shared. */
export function strictLeader(values: readonly number[]): SideIndex {
  const top = Math.max(...values)
  const at = values.indexOf(top)
  return at < 0 || values.indexOf(top, at + 1) >= 0 ? NO_LEADER : at
}

/** The results of a survival game left as `end`. */
export function battleResults(players: readonly Player[], tally: ScoreboardTally, end: BattleEnd): BattleResults {
  const sides = players.map((player, side): ResultSide => ({
    name: player.name,
    nation: player.nation,
    pigs: player.pigs.slice(0, PAGE_SLOTS).map((pig) => ({
      name: pig.name,
      kills: tally.kills(pig.id),
      friends: tally.friends(pig.id),
      bestTurn: tally.bestTurn(pig.id),
      dealt: tally.dealt(pig.id)
    })),
    score: tally.score(side)
  }))
  if (end === ABORTED) return { sides, outcome: ABORTED }
  if (end !== EndCode.Won) return { sides, outcome: NO_LEADER }
  const standing = (player: Player): number =>
    player.pigs.filter((pig) => !isDead(pig)).reduce((sum, pig) => sum + pig.health, 0)
  return { sides, outcome: strictLeader(players.map(standing)) }
}
