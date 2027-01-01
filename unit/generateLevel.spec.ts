// GENERATE's RANDOM GENERATED LEVEL, record 29, and what each of its six items
// starts (issue #545 R1..R3): a fresh level code, a typed one, or CUSTOM LEVEL
// OPTIONS' rows, each made into a level the launch's way, and the sides fielded
// on it. Every value asserted is the exe's, cited beside it: the notes are
// `frontend/level-code.md` and `frontend/custom-generated-level.md` in the
// disasm repo, and the values marked "measured" are `frontend/level-code.py`'s,
// which runs the exe's own routines.

import { test, expect } from '@playwright/test'

import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { CrtRand } from '../src/lib/game/generated/crtRand'
import {
  CUSTOM_ROW_COUNT,
  CUSTOM_TITLE,
  CustomRow,
  DEFAULT_STATES,
  GENERATE_ROW,
  GENERATE_TEXT,
  LABEL_TEXT,
  ROW_STATES,
  VALUE_TEXT,
  customParameters,
  stepCustom
} from '../src/lib/game/generated/customLevel'
import { fieldGenerated } from '../src/lib/game/generated/fielding'
import { FrontendRandom } from '../src/lib/game/generated/frontendRandom'
import { LevelSource, launchFromCode, launchFromCustom } from '../src/lib/game/generated/launch'
import { GroundSet, SecondHash, freshCode, levelFromCode, seedFromCode } from '../src/lib/game/generated/levelCode'
import { GENERATE_ITEMS, GENERATE_ITEM_TEXT, GenerateItem, LevelFrom, isDeathMatchItem, levelFrom } from '../src/lib/game/generateItems'
import { Focus, LevelItem, enterLevelList, leaveLevelList, listRows, litGenerateItem, openCustom, stepLevelSelect } from '../src/lib/game/levelSelect'
import type { LevelSelect } from '../src/lib/game/levelSelect'
import type { MapCells } from '../src/lib/game/mapCells'
import { pigsPerSide } from '../src/lib/game/multiPlayerFielding'
import { newSides } from '../src/lib/game/multiPlayerSetup'
import { SlotState } from '../src/lib/game/multiPlayerSlots'
import { seeded } from '../src/lib/game/random'
import type { Team } from '../src/lib/game/teams'
import { Shade } from '../src/lib/game/textShade'

const on = (item: LevelItem, row = 0, focus = Focus.Items, custom = false): LevelSelect => ({ item, row, focus, custom })
const GENERATE = on(LevelItem.Generate)

test.describe('R1 GENERATE opens RANDOM GENERATED LEVEL', () => {
  test('its six items are fetext 113..118 and stand beside GENERATE, dark, before SELECT', { tag: '@nodata' }, () => {
    // exe: frontend/menus.js, record 29 — six items, fetext 113..118
    // (SURVIVAL-CUSTOM, -RANDOM, -CODE, DEATHMATCH-CUSTOM, -RANDOM, -CODE).
    expect(GENERATE_ITEMS).toBe(6)
    expect(GENERATE_ITEM_TEXT).toBe(113)
    const rows = listRows(GENERATE, 2, DEFAULT_STATES, FIRST_FIELD_STATES)
    expect(rows.map((row) => row.text)).toEqual([113, 114, 115, 116, 117, 118])
    // exe: 0x429964..0x4299AC — (40, 40, 40) for every row of a record the
    // cursor is not in.
    expect(new Set(rows.map((row) => row.shade))).toEqual(new Set([Shade.Dark]))
  })

  test('SELECT on GENERATE goes into record 29; its lit item light, the rest plain; BACK comes out', { tag: '@nodata' }, () => {
    // exe: 0x42C890..0x42C8A9 — SELECT goes into the record standing beside.
    const inside = enterLevelList(GENERATE, 2)
    expect(inside.focus).toBe(Focus.Generate)
    // exe: 0x429964..0x4299AC — (120, 120, 100) the lit row, (90, 90, 70) the others.
    expect(listRows({ ...inside, row: 2 }, 2, DEFAULT_STATES, FIRST_FIELD_STATES).map((row) => row.shade)).toEqual([
      Shade.Plain, Shade.Plain, Shade.Lit, Shade.Plain, Shade.Plain, Shade.Plain
    ])
    expect(litGenerateItem({ ...inside, row: 4 })).toBe(GenerateItem.DeathmatchRandom)
    expect(litGenerateItem(GENERATE)).toBeNull()
    // exe: 0x42D9A2..0x42D9B1 — BACK onto the item it belongs to.
    expect(leaveLevelList(inside)).toEqual(GENERATE)
  })

  test('record 29 skips nothing and wraps over six', { tag: '@nodata' }, () => {
    // exe: frontend/generate-cursor.md § Record 29 — up 0x42A739..0x42A746,
    // down 0x42A8A9..0x42A8BA, wrap over the count, no row tested.
    const inside = on(LevelItem.Generate, 0, Focus.Generate)
    expect(stepLevelSelect(inside, -1, 2).row).toBe(5)
    expect(stepLevelSelect({ ...inside, row: 5 }, 1, 2).row).toBe(0)
    expect(stepLevelSelect({ ...inside, row: 2 }, 1, 4).row).toBe(3)
  })

  test('the item maps to where the level comes from, the right word of its name', { tag: '@nodata' }, () => {
    // exe: frontend/menus.js record 29's actions — items 0 and 3 open record
    // 46, 1 and 4 RANDOM (0x42BEC0), 2 and 5 open record 11.
    expect([0, 1, 2, 3, 4, 5].map((item) => levelFrom(item as GenerateItem))).toEqual([
      LevelFrom.Custom, LevelFrom.Random, LevelFrom.Code, LevelFrom.Custom, LevelFrom.Random, LevelFrom.Code
    ])
  })
})

