// PHASE 001 (domain) — #1396: MULTI-PLAYER's screens after the campaign's stop,
// with no side in play (lib/game/campaignStop.ts), and the load that ends the
// program there (ui/stoppedLoad.ts). Every value asserted is the exe's, cited
// beside it: `army/campaign-lap.md` § 7 in the disasm repo.

import { test, expect } from '@playwright/test'

import { NextGoes, nextPlayerGoes, stoppedSides, STOPPED_SIDES, withoutPoints } from '../src/lib/game/campaignStop'
import { LOAD_NO_SIDE } from '../src/lib/game/exeFault'
import { LOAD_BAR } from '../src/lib/game/loadPage'
import { CAMPAIGN_LENGTH } from '../src/lib/game/missions'
import { changeTeam, newSides, openSide, renameSetUpPig, stepRank } from '../src/lib/game/multiPlayerSetup'
import type { SetUpSide } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { sideBadge } from '../src/lib/game/sideRows'
import { seeded } from '../src/lib/game/random'
import { FIELDED, fall, newSquad, standing } from '../src/lib/game/roster'
import { finishMission, newGame, type SaveGame } from '../src/lib/game/save'
import type { Team } from '../src/lib/game/teams'
import { faultLine } from '../src/renderer/src/ui/battle/exeFault'
import { loadWithNoSide } from '../src/renderer/src/ui/stoppedLoad'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const AT = '2026-12-29T00:00:00.000Z'
const NATION = 2

/** A game of two sides whose PLAYER screens have both been seen. */
const lastSetUp = (): SetUpSide[] =>
  openSide(openSide(newSides([SlotState.Player, SlotState.Cpu], TEAMS, seeded(1)), 0, TEAMS, seeded(2)), 1, TEAMS, seeded(4))

/** Six nations of nine pigs each, named for the nation and the row. */
const TEAMS: Team[] = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
}))

/** FINAL first won with pigs 0, 1, 2 and 3 down, in that order. */
function stoppedCampaign(): SaveGame {
  const squad = newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], NATION).map((pig, slot) => ({
    ...pig,
    rank: 4 + slot,
    missions: 20 + slot,
    score: 30 + slot
  }))
  for (const slot of [0, 1, 2, 3]) fall(squad, slot)
  const save = { ...newGame('TROTTERS', NATION, squad, AT), position: CAMPAIGN_LENGTH - 1, drafts: 6 }
  return finishMission(save, squad, 60, AT, seeded(1))
}

test('#1396 R2 the army the campaign stops with has its lost pigs\' slots empty and no draft', { tag: '@nodata' }, () => {
  const after = stoppedCampaign()
  expect(after.position).toBe(CAMPAIGN_LENGTH)
  // exe: 0x4509EE..0x4509F5 — of four holes the last two to fall get up; the
  // fill 0x4828A0 is called on mode 1 alone (0x426A16, 0x426FB1), and the stop
  // is mode 2 (0x427100..0x42721D).
  expect(after.squad.map(standing)).toEqual([false, false, true, true, true, true, true, true])
  expect(after.squad.map((pig) => pig.name)).toEqual(NAMES)
  expect(after.drafts).toBe(6)
})

test('#1396 R2 with no PLAYER screen seen the army is dealt anew', { tag: '@nodata' }, () => {
  const sides = stoppedSides(stoppedCampaign(), [])
  const [army] = openSide(sides, 0, TEAMS, seeded(3))
  // exe: 0x42D130..0x42D188 — the eight classes from 0x4D2A30.
  expect(army.pigs.map((pig) => pig.rank)).toEqual([4, 1, 8, 5, 0, 4, 4, 4])
  // exe: 0x42D19C..0x42D216 — a random nation, its name, new names for 0..4.
  expect(army.name).toBe(`TEAM ${army.nation}`)
  for (const pig of army.pigs.slice(0, 5)) expect(pig.name).toMatch(new RegExp(`^N${army.nation}P\\d$`))
  expect(army.pigs.slice(5).map((pig) => pig.name)).toEqual(NAMES.slice(5))
  // exe: neither writer touches the slot's byte +0 (0x450B20, 0x482520).
  expect(army.pigs.map((pig) => pig.here)).toEqual([false, false, true, true, true, true, true, true])
})

