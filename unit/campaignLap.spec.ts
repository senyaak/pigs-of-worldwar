// PHASE 002 (domain) — #706: the campaign after FINAL. Winning it the first
// time with two or fewer fallen takes the team round as MARDY PIGS against its
// former nation; winning it again names it PRYING PIGS; three or more fallen
// stop the campaign. Pure, no Electron, no installation.
//
// `[exe]` `army/campaign-lap.md` in the disasm repo: § 1 `Team::EndOfMission`
// (0x450970..0x450AA7), § 2 the front end's lap tests (0x426F9A..0x4270FB),
// § 4 the lap's enemies (0x484F2E), § 5 PRYING PIGS, § 6 the stop. The films
// the bytes pick are unit/films.spec.ts; FINAL's army on the lap is
// unit/finalArmy.spec.ts; the computer's aim and air strikes on the lap are
// unit/grunt.spec.ts.

import { test, expect } from '@playwright/test'
import { seeded } from '../src/lib/game/random'

import { lapEntry, MARDY_SARGE } from '../src/lib/game/campaignLap'
import { filmsAfterWin } from '../src/lib/game/films'
import { Film } from '../src/lib/game/filmNames'
import { GRUNT } from '../src/lib/game/game'
import { CAMPAIGN_LENGTH } from '../src/lib/game/missions'
import { endFallen, FIRST_LAP, LAPS_DONE, SECOND_LAP } from '../src/lib/game/missionStep'
import { LARD } from '../src/lib/game/nations'
import { PryingEvent, pryingFlag, CAMPAIGN_SIDES, PRYING_FLAG_AT_START } from '../src/lib/game/pryingPigs'
import { fall, fallenCount, newSquad, writeBack, type Pig } from '../src/lib/game/roster'
import { finishMission, newGame, nextMap, type SaveGame } from '../src/lib/game/save'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
const WORDS = { mardy: 'MARDY PIGS', prying: 'PRYING PIGS' }
const AT = '2026-12-21T00:00:00.000Z'
/** The player's nation on the first lap: American (lib/game/nations.ts). */
const FORMER = 2
/** FINAL's position, the last of the 26. */
const FINAL = CAMPAIGN_LENGTH - 1

/** A veteran squad: ranks, missions and scores of its own, so a wrap that
 * keeps or clears them shows. */
const veterans = (): Pig[] =>
  newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], FORMER).map((pig, slot) => ({
    ...pig,
    rank: 4 + slot,
    missions: 20 + slot,
    score: 100 * slot
  }))

/** A campaign standing at FINAL on `lap`, with points in hand. */
const atFinal = (squad: Pig[], lap = FIRST_LAP, nation = FORMER): SaveGame => ({
  ...newGame('TROTTERS', nation, squad, AT),
  position: FINAL,
  lap,
  tokens: 37
})

test('#706 R1 FINAL first won with two down: lap 1, position 1, every pig a Grunt, the points 0', { tag: '@nodata' }, () => {
  const squad = veterans()
  fall(squad, 0)
  fall(squad, 1)
  const after = finishMission(atFinal(squad), squad, 60, AT, seeded(1))
  // exe: 0x450A23 (position 26), 0x450A2E (≤ 2 fallen), then
  // 0x450A35..0x450A56: the lap byte 1, position 1, every slot's class +1 = 0
  // and the points, the word +0x50, 0 (army/campaign-lap.md § 1).
  expect([after.position, after.lap, after.tokens]).toEqual([1, SECOND_LAP, 0])
  expect(after.squad.every((pig) => pig.rank === GRUNT)).toBe(true)
  // exe: the lap starts at ESTU, position 1: no boot camp (§ What the player sees, 2).
  expect(nextMap(after)).toBe('ESTU')
})

