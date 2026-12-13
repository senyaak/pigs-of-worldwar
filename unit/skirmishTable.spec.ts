// PHASE 002 (domain) — THE SKIRMISH TABLE after a survival game that is not
// the campaign (lib/game/skirmishTable.ts, issue #639 R1..R3). Pure, no
// Electron. Every number is the exe's: `debrief/skirmish-table.md` in the
// disasm repo, 0x483CC0..0x483FEF.

import { test, expect } from '@playwright/test'

import type { BattleResults, ResultPig, ResultSide } from '../src/lib/game/battleResults'
import { ABORTED, NO_LEADER } from '../src/lib/game/battleResults'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { AWARD_POINTS, Award, skirmishTable } from '../src/lib/game/skirmishTable'

const pig = (name: string, line: Partial<Omit<ResultPig, 'name'>> = {}): ResultPig => ({
  name,
  kills: 0,
  friends: 0,
  bestTurn: 0,
  dealt: 0,
  ...line
})

const side = (name: string, pigs: ResultPig[]): ResultSide => ({ name, nation: 0, pigs, score: 0 })

const results = (sides: ResultSide[], outcome: number): BattleResults => ({ sides, outcome })

test('R1: a column is kills, friends killed, the bonus, the award and their total', { tag: '@nodata' }, () => {
  const table = skirmishTable(
    results(
      [
        side('A', [pig('A1', { kills: 2, friends: 1 }), pig('A2', { kills: 1 })]),
        side('B', [pig('B1', { kills: 1, friends: 2 })])
      ],
      0
    ),
    SHIPPED_PATCHES
  )
  // exe: 0x483DE0..0x483DF3 — kills and friends summed per side, the total
  // starting at kills − friends; 0x483E3B — the outcome's side gets 3.
  expect(table.columns[0]).toMatchObject({ kills: 3, friends: 1, bonus: 3 })
  expect(table.columns[1]).toMatchObject({ kills: 1, friends: 2, bonus: 0 })
  // No pig dealt a point and no best turn past 1: no award (0x483F45).
  expect(table.award).toBeNull()
  expect(table.columns[0].total).toBe(3 - 1 + 3)
  expect(table.columns[1].total).toBe(1 - 2)
})

test('R1: no VICTORY BONUS after an abort or with no leader', { tag: '@nodata' }, () => {
  const sides = [side('A', [pig('A1', { kills: 1 })]), side('B', [pig('B1')])]
  // exe: 0x4840AF..0x4840B7 and 0x483E3B — the outcome −1 (a level tie, or no
  // end code 3) and −2 (the pause menu's abort) pay no side.
  for (const outcome of [NO_LEADER, ABORTED]) {
    const table = skirmishTable(results(sides, outcome), SHIPPED_PATCHES)
    expect(table.columns.map((column) => column.bonus)).toEqual([0, 0])
  }
})

test('R1: only the first five slots of a side are summed', { tag: '@nodata' }, () => {
  // exe: 0x483DC2..0x483E2C — slots j < 5 of each team.
  const six = Array.from({ length: 6 }, (_, at) => pig(`P${at}`, { kills: 1 }))
  const table = skirmishTable(results([side('A', six.slice(0, 5)), side('B', [pig('B1')])], NO_LEADER), SHIPPED_PATCHES)
  expect(table.columns[0].kills).toBe(5)
})

test('R2: the awards by the best turn and the most damage, in the exe’s order', { tag: '@nodata' }, () => {
  // exe: 0x483E75..0x483F6A — the first test that holds: four or more in a
  // turn 203 (5), three 204 (3), over 350 dealt 205 (3), two 206 (2), over 175
  // 207 (2), any point 208 (1). Team 0 holds the pigs, so the defect does not
  // come into it.
  const cases: [Partial<Omit<ResultPig, 'name'>>, Award][] = [
    [{ bestTurn: 4, dealt: 400 }, Award.Annihilator],
    [{ bestTurn: 3, dealt: 400 }, Award.TripleRipReaper],
    [{ bestTurn: 2, dealt: 351 }, Award.MasterSadist],
    [{ bestTurn: 2, dealt: 350 }, Award.DoubleDeathDealer],
    [{ bestTurn: 1, dealt: 176 }, Award.Sadism],
    [{ bestTurn: 1, dealt: 175 }, Award.PigOfTheBattle],
    [{ bestTurn: 0, dealt: 1 }, Award.PigOfTheBattle]
  ]
  for (const [line, award] of cases) {
    const table = skirmishTable(results([side('A', [pig('ACE', line)]), side('B', [pig('B1')])], NO_LEADER), SHIPPED_PATCHES)
    expect(table.award, JSON.stringify(line)).toEqual({ award, points: AWARD_POINTS[award], side: 0, pig: 'ACE' })
    // 0x483F98..0x483FA5 — its points are added to its side's total.
    expect(table.columns[0]).toMatchObject({ award: AWARD_POINTS[award], total: AWARD_POINTS[award] })
  }
  // The points of each award, as the exe pushes them.
  expect(AWARD_POINTS).toEqual({ 203: 5, 204: 3, 205: 3, 206: 2, 207: 2, 208: 1 })
})

