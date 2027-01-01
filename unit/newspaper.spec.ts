// PHASE 002 (domain) — #887: which newspaper page a win prints, by the pigs
// LOST. `[exe]` the disasm repo's `pigmap/notes.md` § The variant (0x45C700,
// the jump table 0x45CB68) and `debrief/edit-squad.md` § Byte `+0x00` = 1 (the
// count 0x450B00, whose marks unit/editSquad.spec.ts R3 has).

import { test, expect } from '@playwright/test'
import { seeded } from '../src/lib/game/random'

import { CAMPAIGN, CAMPAIGN_LENGTH, MAP_NAMES, fieldedAt } from '../src/lib/game/missions'
import { FIRST_LAP, SECOND_LAP, type LapByte } from '../src/lib/game/missionStep'
import { FRONT_PAGES, paperAfterWin, paperFor, type PaperPage } from '../src/lib/game/newspaper'
import { nationArt } from '../src/lib/game/pigmap'
import { SQUAD_SIZE, fall, newSquad, type Pig } from '../src/lib/game/roster'
import { finishMission, newGame } from '../src/lib/game/save'

/** ESTU's id: a map with no story of its own (0x45CB94). */
const PLAIN_MAP = 25
/** The six maps with a story of their own, and it: the byte table 0x45CB94
 * into 0x45C82A..0x45C84D. */
const SPECIAL = [[2, 21], [7, 22], [16, 23], [19, 24], [23, 25], [24, 26]] as const

test('#887 R1 the photo goes by the pigs lost, and with none lost by the points', { tag: '@nodata' }, () => {
  const photo = (lost: number, points: number): number => paperFor(lost, points, 4, PLAIN_MAP).photo
  // exe: 0x45C714..0x45C71D, the table 0x45CB68. None lost is 0x45C724, which
  // asks whether the mission paid more than one point (0x45C72B).
  expect([photo(0, 2), photo(0, 7)]).toEqual([1, 1])
  expect([photo(0, 1), photo(0, 0)]).toEqual([2, 2])
  // One and two are the one arm 0x45C780, three 0x45C7AB, and more than three
  // 0x45C7D5 (`ja`, 0x45C717). The points are not asked again.
  for (const points of [0, 2]) {
    expect([1, 2, 3, 4, 5].map((lost) => photo(lost, points))).toEqual([3, 3, 4, 5, 5])
  }
})

test('#887 R1 the points are one byte with no sign', { tag: '@nodata' }, () => {
  // exe: 0x484F12 stores the award's low byte and 0x45C72B is `jbe`, so an
  // award taken below nought by medals lost (0x48488B) reads 255: `pic01`.
  expect(paperFor(0, -1, 4, PLAIN_MAP)).toEqual({ photo: 1, story: 1 })
})

test('#887 R1 the story is the photo\'s base and the new position mod 4', { tag: '@nodata' }, () => {
  const stories = (lost: number, points: number): number[] =>
    [4, 5, 6, 7].map((position) => paperFor(lost, points, position, PLAIN_MAP).story)
  // exe: 0x45C74D (+1), 0x45C77B (+5), 0x45C7A6 (+9), 0x45C7D0 (+13),
  // 0x45C7FB (+16, not +17): the last arm shares `text16` with the one before
  // it and never prints `text20`.
  expect(stories(0, 2)).toEqual([1, 2, 3, 4])
  expect(stories(0, 1)).toEqual([5, 6, 7, 8])
  expect(stories(2, 2)).toEqual([9, 10, 11, 12])
  expect(stories(3, 2)).toEqual([13, 14, 15, 16])
  expect(stories(4, 2)).toEqual([16, 17, 18, 19])
})

test('#887 R2 six maps have a story of their own on every win counting under five', { tag: '@nodata' }, () => {
  for (const [map, story] of SPECIAL) {
    // exe: 0x45C808 — the count under 5, a win with nobody lost included.
    for (const lost of [0, 1, 2, 3, 4]) {
      expect(paperFor(lost, 2, 4, map).story, `map ${map}, ${lost} lost`).toBe(story)
    }
    // The photo stays the count's.
    expect(paperFor(0, 2, 4, map).photo).toBe(1)
    // exe: 0x45C80B — at 5 the story is the photo's own again.
    expect(paperFor(5, 2, 4, map)).toEqual({ photo: 5, story: 16 })
  }
  // exe: 0x45CB94 sends every other map to 0x45C852, the story as it was.
  const special = new Map<number, number>(SPECIAL)
  for (const map of CAMPAIGN) {
    if (!special.has(map)) expect(paperFor(0, 2, 4, map).story, MAP_NAMES[map]).toBe(1)
  }
})

