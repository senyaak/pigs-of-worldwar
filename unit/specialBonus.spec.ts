// THE SPECIAL BONUS IS A SIGNED SUM (#732): a medal walked into and a medal
// taken back, all the way to what the debrief pays.
//
// The exe keeps one word a pig, `[pig+0x1DE]`: up one for a PROPOINT walked
// into (0x4659D2), down by the record's value when an object of opcode 4 or 16
// is finished on the pig's turn (0x4AA3B0..0x4AA3C6, `script/notes.md`). The
// battle writes it into the roster slot's `+0x22` (0x497A0B), and the debrief
// adds team 0's five slots as signed words (`movsx`, 0x48488B), from 1 on BAY
// and 0 elsewhere (0x484846): that sum is the SPECIAL BONUS row's earned count
// (0x484CEB) and goes into the award (0x484EFF; `debrief/notes.md` § The award).

import { test, expect } from '@playwright/test'

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import { squadTally } from '../src/lib/game/medalTally'
import { CAMPAIGN, MAP_NAMES } from '../src/lib/game/missions'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import { medalsWon, missionReward, specialsWon } from '../src/lib/game/save'
import { createScenery } from '../src/lib/game/scenery'

/** BAY's roof, W1R06PPP: opcode 4, value 1 (`[measured]`,
 * e2e/002/objective-medal.spec.ts asserts the record). */
const roof = (id: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = id
  fields[14] = 4
  fields[15] = 1 << 8
  return objectFromFields('W1R06PPP', fields)
}

/** A PROPOINT as the shipped maps place one (unit/medalTally.spec.ts). */
const propoint = (id: number, x: number, z: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = x
  fields[2] = z
  fields[3] = id
  fields[7] = PROPOINT_TYPE
  ;[fields[8], fields[9], fields[10]] = [3, 6, 3]
  fields[14] = 19
  fields[15] = 1 << 8
  fields[16] = 1
  return objectFromFields('PROPOINT', fields)
}

const pigAt = (id: number, x: number, z: number, medals = 0): Pig =>
  ({ id, health: 50, medals, carrying: [], holding: null, body: NO_BODY, position: { x, y: 0, z } }) as unknown as Pig

/** One pig of the player's, playing every turn, on these records — and the
 * SPECIAL BONUS a win at `position` pays for what the battle leaves on its
 * side's tallies. */
const battle = (objects: MapObject[], pig: Pig): { scenery: ReturnType<typeof createScenery>; special: (position: number) => number } => {
  const players = [{ pigs: [pig] }]
  const scenery = createScenery(
    objects,
    false,
    false,
    () => pig,
    () => undefined,
    () => 0,
    () => 0,
    () => undefined,
    () => false
  )
  return { scenery, special: (position) => specialsWon(position, squadTally(players)) }
}

const BAY = CAMPAIGN.findIndex((map) => MAP_NAMES[map] === 'BAY')

test('R1: a medal walked into and then taken back is no SPECIAL BONUS', { tag: '@nodata' }, () => {
  const pig = pigAt(1, 9472, -7424)
  const { scenery, special } = battle([propoint(22, 9472, -7424), roof(24)], pig)
  // exe: 0x4659D2 — `inc word [pig+0x1DE]`.
  scenery.collect(pig)
  expect(pig.medals).toBe(1)
  // exe: 0x4AA3B0..0x4AA3C6 — the acting pig's word less the value, 1.
  scenery.advance(24, 0)
  expect(pig.medals).toBe(0)
  // exe: debrief/notes.md § The award, 0x48488B — the sum of the signed words,
  // 0 on any map but BAY (0x484846): nothing is earned.
  expect(special(BAY - 1)).toBe(0)
})

test("R1: BAY's roof blown up on the player's turn takes the free medal back", { tag: '@nodata' }, () => {
  const pig = pigAt(1, 0, 0)
  const { scenery, special } = battle([roof(24)], pig)
  scenery.advance(24, 0)
  expect(pig.medals).toBe(-1)
  // exe: 0x484846 seeds BAY's sum with 1, and 0x48488B adds the −1 the roof
  // left (`movsx`): 0 earned, where the remake paid the free one.
  expect(special(BAY)).toBe(0)
  // exe: 0x484EFF — the award adds the same sum: the level, nobody lost, no
  // special, and five for the fifth position.
  expect(missionReward(BAY, medalsWon(BAY, 0, squadTally([{ pigs: [pig] }])))).toBe(1 + 1 + 0 + 5)
})

test('R1: the sum is signed — a tally below nought takes from the others', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md § The award, 0x48488B — each word is read with
  // `movsx` and added, so one pig's −1 cancels another's PROPOINT.
  const squad = [pigAt(1, 0, 0, 2), pigAt(2, 0, 0, -1), pigAt(3, 0, 0, 0)]
  expect(squadTally([{ pigs: squad }])).toBe(1)
  expect(specialsWon(BAY - 1, -1)).toBe(-1)
  expect(specialsWon(BAY, -1)).toBe(0)
})

test("#88 R1: a computer pig's PROPOINT is not among the player's", { tag: '@nodata' }, () => {
  const ours = [pigAt(1, 0, 0), pigAt(2, 0, 0, 1)]
  const theirs = [pigAt(3, 0, 0, 1)]
  // exe: [pig+0x1DE] of a pig of another team is in no slot the sum reads —
  // 0x48486F..0x484897 walks team 0's five slots (0x51F198, each `+0x22` from 0x51F1BA) and
  // nobody else's.
  expect(squadTally([{ pigs: ours }, { pigs: theirs }])).toBe(1)
  expect(squadTally([])).toBe(0)
})

test("the player's own pigs' tallies all count, a pig's that then died too", { tag: '@nodata' }, () => {
  const dead = pigAt(1, 0, 0, 1)
  dead.health = 0
  // exe: the writeback empties a dead pig's slot and still writes its count
  // (0x49797F..0x497A25, debrief/edit-squad.md), and the sum asks no slot
  // whether it is empty (0x484879..0x484897).
  expect(squadTally([{ pigs: [dead, pigAt(2, 0, 0, 1)] }])).toBe(2)
})
