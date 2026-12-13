// THE SKIRMISH TABLE — BATTLE RESULTS after a survival game that is not the
// campaign: what each column says, the one special award and who WINS
// (`debrief/skirmish-table.md` in the disasm repo, 0x483CC0, worked out once
// before the first frame, 0x483CC0..0x483FEF).
//
// - Per side, over its first five slots: ENEMY GRILLED the kills, FRIENDS
//   FRIED the friends killed, and the total starts as kills less friends
//   (0x483DD0..0x483DF3).
// - VICTORY BONUS: 3 to the outcome's side (0x483E3B), which is the side left
//   with the most health; none after an abort (−2) or with no leader (−1).
// - The best turn (from 1, strictly greater) and the most damage (from 0,
//   strictly greater, in whole points, the 128ths divided toward zero) are
//   each kept with the first side, then the first slot, on a tie
//   (0x483DF9..0x483E2C, 0x483E0C..0x483E16).
// - ONE special award, the first test that holds (0x483E75..0x483FA5), its
//   points added to its side's total.
// - The table's winner is the side with the highest total, or nobody when the
//   top is shared (0x483FAC..0x483FEF) — its own, not the outcome.
//
// **The exe's defect**: three of the award tests ask "is there a best pig" by
// comparing the side with 1 instead of −1 (0x483E75, 0x483F0F, 0x483ED4; the
// −1 test is at 0x483F42), so the second team's pigs never get the first four
// awards. Built as the exe has it; `awardSide` in lib/game/patches.ts is the
// fix, switched off (docs/facts/exe-fixes.md).
//
// Pure: results in, the table out.

import type { BattleResults, ResultPig, SideIndex } from './battleResults'
import { NO_LEADER } from './battleResults'
import type { Patches } from './patches'

/** The awards, by the gtext that names each (`pigmap/gtext.js`, 203..208). */
export enum Award {
  Annihilator = 203,
  TripleRipReaper = 204,
  MasterSadist = 205,
  DoubleDeathDealer = 206,
  Sadism = 207,
  PigOfTheBattle = 208
}

/** What each award adds to its side's total (0x483E84..0x483F6A). */
export const AWARD_POINTS: Readonly<Record<Award, number>> = {
  [Award.Annihilator]: 5,
  [Award.TripleRipReaper]: 3,
  [Award.MasterSadist]: 3,
  [Award.DoubleDeathDealer]: 2,
  [Award.Sadism]: 2,
  [Award.PigOfTheBattle]: 1
}

/** The VICTORY BONUS (0x483E3B). */
export const VICTORY_BONUS = 3

/** MASTER SADIST's and SADISM AWARD!'s thresholds, points of damage dealt,
 * each strictly passed (0x483EE1, 0x483F4F). */
const MASTER_SADIST_OVER = 350
const SADISM_OVER = 175

/** One side's column. */
export interface TableColumn {
  kills: number
  friends: number
  /** The VICTORY BONUS paid to this side, or 0. */
  bonus: number
  /** The special award's points paid to this side, or 0. */
  award: number
  total: number
}

export interface TableAward {
  award: Award
  points: number
  side: SideIndex
  pig: ResultPig['name']
}

export interface SkirmishTable {
  columns: TableColumn[]
  award: TableAward | null
  /** The side with the highest total, or null when the top is shared. */
  winner: SideIndex | null
}

/** Where the best pig of one kind stands. */
interface Best {
  value: number
  side: SideIndex
  slot: number
}

export function skirmishTable(results: BattleResults, patches: Pick<Patches, 'awardSide'>): SkirmishTable {
  const { sides, outcome } = results
  const columns = sides.map((side): TableColumn => {
    const kills = side.pigs.reduce((sum, pig) => sum + pig.kills, 0)
    const friends = side.pigs.reduce((sum, pig) => sum + pig.friends, 0)
    return { kills, friends, bonus: 0, award: 0, total: kills - friends }
  })

  const streak: Best = { value: 1, side: NO_LEADER, slot: 0 }
  const damage: Best = { value: 0, side: NO_LEADER, slot: 0 }
  sides.forEach((side, at) =>
    side.pigs.forEach((pig, slot) => {
      if (pig.bestTurn > streak.value) Object.assign(streak, { value: pig.bestTurn, side: at, slot })
      const dealt = Math.trunc(pig.dealt)
      if (dealt > damage.value) Object.assign(damage, { value: dealt, side: at, slot })
    })
  )

  const bonusColumn = columns[outcome]
  if (bonusColumn) {
    bonusColumn.bonus = VICTORY_BONUS
    bonusColumn.total += VICTORY_BONUS
  }

  // The defect: 1 where −1 was meant, in three of the tests.
  const isBest = (side: SideIndex): boolean => side !== (patches.awardSide ? NO_LEADER : 1)
  const pick = (): [Award, Best] | null => {
    if (isBest(streak.side) && streak.value >= 4) return [Award.Annihilator, streak]
    if (isBest(streak.side) && streak.value === 3) return [Award.TripleRipReaper, streak]
    if (isBest(damage.side) && damage.value > MASTER_SADIST_OVER) return [Award.MasterSadist, damage]
    if (isBest(streak.side) && streak.value === 2) return [Award.DoubleDeathDealer, streak]
    if (damage.side !== NO_LEADER && damage.value > SADISM_OVER) return [Award.Sadism, damage]
    if (damage.side !== NO_LEADER) return [Award.PigOfTheBattle, damage]
    return null
  }
  const picked = pick()
  let award: TableAward | null = null
  if (picked) {
    const [kind, best] = picked
    const points = AWARD_POINTS[kind]
    const pig = sides[best.side].pigs[best.slot]
    award = { award: kind, points, side: best.side, pig: pig.name }
    columns[best.side].award = points
    columns[best.side].total += points
  }

  // The highest total, from −9999, or nobody on a shared top (0x483FB7,
  // 0x483FDA..0x483FDC).
  const top = Math.max(...columns.map((column) => column.total))
  const leaders = columns.filter((column) => column.total === top).length
  const winner = leaders === 1 ? columns.findIndex((column) => column.total === top) : null
  return { columns, award, winner }
}
