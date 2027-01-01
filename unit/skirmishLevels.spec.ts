// The four lists MULTI-PLAYER SELECT LEVEL offers, and the cursor that keeps to
// the rows a game can play (lib/game/skirmishLevels.ts). Every row and address
// is `frontend/skirmish-level-select.md` in the disasm repo, printed by
// `frontend/skirmish-levels.py`.

import { test, expect } from '@playwright/test'

import { LEVELS, LEVEL_ROWS, LevelList, enterList, offered, stepLevel } from '../src/lib/game/skirmishLevels'

const maps = (list: LevelList): (string | null)[] => LEVELS[list].map((row) => row.map).filter((map) => map !== null)

test('R2 SURVIVAL-NOVICE lists its six maps in the exe\'s order', { tag: '@nodata' }, () => {
  // exe: the table 0x4D2B10, list 0, ten rows of 32 bytes; ai/level-lists.py.
  expect(maps(LevelList.Novice)).toEqual(['PLAY1', 'PLAY2', 'LUNAR1', 'HELL3', 'HELL2', 'CREEPY2'])
  // exe: 0x4D2B10, each row's first dword — PLAY PEN, DUVET FUN, PIGS IN SPACE,
  // SKULDUGGERY, PIGIN' HELL, GRAVEYARD SHIFT, then the blank 0x2CF.
  expect(LEVELS[LevelList.Novice].map((row) => row.text)).toEqual([
    0x2d0, 0x2d1, 0x2d5, 0x2d4, 0x2d3, 0x2d2, 0x2cf, 0x2cf, 0x2cf, 0x2cf
  ])
})

test('R2 the other lists, row for row', { tag: '@nodata' }, () => {
  const expert = ['ICEFLOW', 'ARCHI', 'DBOWL', 'MLAKE', 'LAKE', 'ICE', 'SEPIA1', 'ONEWAY', 'RIDGE', 'ISLAND']
  // exe: the table 0x4D2C50, list 1.
  expect(maps(LevelList.Expert)).toEqual(expert)
  expect(LEVELS[LevelList.Expert].map((row) => row.text)).toEqual([
    0x2d9, 0x2db, 0x2d7, 0x2d8, 0x2de, 0x2d6, 0x2dd, 0x2df, 0x2da, 0x2dc
  ])
  // exe: the table 0x4D2D90, list 2 — the same ten.
  expect(LEVELS[LevelList.DeathMatch]).toEqual(LEVELS[LevelList.Expert])
  // exe: the table 0x4D2ED0, list 3.
  expect(maps(LevelList.Strategy)).toEqual(['BOOM', 'LECPROD', 'BHILL', 'BUTE', 'MAZE', 'CMASS', 'ARTGUN', 'DVAL2'])
  expect(LEVELS[LevelList.Strategy].map((row) => row.text)).toEqual([
    0x2e2, 0x2e8, 0x2e1, 0x2e3, 0x2e7, 0x2e4, 0x2e0, 0x2e5, 0x2cf, 0x2cf
  ])
})

test('R2 twenty-four maps in all; DEMO, DVAL and DEMO2 in no list', { tag: '@nodata' }, () => {
  const all = new Set([LevelList.Novice, LevelList.Expert, LevelList.DeathMatch, LevelList.Strategy].flatMap(maps))
  // exe: frontend/skirmish-levels.py, "map ids 26..52 in no list".
  expect(all.size).toBe(24)
  for (const never of ['DEMO', 'DVAL', 'DEMO2']) expect(all.has(never)).toBe(false)
  // exe: 0x42D112 — the record's item count.
  expect(LEVEL_ROWS).toBe(10)
  for (const rows of Object.values(LEVELS)) expect(rows).toHaveLength(10)
})