test.describe('R2 RANDOM starts a level from a fresh code', () => {
  test('a fresh code is the exe\'s for its seed, and the seed moves on to the first draw', { tag: '@nodata' }, () => {
    // measured: frontend/level-code.py, 0x41A650 run from each seed [0x51178C].
    const cases: [number, string, number][] = [
      [0, 'LYHLABFARYO', 38],
      [1, 'PGGXRPNRVYS', 41],
      [2, 'MOXAIDWJRFV', 45],
      [1000, 'SRCTLGWLVXU', 3304],
      [123456, 'ANMAZMWWBJX', 9977]
    ]
    for (const [seed, code, nextSeed] of cases) expect(freshCode(new CrtRand(seed))).toEqual({ code, nextSeed })
  })

  test('the front end\'s seed counts its frames and each code feeds the next', { tag: '@nodata' }, () => {
    // exe: frontend/level-code.md § A fresh code — [0x51178C] starts at 0, +1
    // a frontend frame (0x42749A..0x4274A1), the first draw written back
    // (0x41A650..0x41A664). measured: seed 0 → LYHLABFARYO, next 38.
    const random = new FrontendRandom()
    expect(random.freshCode()).toBe('LYHLABFARYO')
    expect(random.seed).toBe(38)
    const counted = new FrontendRandom()
    counted.tick(1000)
    // measured: seed 1000 → SRCTLGWLVXU.
    expect(counted.freshCode()).toBe('SRCTLGWLVXU')
  })

  test('the level is the code\'s set, its parameters 0x41A710\'s, its stream the hash from 3', { tag: '@nodata' }, () => {
    const level = launchFromCode('HOGSOFWAR', DEFAULT_STATES)
    // measured: 'HOGSOFWAR' → ground 3, height 7, water 6, hills 4, sky 2, mines 9, large 6.
    expect(level.parameters).toEqual({ groundSet: GroundSet.Mud, height: 7, water: 6, hills: 4, mirrored: false, sky: 2, mines: 9, large: 6 })
    // exe: 0x41A4F3..0x41A4FD — the map id 0x35 + ground; GENMUD is the fourth set.
    expect(level.map).toBe('GENMUD')
    expect(level.source).toBe(LevelSource.Code)
    // measured: 'ABCDEFGHIJK' hashed from ecx 3 leaves 0x075a0c0e (0x41A507 after 0x41A710).
    expect(launchFromCode('ABCDEFGHIJK', DEFAULT_STATES).seed).toBe(0x075a0c0e)
    // exe: frontend/level-code.md § The parameters — a code sets no PICK-UPS:
    // the row's state goes with it (0x52076C).
    expect(launchFromCode('HOGSOFWAR', [0, 0, 1, 2, 1, 0, 0, 2]).pickUps).toBe(2)
  })
})

test('#925 the launch of a code\'s level writes its set over THEME and no other row; a custom one writes none', { tag: '@nodata' }, () => {
  // CHALKY, no code of this test's.
  const rows = [1, 4, 2, 0, 2, 1, 2, 2]
  // measured: 'HOGSOFWAR' is ground 3. exe: 0x41A756 — `[0x520748]`, which is
  // the THEME row's state (frontend/custom-generated-level.md § The rows, row
  // 1); 0x41A710..0x41A7C7 writes no other row's.
  expect(launchFromCode('HOGSOFWAR', rows).states).toEqual([1, 3, 2, 0, 2, 1, 2, 2])
  // exe: 0x41A7D0..0x41A8A7 — the rows are read there, none is written.
  expect(launchFromCustom(rows, new FrontendRandom()).states).toEqual(rows)
})

