// PHASE 001 (menus) — NAUGHTY PIGS's 99 PROMOTION POINTS (#892): which ways to
// the squad screen compare the team's name, and what the compare leaves
// (src/lib/game/squadEntry.ts). MARDY PIGS's own half is unit/mardyPigs.spec.ts,
// the lap tests' unit/campaignLap.spec.ts.
//
// `[exe]` `frontend/mardy-pigs.md` in the disasm repo, § The compare and § Who
// runs it: the compare 0x42B1F0, its three callers 0x42CEAD, 0x42B190 and
// 0x4270E3.

import { expect, test } from '@playwright/test'

import { SECOND_LAP } from '../src/lib/game/missionStep'
import { LARD } from '../src/lib/game/nations'
import { promote } from '../src/lib/game/promotion'
import { createPromotionHint } from '../src/lib/game/promotionHint'
import { seeded } from '../src/lib/game/random'
import { newSquad } from '../src/lib/game/roster'
import { newGame } from '../src/lib/game/save'
import type { SaveGame } from '../src/lib/game/save'
import { enterSquad, SquadEntry } from '../src/lib/game/squadEntry'
import type { NaughtyFlag, SquadEntered, SquadWords } from '../src/lib/game/squadEntry'

const NAUGHTY = 'NAUGHTY PIGS'
const WORDS: SquadWords = {
  naughty: NAUGHTY,
  mardy: 'MARDY PIGS',
  prying: 'PRYING PIGS',
  team: 'TEAM LARD',
  nameOf: () => 'IZZY'
}
const NOW = '2026-12-23T00:00:00.000Z'

const team = (name: SaveGame['name'], tokens: SaveGame['tokens']): SaveGame => ({
  ...newGame(name, 0, newSquad(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], [0, 1, 2, 3, 4, 5, 6, 7], 0), NOW),
  position: 3,
  tokens
})

const enter = (save: SaveGame, entry: SquadEntry, flag: NaughtyFlag = false): SquadEntered =>
  enterSquad(save, flag, entry, WORDS, seeded(1), NOW)

// exe: 0x42CEAD — record 12's enter action, which every navigation onto it
// runs, forward (0x42DDD0) and back (0x42DBB2), the front end's mode 1 after a
// battle too (0x426FDE); 0x42B190 — a pig's name accepted.
const COMPARES = [
  { how: 'a navigation', entry: SquadEntry.Navigated },
  { how: 'the front end after a battle', entry: SquadEntry.AfterBattle },
  { how: "a pig's new name accepted", entry: SquadEntry.PigNamed }
] as const

for (const { how, entry } of COMPARES) {
  test(`#892 R1 ${how}: NAUGHTY PIGS stands on 99 points, however many it had`, { tag: '@nodata' }, () => {
    // exe: 0x42B24D — a plain store of 99, so more than 99 comes down to it.
    for (const had of [0, 12, 98, 99, 104]) {
      const before = team(NAUGHTY, had)
      expect(enter(before, entry)).toEqual({ save: { ...before, tokens: 99 }, naughty: true, sergeant: false })
    }
  })

  test(`#892 R1 ${how}: points spent are 99 again`, { tag: '@nodata' }, () => {
    const entered = enter(team(NAUGHTY, 0), entry).save
    // A GRUNT's step into class 1 costs one (unit/ranks.spec.ts).
    const spent = promote(entered, 0, 1)
    expect(spent?.tokens).toBe(98)
    // exe: 0x42B24D, "every time": the store has no test before it but the name's.
    if (spent) expect(enter(spent, entry, true).save.tokens).toBe(99)
  })

  test(`#892 ${how}: any other name keeps its points, and the flag comes down`, { tag: '@nodata' }, () => {
    // exe: 0x42B21B..0x42B246 — a byte compare to the closing 0: the case, the
    // one space and the length count. exe: 0x42B202 — the flag cleared first.
    for (const name of ['TEST', 'NAUGHTY PIG', 'NAUGHTY PIGSS', 'NAUGHTY  PIGS', 'Naughty Pigs', ' NAUGHTY PIGS', '']) {
      const before = team(name, 7)
      expect(enter(before, entry, true)).toEqual({ save: before, naughty: false, sergeant: false })
    }
  })
}

test('#892 an overlay closing onto the squad compares nothing: points spent stay spent', { tag: '@nodata' }, () => {
  // exe: 0x42DBAA..0x42DBAD — the back routine skips the enter action of a
  // record with an overlay over it: the pig menu, CAREER PATH, a RENAME given up.
  const spent = team(NAUGHTY, 98)
  expect(enter(spent, SquadEntry.OverlayClosed, true)).toEqual({ save: spent, naughty: true, sergeant: false })
})

test('#892 a NAUGHTY PIGS team gone round has its 99 before it is MARDY PIGS', { tag: '@nodata' }, () => {
  // The lap leaves the points at 0 (exe: 0x450A52), and the front end compares
  // the name (0x426FDE) before the lap test writes the new one (0x427037..0x42708F).
  const round: SaveGame = { ...team(NAUGHTY, 0), position: 1, lap: SECOND_LAP }
  const entered = enter(round, SquadEntry.AfterBattle)
  expect(entered.save).toEqual({ ...round, tokens: 99, name: 'MARDY PIGS', nation: LARD })
  expect(entered.sergeant).toBe(true)
  // …and nothing compares the new name, so the flag stays up (exe: 0x4270A6 goes
  // past 0x4270E3 on lap 1): the sergeant gives no promotion hint (0x42CCC0).
  expect(entered.naughty).toBe(true)
  const { ask } = createPromotionHint({ stopMusic: () => {}, speechOn: () => false, say: () => {}, stopAmbient: () => {} })
  const { careerChosen, tokens: points, position } = entered.save
  expect(ask({ naughty: entered.naughty, careerChosen, points, award: 0, position })).toBe(false)
  // The next navigation compares MARDY PIGS: the flag is down, the points kept.
  const next = enter(entered.save, SquadEntry.Navigated, entered.naughty)
  expect(next).toEqual({ save: entered.save, naughty: false, sergeant: false })
})