test('R4 which levels a list offers depends on how many sides play', { tag: '@nodata' }, () => {
  const open = (sides: number): (string | null)[] =>
    LEVELS[LevelList.Strategy].filter((_, row) => offered(LevelList.Strategy, row, sides)).map((row) => row.map)
  // exe: a row's columns +0x14, +0x18 and +0x1C, read by the team count
  // (0x429B19..0x429B1F) — BOOM, LECPROD and BHILL for two sides only, ARTGUN
  // and DVAL2 for two or four.
  expect(open(2)).toEqual(['BOOM', 'LECPROD', 'BHILL', 'BUTE', 'MAZE', 'CMASS', 'ARTGUN', 'DVAL2'])
  expect(open(3)).toEqual(['BUTE', 'MAZE', 'CMASS'])
  expect(open(4)).toEqual(['BUTE', 'MAZE', 'CMASS', 'ARTGUN', 'DVAL2'])
  // …and every named level of the other lists at any count.
  for (const list of [LevelList.Novice, LevelList.Expert, LevelList.DeathMatch]) {
    for (const sides of [2, 3, 4]) {
      LEVELS[list].forEach((row, i) => expect(offered(list, i, sides)).toBe(row.map !== null))
    }
  }
})

test('#1396 R1 with no side one level of each list is offered, and the cursor stays on it', { tag: '@nodata' }, () => {
  const open = (list: LevelList): (string | null)[] =>
    LEVELS[list].filter((_, row) => offered(list, row, 0)).map((row) => row.map)
  // exe: the column for a count of 0 is the path's own ninth to twelfth bytes
  // (0x4283C8..0x4283D5, 0x429B19..0x429B1F), not 0 in a path over 8 long;
  // `python frontend/skirmish-levels.py`, "rows lit with a team count of 0".
  expect(open(LevelList.Novice)).toEqual(['CREEPY2'])
  expect(open(LevelList.Expert)).toEqual(['ICEFLOW'])
  expect(open(LevelList.DeathMatch)).toEqual(['ICEFLOW'])
  expect(open(LevelList.Strategy)).toEqual(['LECPROD'])
  for (const [list, lit] of [
    [LevelList.Novice, 5],
    [LevelList.Expert, 0],
    [LevelList.DeathMatch, 0],
    [LevelList.Strategy, 1]
  ] as const) {
    // exe: 0x4283D7..0x428412 — the cursor goes in onto it, and up and down
    // walk round the list back to it.
    expect(enterList(list, 0, 0)).toBe(lit)
    expect(stepLevel(list, lit, 1, 0)).toBe(lit)
    expect(stepLevel(list, lit, -1, 0)).toBe(lit)
  }
})

test('R4 up and down jump the rows that are not offered, the way they were going', { tag: '@nodata' }, () => {
  // exe: 0x4283E0..0x4283EF — the row steps by the move just made until its
  // column is not 0, `(step + row + 20) mod 10`.
  expect(stepLevel(LevelList.Strategy, 5, 1, 3)).toBe(3)
  expect(stepLevel(LevelList.Strategy, 3, -1, 3)).toBe(5)
  expect(stepLevel(LevelList.Strategy, 7, 1, 4)).toBe(3)
  // exe: 0x42A739..0x42A746 — up from row 0 wraps to 9, a step of 9, which is
  // −1 of ten: over the four empty rows of NOVICE to its last level.
  expect(stepLevel(LevelList.Novice, 0, -1, 2)).toBe(5)
  expect(stepLevel(LevelList.Novice, 5, 1, 2)).toBe(0)
  expect(stepLevel(LevelList.Expert, 9, 1, 2)).toBe(0)
  expect(stepLevel(LevelList.Expert, 4, 1, 2)).toBe(5)
})

test('R4 coming into the list on a row that is not offered goes down to the next that is', { tag: '@nodata' }, () => {
  // exe: 0x4283D7..0x4283DE — a row that did not move walks by +1.
  expect(enterList(LevelList.Strategy, 0, 3)).toBe(3)
  expect(enterList(LevelList.Strategy, 6, 3)).toBe(3)
  expect(enterList(LevelList.Novice, 8, 2)).toBe(0)
  expect(enterList(LevelList.Strategy, 2, 2)).toBe(2)
})
