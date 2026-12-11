// PHASE 002 (domain) — the rank a pig wears and where it can be promoted to.
//
// The tables are the exe's (`army/notes.md` in the disasm repo): the badge and
// stripes at 0x4D29C0, the promotion pairs at 0x4D2980 with their counts at
// 0x4D29A8. What they say is what play said first — every career converges on
// COMMANDO and then HERO.

import { test, expect } from '@playwright/test'

import {
  CAREERS,
  DebriefPicture,
  HERO_COST,
  RANKS,
  RANK_TEXT,
  careerOf,
  costOf,
  debriefBadgeOf,
  promotionsFrom,
  rankText,
  stepOf
} from '../src/lib/game/ranks'

const GRUNT = 0
const COMMANDO = 4
const HERO = 14

test('there are fifteen ranks, named from fetext 467', { tag: '@nodata' }, () => {
  expect(RANKS).toBe(15)
  expect(RANK_TEXT).toBe(467)
  expect(rankText(GRUNT)).toBe(467)
  expect(rankText(HERO)).toBe(481)
})

test('a class names its career and its step in it', { tag: '@nodata' }, () => {
  expect(CAREERS).toHaveLength(6)
  // The four careers, each three long, and the two summits.
  expect([1, 2, 3].map(careerOf)).toEqual(['heavy', 'heavy', 'heavy'])
  expect([5, 6, 7].map(careerOf)).toEqual(['engineer', 'engineer', 'engineer'])
  expect([8, 9, 10].map(careerOf)).toEqual(['espionage', 'espionage', 'espionage'])
  expect([11, 12, 13].map(careerOf)).toEqual(['medic', 'medic', 'medic'])
  expect(careerOf(COMMANDO)).toBe('commando')
  expect(careerOf(HERO)).toBe('hero')
  // The first step of a career wears no stripes; the two above it wear one each.
  expect([1, 2, 3].map(stepOf)).toEqual([0, 1, 2])
  expect([11, 12, 13].map(stepOf)).toEqual([0, 1, 2])
  expect(stepOf(GRUNT)).toBe(0)
})

test('classes 15 and 16 wear the HERO badge, with no pip', { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md, 0x4D29EA..0x4D29F2 — the table's rows 15
  // and 16 are 05 00 01 and 05 00 02: group 5, the HERO's `pcmedal` badge
  // (0x41D66C reads byte 0 into [0x5119B0 + 4n]), and step 0, which skips the
  // pip blit (0x41D599, 0x42E376). Byte 2 has no reader.
  expect([14, 15, 16].map(careerOf)).toEqual(['hero', 'hero', 'hero'])
  expect([14, 15, 16].map(stepOf)).toEqual([0, 0, 0])
})

test('past row 16 the readers run on into what follows, all group 0, step 0', { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md — both readers index the table at class·3
  // with no bound (0x41D592, 0x42E36B). Rows 17..23 land on the padding at
  // 0x4D29F3 and the head of 0x4D29F8, and every one of them reads byte 0 = 0
  // and byte 1 = 0: a heavy's badge, no pip.
  for (const rank of [17, 18, 19, 20, 21, 22, 23]) {
    expect([careerOf(rank), stepOf(rank)], `class ${rank}`).toEqual(['heavy', 0])
  }
})

test('a GRUNT has four ways out, one per career, all costing one', { tag: '@nodata' }, () => {
  expect(promotionsFrom(GRUNT)).toEqual([
    { to: 1, cost: 1 },
    { to: 5, cost: 1 },
    { to: 8, cost: 1 },
    { to: 11, cost: 1 }
  ])
})

test('every career ends at COMMANDO, and COMMANDO becomes a HERO', { tag: '@nodata' }, () => {
  for (const last of [3, 7, 10, 13]) {
    expect(promotionsFrom(last), `class ${last}`).toEqual([{ to: COMMANDO, cost: 6 }])
  }
  expect(promotionsFrom(COMMANDO)).toEqual([{ to: HERO, cost: 8 }])
  expect(promotionsFrom(HERO)).toEqual([])
})

