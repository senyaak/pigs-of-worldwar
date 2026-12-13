// THE DEATH MATCH PAGE — BATTLE RESULTS after a death match: each team by
// name with its score, and who WINS (`debrief/death-match-page.md` in the
// disasm repo, 0x484F70).
//
// - The score is the team's `+0x2A4`, the score game's `[side+0x100]` the
//   writeback copies over: +2 to the acting side for each enemy killed on its
//   turn, −1 to a side for each of its own pigs dead, never below 0
//   (0x499240; 0x467DFF..0x467E5B; lib/game/scoreboard.ts).
// - The leader is the side with the highest score, the first in side order
//   on a tie (strict `>` against −1, 0x485032..0x48503A).
// - The box names it with WINS!! only when the outcome is a side: not after
//   an abort (−2) or with no leader (−1) (0x485122). The name is the page's
//   own leader by score, which need not be the outcome's side.
//
// Pure: results in, the page out.

import type { BattleResults, ResultSide, SideIndex } from './battleResults'
import { ABORTED, NO_LEADER } from './battleResults'

export interface DeathMatchRow {
  name: ResultSide['name']
  score: ResultSide['score']
}

export interface DeathMatchPage {
  rows: DeathMatchRow[]
  /** The side the box names, or null when it shows nobody. */
  winner: SideIndex | null
}

export function deathMatchPage(results: BattleResults): DeathMatchPage {
  const rows = results.sides.map((side) => ({ name: side.name, score: side.score }))
  let leader: SideIndex = NO_LEADER
  let best = -1
  rows.forEach((row, side) => {
    if (row.score > best) {
      best = row.score
      leader = side
    }
  })
  const shown = results.outcome !== NO_LEADER && results.outcome !== ABORTED && leader !== NO_LEADER
  return { rows, winner: shown ? leader : null }
}