test('#1396 R2 a PLAYER screen seen before leaves the army as the campaign left it', { tag: '@nodata' }, () => {
  const save = stoppedCampaign()
  const last = lastSetUp()
  const sides = openSide(stoppedSides(save, last), 0, TEAMS, seeded(3))
  // exe: 0x42D13F, 0x42D20F — both marks set, the two writes are passed over.
  expect([sides[0].name, sides[0].nation]).toEqual(['TROTTERS', NATION])
  // exe: 0x428A0B on — the board's two counts are the pig's own +8 and +0xA.
  const shown = ({ name, rank, missions, score }: SaveGame['squad'][number]) => ({ name, rank, missions, score })
  expect(sides[0].pigs).toMatchObject(save.squad.map(shown))
  // exe: table 0x4D29F8 (0x41D585..0x41D5A2) — the SABOTEUR's, the ENGINEER's
  // and the SCOUT's pictures, the first two on classes CHANGE RANKS never gives.
  const standingPigs = sides[0].pigs.slice(0, FIELDED).filter((pig) => pig.here)
  expect(standingPigs.map((pig) => pig.rank)).toEqual([6, 7, 8])
  expect(standingPigs.map((pig) => sideBadge(pig.rank))).toEqual(['sappr', 'sappr', 'snipr'])
  // exe: 0x42B914..0x42B92F — CHANGE TEAM passes over every nation kept, the
  // last game's second side's too.
  const kept = last.map((side) => side.picked)
  let expected = (kept[0] + 1) % 6
  while (kept.includes(expected)) expected = (expected + 1) % 6
  expect(changeTeam(sides, 0, TEAMS, seeded(5))[0].nation).toBe(expected)
})

test('#1396 R2 LEFT on a class CHANGE RANKS does not offer gives GRUNT', { tag: '@nodata' }, () => {
  const sides = openSide(stoppedSides(stoppedCampaign(), lastSetUp()), 0, TEAMS, seeded(3))
  expect(sides[0].pigs[2].rank).toBe(6)
  // exe: 0x42B807..0x42B827 — the search of the six runs out at place 6, and one
  // less is the last, GRUNT.
  expect(stepRank(sides, 0, 2, -1)[0].pigs[2].rank).toBe(0)
  // [gap] RIGHT reads past the exe's list, at place 7: the remake gives the
  // list's first, COMMANDO.
  expect(stepRank(sides, 0, 2, 1)[0].pigs[2].rank).toBe(4)
})

test('#1396 R2 a pig named by hand after the stop is named anew by CHANGE TEAM, unless its slot was marked before', { tag: '@nodata' }, () => {
  // exe: 0x42B120..0x42B126 — no mark with one side in play or none.
  const last = renameSetUpPig(lastSetUp(), 0, 3, 'MINE', 2)
  let sides = openSide(stoppedSides(stoppedCampaign(), last), 0, TEAMS, seeded(3))
  sides = renameSetUpPig(sides, 0, 2, 'TYPED', STOPPED_SIDES)
  expect(sides[0].pigs[2].name).toBe('TYPED')
  const [army] = changeTeam(sides, 0, TEAMS, seeded(5))
  expect(TEAMS[army.nation].pigNames).toContain(army.pigs[2].name)
  // The mark the last set-up left holds: the campaign's own pig keeps its name.
  expect(army.pigs[3].name).toBe(NAMES[3])
})

test('#1396 R2 the promotion points become 0, and the one side reads START GAME', { tag: '@nodata' }, () => {
  const save = stoppedCampaign()
  expect(save.tokens).toBe(60)
  // exe: 0x42D23E.
  expect(withoutPoints(save)).toEqual({ ...save, tokens: 0 })
  // exe: 0x42BF4F..0x42BF64 — side 1 is not below the count 0.
  expect(nextPlayerGoes(0, STOPPED_SIDES)).toBe(NextGoes.Fault)
  expect(nextPlayerGoes(0, 2)).toBe(NextGoes.Side)
  expect(nextPlayerGoes(1, 2)).toBe(NextGoes.Battle)
})

test('#1396 R3 the load makes 15 of the bar\'s 17 steps, each on the screen, and then the program ends', { tag: '@nodata' }, async () => {
  const did: string[] = []
  const quit = new Promise<void>((resolve) => {
    void loadWithNoSide(
      () => did.push('stage'),
      async () => void did.push('painted'),
      {
        log: (line) => did.push(line),
        quit: () => {
          did.push('quit')
          resolve()
        }
      }
    )
  })
  await quit
  // exe: 0x45CF90's calls before the dashboard 0x485E18, where 0x45F26A faults;
  // the two left of the 17 are 0x485E61 and 0x485EBB.
  expect(LOAD_BAR.steps - did.filter((one) => one === 'stage').length).toBe(2)
  const line = faultLine(LOAD_NO_SIDE, 'on the loading page')
  expect(did).toEqual([...Array.from({ length: 15 }, () => ['painted', 'stage']).flat(), 'painted', line, 'quit'])
  for (const word of ['0x45F26A', '#1396', 'docs/facts/exe-fixes.md']) expect(line).toContain(word)
  // The session log takes a line of 512 characters at most (src/main/ipc.ts).
  expect(line.length).toBeLessThan(512)
})