test('every route to a HERO costs the same twenty points', { tag: '@nodata' }, () => {
  for (const first of [1, 5, 8, 11]) {
    let at = GRUNT
    let spent = 0
    // Walk the one way out at each step until there is none.
    const path = [first]
    spent += costOf(GRUNT, first) ?? 0
    at = first
    while (promotionsFrom(at).length === 1) {
      const [next] = promotionsFrom(at)
      spent += next.cost
      at = next.to
      path.push(at)
    }
    expect(at, `career from ${first}`).toBe(HERO)
    expect(spent, `career from ${first}`).toBe(HERO_COST)
    // GRUNT's step, three of the career, COMMANDO, HERO.
    expect(path).toHaveLength(5)
  }
})

test('a cost is only offered where the tree offers it', { tag: '@nodata' }, () => {
  expect(costOf(GRUNT, 1)).toBe(1)
  expect(costOf(GRUNT, 2)).toBeNull()
  expect(costOf(COMMANDO, HERO)).toBe(8)
  expect(costOf(HERO, 0)).toBeNull()
})

test('the debrief pins every class off its own table at 0x4D35C8', { tag: '@nodata' }, () => {
  const P = DebriefPicture
  // exe: debrief/notes.md, 0x4D35C8 — seventeen rows of two dwords, the
  // picture then the second picture or pip, −1 for none, numbered as the page
  // loads its art: pcHeavy pcSniper pcEngine pcMedic pcCmmndo pcLegend pcPip1
  // pcPip2 (0..7). Read off the exe with `xdis.py dwords 4D35C8 34`.
  const rows: [number, DebriefPicture[]][] = [
    [0, []], //                       -1 -1  GRUNT bare
    [1, [P.Heavy]], //                 0 -1
    [2, [P.Heavy, P.Pip1]], //         0  6
    [3, [P.Heavy, P.Pip2]], //         0  7
    [4, [P.Commando]], //              4 -1
    [5, [P.Engineer]], //              2 -1
    [6, [P.Engineer, P.Pip1]], //      2  6
    [7, [P.Engineer, P.Pip2]], //      2  7
    [8, [P.Sniper]], //                1 -1
    [9, [P.Sniper, P.Pip1]], //        1  6
    [10, [P.Sniper, P.Pip2]], //       1  7
    [11, [P.Medic]], //                3 -1
    [12, [P.Medic, P.Pip1]], //        3  6
    [13, [P.Medic, P.Pip2]], //        3  7
    [14, [P.Legend]], //               5 -1  HERO
    [15, [P.Legend]], //               5 -1
    [16, [P.Legend, P.Legend]] //      5  5  — the medal twice (0x4D3648)
  ]
  for (const [rank, pictures] of rows) {
    expect(debriefBadgeOf(rank), `class ${rank}`).toEqual(pictures)
  }
  expect(Object.values(P).filter((value) => typeof value === 'number')).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
})

test('rows 0..15 of the debrief table agree with the badge table; row 16 does not', { tag: '@nodata' }, () => {
  // exe: debrief/notes.md, 0x4D35C8 against frontend/player-screen.md,
  // 0x4D29C0 — the career order of 0x4D29C0 is the picture order of the
  // debrief's badges, and its step 1 and 2 are the two pips.
  const careerPicture = {
    heavy: DebriefPicture.Heavy,
    espionage: DebriefPicture.Sniper,
    engineer: DebriefPicture.Engineer,
    medic: DebriefPicture.Medic,
    commando: DebriefPicture.Commando,
    hero: DebriefPicture.Legend
  }
  const pips = [DebriefPicture.Pip1, DebriefPicture.Pip2]
  for (let rank = 1; rank <= 15; rank++) {
    const step = stepOf(rank)
    const want = [careerPicture[careerOf(rank)], ...(step > 0 ? [pips[step - 1]] : [])]
    expect(debriefBadgeOf(rank), `class ${rank}`).toEqual(want)
  }
  // Class 16: one HERO badge on the player screen, two on the debrief.
  expect([careerOf(16), stepOf(16)]).toEqual(['hero', 0])
  expect(debriefBadgeOf(16)).toEqual([DebriefPicture.Legend, DebriefPicture.Legend])
})

test('a class outside 0..16 is bare on the debrief, as row 0', { tag: '@nodata' }, () => {
  // exe: 0x450810 (0x450817..0x450820) answers 0 for a class below 0 or past
  // 16, and the page reads the table with that (0x484A2F..0x484A45).
  for (const rank of [-1, 17, 18, 23, 255]) {
    expect(debriefBadgeOf(rank), `class ${rank}`).toEqual([])
  }
})
