// The DEBRIEF's rules: which positions reach the page at all, how many rows
// it lists and which face each wears, and how it counts the fallen for the
// survival bonus (lib/game/missions.ts `showsDebrief`, lib/game/roster.ts
// `fallenCount`, ui/debriefRows.ts). Pure, no Electron. What the rows look
// like on the canvas is e2e/001/debrief-rows.spec.ts.

import { test, expect } from '@playwright/test'

import { CAMPAIGN, CAMPAIGN_LENGTH, MAP_NAMES, fieldedAt, showsDebrief } from '../src/lib/game/missions'
import { fall, fallenCount, newSquad } from '../src/lib/game/roster'
import {
  bankReplay,
  finishMission,
  medalsAt,
  medalsWon,
  missionReward,
  newGame,
  parse,
  serialise,
  survivalBonus
} from '../src/lib/game/save'
import { newArmySettings } from '../src/lib/game/armySettings'
import { RowFace, debriefRows } from '../src/renderer/src/ui/debriefRows'

const NAMES = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT']
const squadOf = (): ReturnType<typeof newSquad> => newSquad(NAMES, [8, 2, 4, 1, 3, 7, 5, 6], 0)

test('R2: boot camp ends without the debrief, every other position on it', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § Position 0, 0x47E61F — the level runner compares
  // the map id with 10 (CAMP, campaign position 0) and jumps past the debrief.
  expect(showsDebrief(0)).toBe(false)
  for (let position = 1; position < CAMPAIGN_LENGTH; position++) {
    expect(showsDebrief(position)).toBe(true)
  }
  // exe: 0x47E69A..0x47E6B1 — the win there runs EndOfMission with no award:
  // boot camp is worth zero points and earns no medal.
  expect(medalsWon(0, 0, [])).toEqual({ completed: false, survived: false, specials: [] })
  expect(missionReward(0, medalsWon(0, 0, []))).toBe(0)
})

test('R3: the survival bonus counts an empty front slot as fallen', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § How many are FIELDED, 0x484879..0x484897 — the
  // count walks slots 0..4 and adds one for every slot with no pig in it,
  // with no fielded gate.
  const full = squadOf()
  expect(fallenCount(full)).toBe(0)
  // A roster with an empty fifth slot and nobody down: one fallen.
  const holed = full.slice(0, 4)
  expect(fallenCount(holed)).toBe(1)
  // Two empty slots and one pig down: three.
  const thin = squadOf().slice(0, 3)
  fall(thin, 0)
  expect(fallenCount(thin)).toBe(3)
  // exe: 0x4848F1..0x48490C — the bonus wants the count at 0, and on FINAL
  // (map 0x18, the last position) below 3. So the empty slot loses an
  // ordinary mission its bonus, and FINAL forgives it.
  expect(survivalBonus(2, fallenCount(full))).toBe(true)
  expect(survivalBonus(2, fallenCount(holed))).toBe(false)
  expect(medalsWon(2, fallenCount(holed), []).survived).toBe(false)
  expect(survivalBonus(CAMPAIGN_LENGTH - 1, fallenCount(holed))).toBe(true)
  expect(survivalBonus(CAMPAIGN_LENGTH - 1, fallenCount(thin))).toBe(false)
  // The bench never enters it: a pig down in slot 5..7 is past the five.
  const benchDown = squadOf()
  fall(benchDown, 6)
  expect(fallenCount(benchDown)).toBe(0)
})

test("R1 (#733): BAY's debrief starts its special bonus at one, every other map's at nought", { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § The award, 0x484846 — the page's sum of medals
  // starts at 1 where the map id is 0x10, BAY, and at 0 anywhere else; nothing
  // but the map id is asked.
  const bay = CAMPAIGN.findIndex((map) => MAP_NAMES[map] === 'BAY')
  // exe: army/notes.md, the order at 0x4D17F0 — BAY is position 15.
  expect(bay).toBe(15)
  for (let position = 1; position < CAMPAIGN_LENGTH; position++) {
    expect(medalsWon(position, 0, []).specials.length, `position ${position}`).toBe(position === bay ? 1 : 0)
  }
  // What was picked up is added to it (0x48488B), and to nought elsewhere.
  expect(medalsWon(bay, 0, [4, 7]).specials).toHaveLength(3)
  expect(medalsWon(bay - 1, 0, [4, 7]).specials).toEqual([4, 7])
  // exe: 0x484DF6..0x484EFF — the sum goes into the award: the level, nobody
  // lost, the free one, and five for a fifth position. One down keeps it.
  expect(missionReward(bay, medalsWon(bay, 0, []))).toBe(1 + 1 + 1 + 5)
  expect(missionReward(bay, medalsWon(bay, 1, []))).toBe(1 + 1 + 5)
})

test("BAY's free medal is on the record once: a save keeps it, a replay is not paid it again", { tag: '@nodata' }, () => {
  // The record and the replay are the remake's own (lib/game/save.ts); the
  // medal in it is 0x484846's.
  const at = '2026-12-15T00:00:00Z'
  const save = { ...newGame('PIGS', 0, squadOf(), at), position: 15, tokens: 10 }
  const won = medalsWon(15, 0, [])
  const after = parse(serialise(finishMission(save, save.squad, 1, 18, at, won), newArmySettings()))
  expect(after && medalsAt(after, 15)).toEqual(won)
  expect(after && bankReplay(after, 15, won, at)).toBeNull()
})

test('R1: five rows always, the benched in their plain face', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § How many are FIELDED — the row loop's bound is a
  // literal 5 (0x484B77, back to 0x4849A7); the fielded count (0x450AB0,
  // called per row at 0x4849C0, compared at 0x4849C5) changes only the face.
  const first = 1
  expect(fieldedAt(first)).toBe(3)
  const squad = squadOf()
  const won = debriefRows(squad, true, fieldedAt(first))
  expect(won.map((row) => row.pig.name)).toEqual(['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'])
  expect(won.map((row) => row.face)).toEqual(Array(5).fill(RowFace.Plain))

  // exe: 0x4848CF..0x4848EF — a LOSS gives every occupied slot of the five
  // the wounded state; past the count the face drops to the bare identity
  // (0x4849C9..0x4849CF), so rows 4 and 5 stay plain.
  const lost = debriefRows(squad, false, fieldedAt(first))
  expect(lost.map((row) => row.face)).toEqual([
    RowFace.Wounded, RowFace.Wounded, RowFace.Wounded, RowFace.Plain, RowFace.Plain
  ])

  // exe: 0x4848A2..0x4848BE — on a win with three down the first to fall is
  // gone for good (R.I.P., 0x4849D1) and the other two get up wounded.
  const hard = squadOf()
  fall(hard, 1)
  fall(hard, 0)
  fall(hard, 4)
  expect(debriefRows(hard, true, 5).map((row) => row.face)).toEqual([
    RowFace.Wounded, RowFace.Rip, RowFace.Plain, RowFace.Plain, RowFace.Wounded
  ])
})