/** The page after winning the mission at `position` with these slots of the
 * front down, in that order, and `award` points paid. */
function pageAfter(position: number, dead: readonly number[], award: number, squad = pigs(), lap: LapByte = FIRST_LAP): PaperPage {
  const before = { ...newGame('T', 0, squad, 'now'), position, lap, tokens: 60 }
  for (const slot of dead) fall(before.squad, slot)
  return paperAfterWin(before, finishMission(before, before.squad, before.tokens + award, 'now', seeded(1)))
}
const pigs = (): Pig[] => newSquad(Array.from({ length: SQUAD_SIZE }, (_, slot) => `P${slot}`), [], 0)

test('#887 R1 R2 a campaign win prints the page of what it lost for good', { tag: '@nodata' }, () => {
  // Position 2 is ROAD, no story of its own; it steps to 3.
  expect(MAP_NAMES[CAMPAIGN[2]]).toBe('ROAD')
  expect(pageAfter(2, [], 2)).toEqual({ photo: 1, story: 1 + 3 })
  // exe: 0x4509F1 — the last two to fall get up again, so two down lose
  // nobody (one point then, no survival bonus: `pic02`), three lose one and
  // four two.
  expect(pageAfter(2, [0, 1], 1)).toEqual({ photo: 2, story: 5 + 3 })
  expect(pageAfter(2, [0, 1, 2], 1)).toEqual({ photo: 3, story: 9 + 3 })
  expect(pageAfter(2, [0, 1, 2, 3], 1)).toEqual({ photo: 3, story: 9 + 3 })
  // exe: 0x450B05 — five slots whatever the mission fields: ESTU's three
  // through are nobody lost, not two missing.
  expect(fieldedAt(1)).toBe(3)
  expect(pageAfter(1, [], 2)).toEqual({ photo: 1, story: 1 + 2 })
  // Position 5 is RUMBLE, map 2: `text21` on a flawless win too, and pays the
  // region's five besides.
  expect(MAP_NAMES[CAMPAIGN[5]]).toBe('RUMBLE')
  expect(pageAfter(5, [], 7)).toEqual({ photo: 1, story: 21 })
})

test('#887 R1 FINAL: the round has cleared the points and the position before the paper reads them', { tag: '@nodata' }, () => {
  const FINAL = CAMPAIGN_LENGTH - 1
  // exe: 0x484F38 runs `Team::EndOfMission` before the paper (0x47E690), and
  // its two round arms write 0 into the points byte (0x450A56, 0x450A9B): a
  // flawless FINAL is `pic02`. FINAL is map 24, `text26` (0x45C84D).
  expect(pageAfter(FINAL, [], 7)).toEqual({ photo: 2, story: 26 })
  expect(pageAfter(FINAL, [], 7, pigs(), SECOND_LAP)).toEqual({ photo: 2, story: 26 })
  // Three down on the first lap stop the campaign: one lost for good.
  expect(pageAfter(FINAL, [0, 1, 2], 6)).toEqual({ photo: 3, story: 26 })
})

test('#887 R1 a mark is gone from a standing pig whose old order of death gets it up', { tag: '@nodata' }, () => {
  // Slot 3 fell in the battle EDIT SQUAD left: its byte is 1 and its slot
  // keeps the order 0. ESTU fields slots 0..2, so the writeback does not
  // touch it (0x497A25).
  const revived = (): Pig[] => pigs().map((pig, slot) => (slot === 3 ? { ...pig, lossMark: true, deathOrder: 0 } : pig))
  // exe: 0x4509C2 — with all eight standing the returning loop does not run:
  // the mark counts.
  expect(pageAfter(1, [], 2, revived())).toEqual({ photo: 3, story: 9 + 2 })
  // exe: 0x4509DE..0x4509F5 — with one down it runs over all eight slots by
  // the order alone, 0 ≥ 1 − 2, and slot 3 is given 2: nobody counts.
  expect(pageAfter(1, [0], 1, revived())).toEqual({ photo: 2, story: 5 + 2 })
})

test('every nation has a front page', { tag: '@nodata' }, () => {
  expect(FRONT_PAGES).toHaveLength(7)
  for (let nation = 0; nation < 6; nation++) {
    expect(FRONT_PAGES[nationArt(nation)]).toBeTruthy()
  }
})
