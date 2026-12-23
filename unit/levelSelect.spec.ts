// MULTI-PLAYER SELECT LEVEL's rules (lib/game/levelSelect.ts): record 28's six
// items, the list beside them, and what a pick starts. The notes are
// `frontend/skirmish-level-select.md` and `frontend/generate-cursor.md` in the
// disasm repo.

import { test, expect } from '@playwright/test'

import {
  backToGenerate,
  backToItems,
  FRESH_LEVEL_SELECT,
  Focus,
  ITEM_COUNT,
  ITEM_TEXT,
  LEVEL_SELECT_TITLE,
  LevelItem,
  enterLevelList,
  itemRows,
  leaveLevelList,
  listOf,
  listRows,
  openLevelSelect,
  pickedLevel,
  reopenLevelSelect,
  stepLevelSelect
} from '../src/lib/game/levelSelect'
import type { LevelSelect } from '../src/lib/game/levelSelect'
import { GENERATE_ITEMS, GenerateItem } from '../src/lib/game/generateItems'
import { DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { FIRST_FIELD_STATES } from '../src/lib/game/fieldConditions'
import { LevelList } from '../src/lib/game/skirmishLevels'
import { Shade } from '../src/lib/game/textShade'

const on = (item: LevelItem, row = 0, focus = Focus.Items, custom = false): LevelSelect => ({ item, row, focus, custom })
/** CUSTOM LEVEL OPTIONS' rows at the cold start (lib/game/generated/customLevel.ts). */
const ROWS = DEFAULT_STATES
/** `presses` downs from `state` in a two-sided game. */
const down = (state: LevelSelect, presses: number): LevelSelect =>
  Array.from({ length: presses }).reduce<LevelSelect>((at) => stepLevelSelect(at, 1, 2), state)

test('R1 the strings are record 28\'s: title 105 over six items, 106..111', { tag: '@nodata' }, () => {
  // exe: frontend/menus.js, record 28 (kind 20) — MULTI-PLAYER SELECT LEVEL
  // over SURVIVAL-NOVICE, -EXPERT, -STRATEGY, DEATH MATCH, GENERATE, LEVEL SETUP.
  expect(LEVEL_SELECT_TITLE).toBe(105)
  expect(ITEM_COUNT).toBe(6)
  expect(itemRows(FRESH_LEVEL_SELECT).map((row) => row.text)).toEqual([106, 107, 108, 109, 110, 111])
  expect(ITEM_TEXT + LevelItem.LevelSetup).toBe(111)
})

test('R1 the lit item is light, the rest plain, and all dark while the cursor is in the list', { tag: '@nodata' }, () => {
  // exe: 0x4298F8..0x429961 — (120, 120, 100) lit, (90, 90, 70) the others;
  // by the shade rule (0x4317ED) means 113 and 83.
  expect(itemRows(on(LevelItem.Strategy)).map((row) => row.shade)).toEqual([
    Shade.Plain, Shade.Plain, Shade.Lit, Shade.Plain, Shade.Plain, Shade.Plain
  ])
  // exe: 0x4298F8..0x429961 — (45, 45, 40) when record 28 is not the current
  // record, the lit item included: mean 43, the dark atlas.
  expect(new Set(itemRows(on(LevelItem.Strategy, 0, Focus.List)).map((row) => row.shade))).toEqual(new Set([Shade.Dark]))
})

test('R1 the items go round both ends', { tag: '@nodata' }, () => {
  // exe: 0x42A739..0x42A746 up, 0x42A8A9..0x42A8BA down, over the count.
  expect(stepLevelSelect(on(LevelItem.Novice), -1, 2).item).toBe(LevelItem.LevelSetup)
  expect(stepLevelSelect(on(LevelItem.LevelSetup), 1, 2).item).toBe(LevelItem.Novice)
})

test('R3 which list stands beside each item', { tag: '@nodata' }, () => {
  // exe: the jump table 0x4284C0 — items 0, 1, 2, 3 show lists 0, 1, 3, 2;
  // GENERATE and LEVEL SETUP lead to records 29 and 17 (0x42823B..0x42825B).
  expect([0, 1, 2, 3, 4, 5].map((item) => listOf(item))).toEqual([
    LevelList.Novice, LevelList.Expert, LevelList.Strategy, LevelList.DeathMatch, null, null
  ])
  expect(listRows(on(LevelItem.DeathMatch), 2, ROWS, FIRST_FIELD_STATES)).toHaveLength(10)
  // exe: 0x42823B..0x42826E — record 29's six items beside GENERATE
  // (frontend/level-code.md § Record 29's six items).
  expect(listRows(on(LevelItem.Generate), 2, ROWS, FIRST_FIELD_STATES)).toHaveLength(6)
  // exe: 0x42823B..0x42826E — record 17's six rows beside LEVEL SETUP
  // (frontend/custom-level-options.md; lib/game/fieldConditions.ts, #695).
  expect(listRows(on(LevelItem.LevelSetup), 2, ROWS, FIRST_FIELD_STATES)).toHaveLength(6)
})

test('the lit row is carried from record to record, cut to the one that comes', { tag: '@nodata' }, () => {
  // exe: 0x42822C..0x428235, 0x4282C3..0x4282CF — the row of the record beside
  // the items goes into the next, cut to its count − 1: ten rows in the list,
  // six in records 29 and 17.
  expect(stepLevelSelect(on(LevelItem.Novice, 8), 1, 2)).toEqual(on(LevelItem.Expert, 8))
  expect(stepLevelSelect(on(LevelItem.DeathMatch, 8), 1, 2)).toEqual(on(LevelItem.Generate, 5))
  expect(stepLevelSelect(on(LevelItem.DeathMatch, 3), 1, 2)).toEqual(on(LevelItem.Generate, 3))
  // …and back round to a list with the cut row.
  expect(down(on(LevelItem.DeathMatch, 8), 3)).toEqual(on(LevelItem.Novice, 5))
})

test('R2 SELECT goes into the list, the lit level is the battle\'s map, BACK comes out', { tag: '@nodata' }, () => {
  // exe: 0x42C890..0x42C8A9 — SELECT on an item moves the cursor into its list.
  const list = enterLevelList(FRESH_LEVEL_SELECT, 2)
  expect(list).toEqual(on(LevelItem.Novice, 0, Focus.List))
  // Nothing is picked from the items.
  expect(pickedLevel(FRESH_LEVEL_SELECT)).toBeNull()
  // exe: 0x42CA07..0x42CAB0 — the lit row's path is the battle's map; the
  // list's rows are PLAY1, PLAY2, LUNAR1, HELL3, HELL2, CREEPY2.
  const picked = Array.from({ length: 6 }, (_, presses) => pickedLevel(down(list, presses))?.map)
  expect(picked).toEqual(['PLAY1', 'PLAY2', 'LUNAR1', 'HELL3', 'HELL2', 'CREEPY2'])
  // exe: 0x42D9A2..0x42D9B1 — BACK hands the cursor to the items, the lit item
  // and the list's row as they were.
  expect(leaveLevelList(down(list, 2))).toEqual(on(LevelItem.Novice, 2))
})

test('R3 only DEATH MATCH starts a death match', { tag: '@nodata' }, () => {
  // exe: 0x4282B2..0x4282BC — item 3 sets `[0x5207A9]`, the other lists clear it.
  const pick = (item: LevelItem): ReturnType<typeof pickedLevel> => pickedLevel(enterLevelList(on(item), 2))
  expect(pick(LevelItem.Expert)).toEqual({ map: 'ICEFLOW', deathMatch: false })
  expect(pick(LevelItem.DeathMatch)).toEqual({ map: 'ICEFLOW', deathMatch: true })
  expect(pick(LevelItem.Strategy)).toEqual({ map: 'BOOM', deathMatch: false })
})

test('R4 a level the sides cannot play is dark in the list, and jumped', { tag: '@nodata' }, () => {
  const { Lit, Plain, Dark } = Shade
  const shades = (state: LevelSelect, sides: number): Shade[] => listRows(state, sides, ROWS, FIRST_FIELD_STATES).map((row) => row.shade)
  // exe: 0x429B05..0x429B39 — (30, 30, 30), the dark atlas, when the row's
  // column for the team count is 0; the empty rows with them.
  const three = enterLevelList(on(LevelItem.Strategy), 3)
  expect(three.row).toBe(3)
  expect(shades(three, 3)).toEqual([Dark, Dark, Dark, Lit, Plain, Plain, Dark, Dark, Dark, Dark])
  expect(stepLevelSelect(three, -1, 3).row).toBe(5)
  const four = enterLevelList(on(LevelItem.Strategy), 4)
  expect(shades(four, 4)).toEqual([Dark, Dark, Dark, Lit, Plain, Plain, Plain, Plain, Dark, Dark])
  expect(shades(enterLevelList(on(LevelItem.Strategy), 2), 2)).toEqual([
    Lit, Plain, Plain, Plain, Plain, Plain, Plain, Plain, Dark, Dark
  ])
  // exe: 0x429964..0x4299A8 — (40, 40, 40), dark, for the whole list while the
  // cursor is among the items.
  expect(new Set(shades(on(LevelItem.Expert), 2))).toEqual(new Set([Dark]))
})

test('coming from MULTI-PLAYER lights the first item; back from a skirmish, the one it was started from', { tag: '@nodata' }, () => {
  const played = on(LevelItem.Strategy, 4, Focus.List)
  // exe: 0x42DCA0 — a navigation lights the target's first item.
  expect(openLevelSelect(played)).toEqual(on(LevelItem.Novice, 4))
  // exe: frontend/generate-cursor.md § Back from a skirmish, 0x427151..0x42721D
  // — record 28's row is written by nobody on the way back.
  expect(reopenLevelSelect(played)).toEqual(on(LevelItem.Strategy, 4))
})

test('#925 R1 BACK from the PLAYER screen of a generated level is RANDOM GENERATED LEVEL on the item chosen', { tag: '@nodata' }, () => {
  for (let chosen: GenerateItem = 0; chosen < GENERATE_ITEMS; chosen++) {
    const back = backToGenerate(chosen)
    // exe: 0x42DA8F..0x42DAD2 — record 29 for any generated level, the CUSTOM
    // items' too, whose record 46 it is not; 0x42A3F1..0x42A440 — record 28
    // behind it, lit on GENERATE; no row is written on the way.
    expect(back).toEqual({ item: LevelItem.Generate, focus: Focus.Generate, row: chosen, custom: false })
    // exe: frontend/menus.js record 29 — its six rows, fetext 113..118.
    expect(listRows(back, 2, DEFAULT_STATES, FIRST_FIELD_STATES).map((row) => row.text)).toEqual([113, 114, 115, 116, 117, 118])
    // exe: 0x42D9A2..0x42D9B1 — BACK once more is record 28's items.
    expect(leaveLevelList(back)).toEqual({ ...back, focus: Focus.Items })
  }
})

test('#925 R1 a network game\'s host goes back to the items, not into the record beside', { tag: '@nodata' }, () => {
  // exe: 0x42D83F..0x42D847 — record 28 whatever was picked; 0x42822C..0x428238
  // — its own record comes beside it on the first row.
  expect(backToItems(on(LevelItem.Strategy, 4, Focus.List))).toEqual(on(LevelItem.Strategy))
  expect(backToItems(on(LevelItem.Generate, GenerateItem.DeathmatchRandom, Focus.Generate))).toEqual(on(LevelItem.Generate))
  expect(backToItems({ item: LevelItem.Generate, focus: Focus.Custom, row: 8, custom: true })).toEqual(on(LevelItem.Generate))
})