test('R2: damage counts in whole points, toward zero, and a tie keeps the first', { tag: '@nodata' }, () => {
  // exe: 0x483E0C..0x483E16 — the 128ths divided signed toward zero; strict >
  // from 0, so 0.9 of a point is no pig of the battle.
  const none = skirmishTable(results([side('A', [pig('A1', { dealt: 0.9 })]), side('B', [pig('B1')])], NO_LEADER), SHIPPED_PATCHES)
  expect(none.award).toBeNull()
  // 0x483E19 — strict >, so the first side, then the first slot, keeps a tie.
  const tie = skirmishTable(
    results([side('A', [pig('A1'), pig('A2', { dealt: 50 })]), side('C', [pig('C1', { dealt: 50 })])], NO_LEADER),
    SHIPPED_PATCHES
  )
  expect(tie.award).toMatchObject({ award: Award.PigOfTheBattle, side: 0, pig: 'A2' })
})

test('R2: the second team never wins the first four awards (the exe’s defect), and the patch lets it', { tag: '@nodata' }, () => {
  // exe: 0x483E75, 0x483F0F and 0x483ED4 compare the best pig's side with 1
  // and skip the streak and MASTER SADIST awards for side 1; the −1 test
  // meant is at 0x483F42.
  const sides = [side('A', [pig('A1', { dealt: 10 })]), side('B', [pig('ACE', { bestTurn: 4, dealt: 500 })])]
  const shipped = skirmishTable(results(sides, NO_LEADER), SHIPPED_PATCHES)
  expect(shipped.award).toEqual({ award: Award.Sadism, points: 2, side: 1, pig: 'ACE' })
  const patched = skirmishTable(results(sides, NO_LEADER), { awardSide: true })
  expect(patched.award).toEqual({ award: Award.Annihilator, points: 5, side: 1, pig: 'ACE' })
  // Sides 0, 2 and 3 are not touched by it.
  const third = skirmishTable(
    results([side('A', [pig('A1')]), side('B', [pig('B1')]), side('C', [pig('ACE', { bestTurn: 3 })])], NO_LEADER),
    SHIPPED_PATCHES
  )
  expect(third.award).toMatchObject({ award: Award.TripleRipReaper, side: 2 })
})

test('R3: the box names the side with the highest total, nobody when it is shared', { tag: '@nodata' }, () => {
  // exe: 0x483FAC..0x483FEF — the highest score[i], from −9999, or −1 when the
  // top is shared; the table's own winner, not the outcome.
  const won = skirmishTable(results([side('A', [pig('A1', { kills: 1 })]), side('B', [pig('B1', { kills: 2 })])], 0), SHIPPED_PATCHES)
  // A: 1 + 3 bonus = 4; B: 2. The outcome's side wins here by its bonus.
  expect(won.winner).toBe(0)
  const shared = skirmishTable(results([side('A', [pig('A1', { kills: 2 })]), side('B', [pig('B1', { kills: 2 })])], NO_LEADER), SHIPPED_PATCHES)
  expect(shared.winner).toBeNull()
  // With a shared top the award still shows (0x4840FC..0x4841C3 draws it on
  // its own test, apart from the winner's at 0x484055).
  const awarded = skirmishTable(
    results([side('A', [pig('A1', { kills: 2 })]), side('B', [pig('B1', { kills: 1, dealt: 20 })])], NO_LEADER),
    SHIPPED_PATCHES
  )
  expect(awarded.winner).toBeNull()
  expect(awarded.award).toMatchObject({ award: Award.PigOfTheBattle, side: 1, pig: 'B1' })
})