test.describe('R2 CODE starts a level from a code the player types', () => {
  test('the code\'s first four letters do not count, and under four the hash starts from nothing', { tag: '@nodata' }, () => {
    // measured: 'ZZZZEFGHIJK' and 'Q9-*EFGHIJK' = 'ABCDEFGHIJK'; 'A' = 'PIG' = 'ABC'.
    expect(launchFromCode('ZZZZEFGHIJK', DEFAULT_STATES).parameters).toEqual(launchFromCode('ABCDEFGHIJK', DEFAULT_STATES).parameters)
    expect(launchFromCode('PIG', DEFAULT_STATES).parameters).toEqual(launchFromCode('A', DEFAULT_STATES).parameters)
    // measured: 'ABCDEFGHIJK' → ground 0, height 6, water 8, hills 4, sky 0, mines 11, large 6.
    expect(launchFromCode('ABCDEFGHIJK', DEFAULT_STATES).parameters).toEqual({
      groundSet: GroundSet.Snow, height: 6, water: 8, hills: 4, mirrored: false, sky: 0, mines: 11, large: 6
    })
  })
})

test.describe('R2 CUSTOM starts a level from CUSTOM LEVEL OPTIONS\' rows', () => {
  test('record 46 is the title 153 over eight labelled rows and GENERATE', { tag: '@nodata' }, () => {
    // exe: frontend/menus.js record 46 — title fetext 153, nine rows; labels
    // 276 + row (0x429A00..0x429A1D), GENERATE 154 (0x4299E8).
    expect([CUSTOM_TITLE, CUSTOM_ROW_COUNT, GENERATE_ROW, LABEL_TEXT, GENERATE_TEXT]).toEqual([153, 9, 8, 276, 154])
    const rows = listRows(on(LevelItem.Generate, 0, Focus.Custom, true), 2, DEFAULT_STATES, FIRST_FIELD_STATES)
    expect(rows.map((row) => row.text)).toEqual([276, 277, 278, 279, 280, 281, 282, 283, 154])
    // exe: 0x429A56..0x429AD9 — each value is its row's first string plus the state.
    expect(VALUE_TEXT).toEqual([290, 497, 287, 284, 287, 306, 293, 287])
    expect(rows.slice(0, 8).map((row) => (row.value === null ? null : row.value.text))).toEqual([290, 497, 288, 286, 288, 306, 293, 288])
    expect(rows[8].value).toBeNull()
    // exe: 0x429A3A..0x429A50 — the value always (90, 90, 70); the label the head's.
    expect(new Set(rows.slice(0, 8).map((row) => (row.value === null ? null : row.value.shade)))).toEqual(new Set([Shade.Plain]))
    expect(rows.map((row) => row.shade)).toEqual([Shade.Lit, ...new Array(8).fill(Shade.Plain)])
  })

  test('CUSTOM brings record 46 beside GENERATE, cursor on its first row, until the item moves', { tag: '@nodata' }, () => {
    // exe: 0x42D2D0..0x42D2D6 — record 46 entered on row 0.
    const custom = openCustom(on(LevelItem.Generate, 3, Focus.Generate))
    expect(custom).toEqual(on(LevelItem.Generate, 0, Focus.Custom, true))
    // exe: [rec46+0x28] = 28 (0x42D9A2) — BACK to record 28, record 46 beside.
    const back = leaveLevelList(custom)
    expect(listRows(back, 2, DEFAULT_STATES, FIRST_FIELD_STATES)).toHaveLength(9)
    // exe: 0x42C890..0x42C8A9 — SELECT on GENERATE goes to the record beside.
    expect(enterLevelList(back, 2).focus).toBe(Focus.Custom)
    // exe: frontend/generate-cursor.md § Record 46 — the item moving brings record 29 back.
    expect(listRows(stepLevelSelect(stepLevelSelect(back, 1, 2), -1, 2), 2, DEFAULT_STATES, FIRST_FIELD_STATES)).toHaveLength(6)
    // § Record 46: nine rows, no row skipped, wrap.
    expect(stepLevelSelect(custom, -1, 2).row).toBe(8)
  })

  test('the rows step with wrap over their counts; GENERATE has none', { tag: '@nodata' }, () => {
    // exe: 0x42B97D..0x42B9C2 — the counts 3, 6, 3, 3, 3, 2, 4, 3.
    expect(ROW_STATES).toEqual([3, 6, 3, 3, 3, 2, 4, 3])
    // exe: 0x41A9DF..0x41AA01, 0x41AB1B, 0x41AAB1 — the cold start's states.
    expect(DEFAULT_STATES).toEqual([0, 0, 1, 2, 1, 0, 0, 1])
    // exe: 0x42B9CF..0x42B9E4 — below 0 to count − 1, at the count to 0.
    expect(stepCustom(DEFAULT_STATES, CustomRow.Theme, -1)[CustomRow.Theme]).toBe(5)
    expect(stepCustom(DEFAULT_STATES, CustomRow.Height, 1)[CustomRow.Height]).toBe(0)
    expect(stepCustom(DEFAULT_STATES, CustomRow.Mirrored, 1)[CustomRow.Mirrored]).toBe(1)
    // exe: 0x42B971..0x42B974 — row 8 is past the table.
    expect(stepCustom(DEFAULT_STATES, GENERATE_ROW, 1)).toEqual(DEFAULT_STATES)
  })

  test('the rows make 0x41A7D0\'s parameters, the hills T / 2 off the stream', { tag: '@nodata' }, () => {
    // measured: states land 1, mines 1, height 1, vehicles 1, mirror 1, sky 3 →
    // height 6, water 5, mirror 1, sky 3, mines 5, large 4.
    const states = [1, 2, 1, 1, 1, 1, 3, 0]
    const stream = new CrtRand(1)
    const got = customParameters(states, stream)
    expect({ ...got, hills: 0 }).toEqual({ groundSet: GroundSet.Brack, height: 6, water: 5, hills: 0, mirrored: true, sky: 3, mines: 5, large: 4 })
    // exe: frontend/custom-generated-level.md § The launch, 0x41A83A..0x41A854 —
    // T = (rand % 10 + rand % 10) / 2 + 1 then halved, by the runtime's rand
    // (s·214013 + 2531011, bits 16..30) from state 1.
    let s = 1
    const rand = (): number => {
      s = (Math.imul(s, 214013) + 2531011) >>> 0
      return (s >>> 16) & 0x7fff
    }
    const a = rand() % 10
    const b = rand() % 10
    expect(got.hills).toBe(Math.trunc((Math.trunc((a + b) / 2) + 1) / 2))
  })

  test('the launch makes a fresh code after the rows and hashes it from 26', { tag: '@nodata' }, () => {
    const random = new FrontendRandom()
    const level = launchFromCustom(DEFAULT_STATES, random)
    // exe: 0x41A89E — a fresh code on one machine; measured: seed 0 → LYHLABFARYO.
    expect(level.code).toBe('LYHLABFARYO')
    expect(level.source).toBe(LevelSource.Custom)
    // exe: 0x41A685 `mov ecx, 0x1a` left for the hash at 0x41A507.
    expect(level.seed).toBe(seedFromCode('LYHLABFARYO', SecondHash.AfterCustom))
    // measured: 'ABCDEFGHIJK' from ecx 26 leaves 0x3a9a518e.
    expect(seedFromCode('ABCDEFGHIJK', SecondHash.AfterCustom)).toBe(0x3a9a518e)
    // exe: THEME is [0x520748] itself, so SNOWY is GENSNOW.
    expect(level.map).toBe('GENSNOW')
  })

  test('a generated level fields every side, its pigs dropped and standing on the made ground', { tag: '@nodata' }, () => {
    const teams: Team[] = Array.from({ length: 6 }, (_, nation) => ({
      name: `TEAM ${nation}`,
      pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
    }))
    const sides = newSides([SlotState.Player, SlotState.Player, SlotState.Cpu], teams, seeded(1))
    const flat: MapCells = { flags: () => 1, height: () => 1000 }
    const { squads, drop } = fieldGenerated(flat, [], { sides, pigs: FIRST_FIELD_STATES[FieldRow.Pigs] }, { mirrored: false, pickUps: 1 }, new CrtRand(7))
    // exe: 0x4A68D0 — as many pigs a side as 0x450AB0 says, side after side.
    const each = pigsPerSide(3, FIRST_FIELD_STATES[FieldRow.Pigs])
    expect(squads.map((squad) => squad.spawns.length)).toEqual([each, each, each])
    expect(drop.pigs).toHaveLength(3 * each)
    // exe: 0x453E68..0x453E77 — each at its dropped tile's centre.
    expect(squads[1].spawns[0].x).toBe(drop.pigs[each].x)
    expect(squads[1].spawns[0].z).toBe(drop.pigs[each].z)
  })
})

test.describe('R3 SURVIVAL and DEATHMATCH set the game type', () => {
  test('the death match is whether the lit item is 3 or more', { tag: '@nodata' }, () => {
    // exe: 0x42C9F5..0x42C9FC — [0x5207A9] = (lit item ≥ 3).
    expect([0, 1, 2, 3, 4, 5].map((item) => isDeathMatchItem(item as GenerateItem))).toEqual([false, false, false, true, true, true])
  })
})