test('#706 R1 the round keeps every pig\'s name, identity, face, origin, missions and score', { tag: '@nodata' }, () => {
  const squad = veterans()
  const after = finishMission(atFinal(squad), squad, 60, AT, seeded(1))
  // exe: the wrap writes only each slot's class +1 and +7, the points and
  // +0x29E (0x450A35..0x450A56); each pig's identity +2, language +3, name
  // +0x30, missions +8 and score +0xA stay (army/campaign-lap.md § 1).
  const kept = ({ name, identity, face, origin, missions, score }: Pig) => ({ name, identity, face, origin, missions, score })
  expect(after.squad.map(kept)).toEqual(squad.map(kept))
})

test('#706 R1 the squad\'s entry after the round: MARDY PIGS, Team Lard, the sergeant once', { tag: '@nodata' }, () => {
  const squad = veterans()
  const round = finishMission(atFinal(squad), squad, 60, AT, seeded(1))
  const entered = lapEntry(round, WORDS)
  // exe: lap 1 and the team not nation 6 (0x427037..0x427044):
  // Team::SetNation(6) (0x427048), the name fetext 749 (0x42704D..0x42708F),
  // and section 21's line 7, SGEN2207 (0x427097).
  expect([entered.save.name, entered.save.nation, entered.sergeant]).toEqual(['MARDY PIGS', LARD, true])
  expect(MARDY_SARGE).toEqual({ section: 21, line: 7 })
  // The pigs are the same pigs (§ 3: SetNation's slot byte +7 has no reader on
  // the player's side).
  expect(entered.save.squad).toEqual(round.squad)
  // exe: the `≠ 6` test makes it once: the next entry changes nothing.
  const again = lapEntry(entered.save, WORDS)
  expect(again.save).toBe(entered.save)
  expect(again.sergeant).toBe(false)
})

test('#706 R1 on the first lap the squad\'s entry changes nothing', { tag: '@nodata' }, () => {
  // exe: neither test holds with the lap byte 0 (0x427037, 0x4270A2).
  const save = atFinal(veterans())
  expect(lapEntry(save, WORDS)).toEqual({ save, sergeant: false })
})

test('#706 R2 every paid win stamps the player\'s own nation: the lap\'s enemy is the former nation', { tag: '@nodata' }, () => {
  let save: SaveGame = { ...newGame('TROTTERS', FORMER, veterans(), AT), position: 1 }
  const drawn = save.enemies.slice()
  for (let mission = 1; mission < CAMPAIGN_LENGTH; mission++) save = finishMission(save, save.squad, 0, AT, seeded(1))
  // exe: the debrief's accept calls SetOpponent(pos − 1, team+0x28E) on a paid
  // win (0x484ECD..0x484F2E), and the launch reads the enemy back off
  // +0x55 + pos − 1 (0x41A401): the second lap's 25 missions are against the
  // former nation (army/campaign-lap.md § 4). The training ground's entry,
  // which shows no debrief (0x47E61F), stays as drawn.
  expect(save.lap).toBe(SECOND_LAP)
  expect(save.enemies[0]).toBe(drawn[0])
  expect(save.enemies.slice(1, CAMPAIGN_LENGTH)).toEqual(Array(CAMPAIGN_LENGTH - 1).fill(FORMER))
  // On the lap the player is nation 6, and each win stamps that.
  const lap = lapEntry(save, WORDS).save
  expect(finishMission(lap, lap.squad, 0, AT, seeded(1)).enemies[1]).toBe(LARD)
})

test('#706 R5 FINAL won on the lap: lap 2 and position 1 whatever the fallen, the points 0', { tag: '@nodata' }, () => {
  const squad = veterans()
  for (const slot of [0, 1, 2, 3, 4]) fall(squad, slot)
  const after = finishMission(atFinal(squad, SECOND_LAP, LARD), squad, 60, AT, seeded(1))
  // exe: 0x450A76..0x450A9B — a later lap takes the lap byte 2 and position 1
  // with no fallen test, and the same class and points writes.
  expect([after.position, after.lap, after.tokens]).toEqual([1, LAPS_DONE, 0])
  expect(filmsAfterWin(after)).toEqual([Film.Fmv08, Film.Fmv09])
})

test('#706 R5 after the second finish every entry names the team PRYING PIGS, and the compare raises the flag', { tag: '@nodata' }, () => {
  const squad = veterans()
  const done = finishMission(atFinal(squad, SECOND_LAP, LARD), squad, 0, AT, seeded(1))
  const entered = lapEntry(done, WORDS)
  // exe: lap 2 (0x4270A2): the name fetext 751 (0x4270A8..0x4270E1) on every
  // entry, no sergeant, the nation left 6.
  expect([entered.save.name, entered.save.nation, entered.sergeant]).toEqual(['PRYING PIGS', LARD, false])
  expect(lapEntry({ ...entered.save, name: 'RENAMED' }, WORDS).save.name).toBe('PRYING PIGS')
  // exe: the name compare that follows (0x4270E3 → 0x42B1F0) raises
  // `[0x5207AA]` on that name with one side (0x42B346).
  const flag = pryingFlag(PRYING_FLAG_AT_START, {
    kind: PryingEvent.Compare,
    team: entered.save.name,
    prying: WORDS.prying,
    sides: CAMPAIGN_SIDES
  })
  expect(flag).toBe(true)
})

test('#706 R6 the writeback stores each fielded pig\'s order of death; a reserve pig keeps an old one', { tag: '@nodata' }, () => {
  const squad = veterans().map((pig, slot) => (slot === 6 ? { ...pig, deathOrder: 1 } : pig))
  fall(squad, 3)
  const written = writeBack(squad, 5)
  // exe: 0x497930 writes +0x2C from the battle pig's [pig+0x1E0] for every
  // fielded slot (0x497A18..0x497A25): −1 for one that stood, its order for
  // one that fell; a slot nobody fielded is not written, and a pig that got up
  // kept its order (0x4509F5 writes byte +0 alone).
  expect(written.map((pig) => pig.deathOrder)).toEqual([-1, -1, -1, 0, -1, -1, 1, -1])
})

test('#706 R6 FINAL first won with two down and a reserve pig back from an earlier battle stops the campaign', { tag: '@nodata' }, () => {
  const squad = veterans().map((pig, slot) => (slot === 6 ? { ...pig, deathOrder: 0 } : pig))
  fall(squad, 0)
  fall(squad, 1)
  // exe: the debrief counts the five front slots (0x484879..0x484897): two.
  expect(fallenCount(squad)).toBe(2)
  // exe: Team::EndOfMission counts every one of the eight slots whose order is
  // not −1, the reserve pig's too (0x4509D6..0x450A08, the defect at 0x4509E5):
  // three.
  expect(endFallen(writeBack(squad, 5))).toBe(3)
  const after = finishMission(atFinal(squad), squad, 60, AT, seeded(1))
  // exe: three or more on the first lap leave the position at 26 and the lap
  // byte 0 (0x450A63..0x450A6A), the points the debrief paid kept (0x484EFF);
  // the films are FMV 07 again and nothing after it (0x47E773..0x47E7C1).
  expect([after.position, after.lap, after.tokens]).toEqual([CAMPAIGN_LENGTH, FIRST_LAP, 60])
  expect(filmsAfterWin(after)).toEqual([Film.Fmv07])
  expect(nextMap(after)).toBeNull()
  // The same battle with nobody in reserve carrying an order goes round.
  const clean = veterans()
  fall(clean, 0)
  fall(clean, 1)
  expect(finishMission(atFinal(clean), clean, 60, AT, seeded(1)).lap).toBe(SECOND_LAP)
})

test('#706 R6 with all eight standing the count is 0, whatever the slots hold', { tag: '@nodata' }, () => {
  // exe: the recount at 0x450930 is 8, so the count loop is skipped
  // (0x4509C2..0x4509C8) and `[esp+0x10]` stays 0.
  const squad = veterans().map((pig) => ({ ...pig, deathOrder: 2 }))
  expect(endFallen(squad)).toBe(0)
})
