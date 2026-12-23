// MULTI-PLAYER SELECT LEVEL — record 28, six items, and the record that stands
// beside them: the level list, record 31, or beside GENERATE record 29, RANDOM
// GENERATED LEVEL, and after its CUSTOM items record 46, CUSTOM LEVEL OPTIONS.
//
// Every rule here is the exe's (`frontend/skirmish-level-select.md`,
// `frontend/level-select-drawing.md`, `frontend/generate-cursor.md` and
// `frontend/custom-generated-level.md` in the disasm repo):
//
// - **The record of the lit item shows beside the items before anything is
//   chosen** (0x42823B..0x42826E); SELECT only moves the cursor into it
//   (0x42C890..0x42C8A9), and BACK brings it out again, the lit item and the
//   record as they were (0x42D9A2..0x42D9B1).
// - **One lit row is carried from record to record** as the lit item moves, cut
//   to the last row of the one that comes: ten rows in the level list, six in
//   GENERATE's record 29 and LEVEL SETUP's record 17
//   (0x42822C..0x428235, 0x4282C3..0x4282CF).
// - **DEATH MATCH is the list's own flag**: picking under item 3 starts a death
//   match, under the others a survival game (0x4282B2..0x4282BC).
// - **Records 29 and 46 skip no row and darken none**: up and down step one and
//   wrap over six and nine (`frontend/generate-cursor.md` § Record 29, § Record
//   46). Record 46 comes to stand beside record 28 in 29's place, on its first
//   row (0x42D2D0..0x42D2D6, 0x42A3F1..0x42A440), and stays there until the lit
//   item moves; SELECT on GENERATE goes to whichever record stands beside it
//   (`[rec28+0x2C]`, 0x42C890..0x42C8A9).
//
// - **LEVEL SETUP has FIELD CONDITIONS, record 17, beside it**: grey while the
//   cursor is in the items, entered by SELECT, up and down a plain step with
//   wrap over its six rows as on record 29 (the walk's table answers 0 for
//   item 5, 0x428312..0x428341). Each row is the label, a space and the value
//   in the head's one colour, left-aligned at the box's edge (0x429B57..
//   0x429BF2, 0x431B90). The rows' states are lib/game/fieldConditions.ts's.
//
// Pure: a state and a press in, a state, rows or a level out.

import type { Game } from './game'
import { FIELD_LABEL_TEXT, FIELD_ROW_COUNT, FIELD_VALUE_TEXT } from './fieldConditions'
import type { FieldStates } from './fieldConditions'
import { CUSTOM_ROW_COUNT, GENERATE_ROW, GENERATE_TEXT, LABEL_TEXT, VALUE_TEXT } from './generated/customLevel'
import type { CustomStates } from './generated/customLevel'
import { GENERATE_ITEMS, GENERATE_ITEM_TEXT } from './generateItems'
import type { GenerateItem } from './generateItems'
import { LEVELS, LEVEL_ROWS, LevelList, enterList, offered, stepLevel } from './skirmishLevels'
import type { LevelIndex, LevelRow, MapName } from './skirmishLevels'
import { shadeOf } from './textShade'
import type { Shade, TextColour } from './textShade'

/** fetext: MULTI-PLAYER SELECT LEVEL, record 28's title (`frontend/menus.js`). */
export const LEVEL_SELECT_TITLE = 105

/** Record 28's items, top to bottom. */
export enum LevelItem {
  Novice = 0,
  Expert = 1,
  Strategy = 2,
  DeathMatch = 3,
  Generate = 4,
  LevelSetup = 5
}
export const ITEM_COUNT = 6

/** fetext: the first item, SURVIVAL-NOVICE; the rest follow it, 106..111. */
export const ITEM_TEXT: LevelRow['text'] = 106

/** The level list an item shows, or null where it leads to another record
 * (the jump table 0x4284C0). */
const LIST_OF: Record<LevelItem, LevelList | null> = {
  [LevelItem.Novice]: LevelList.Novice,
  [LevelItem.Expert]: LevelList.Expert,
  [LevelItem.Strategy]: LevelList.Strategy,
  [LevelItem.DeathMatch]: LevelList.DeathMatch,
  [LevelItem.Generate]: null,
  [LevelItem.LevelSetup]: null
}
export const listOf = (item: LevelItem): LevelList | null => LIST_OF[item]

/** How many rows records 29 and 17 have (`frontend/menus.js`). */
const OTHER_ROWS = 6

/** Which record the cursor is in: the items, the level list, record 29,
 * record 46 or record 17. */
export enum Focus {
  Items = 'items',
  List = 'list',
  Generate = 'generate',
  Custom = 'custom',
  Field = 'field'
}

export interface LevelSelect {
  item: LevelItem
  focus: Focus
  /** The lit row of the record beside the items, carried as they move. */
  row: LevelIndex
  /** Whether record 46 stands beside GENERATE in record 29's place. */
  custom: boolean
}

/** As the program starts: the first item, the first row. */
export const FRESH_LEVEL_SELECT: LevelSelect = { item: LevelItem.Novice, focus: Focus.Items, row: 0, custom: false }

/** The state with `item` lit: the row beside it carried, cut to the record
 * that comes, which is the item's own (0x42823B..0x42826E). */
const withItem = (state: LevelSelect, item: LevelItem): LevelSelect => ({
  item,
  focus: Focus.Items,
  row: Math.min(state.row, (LIST_OF[item] === null ? OTHER_ROWS : LEVEL_ROWS) - 1),
  custom: false
})

/** Coming from MULTI-PLAYER: every navigation lights the first item of the
 * record it goes to (0x42DCA0); the row beside is left as it was. */
export const openLevelSelect = (state: LevelSelect): LevelSelect => withItem(state, LevelItem.Novice)

/** Coming back from a skirmish: lit on the item it was started from
 * (`frontend/generate-cursor.md` § Back from a skirmish, 0x427151..0x42721D),
 * the cursor out of the list, whose row stands. */
export const reopenLevelSelect = (state: LevelSelect): LevelSelect => withItem(state, state.item)

/** A row stepped by one with wrap over `count` (0x42A739..0x42A746 up,
 * 0x42A8A9..0x42A8BA down). */
const wrap = (row: number, by: 1 | -1, count: number): number => (row + by + count) % count

/** One press up (−1) or down (+1), in whichever record the cursor is. */
export function stepLevelSelect(state: LevelSelect, by: 1 | -1, sides: Game['playerCount']): LevelSelect {
  const list = LIST_OF[state.item]
  if (state.focus === Focus.List && list !== null) return { ...state, row: stepLevel(list, state.row, by, sides) }
  if (state.focus === Focus.Generate) return { ...state, row: wrap(state.row, by, GENERATE_ITEMS) }
  if (state.focus === Focus.Custom) return { ...state, row: wrap(state.row, by, CUSTOM_ROW_COUNT) }
  if (state.focus === Focus.Field) return { ...state, row: wrap(state.row, by, FIELD_ROW_COUNT) }
  return withItem(state, (state.item + by + ITEM_COUNT) % ITEM_COUNT)
}

/** SELECT on an item: the cursor goes into the record beside it — its list,
 * onto a row the game's sides can play (0x42C890..0x42C8A9), or GENERATE's
 * record 29, or record 46 when that stands there, or LEVEL SETUP's record 17
 * on the row carried. */
export function enterLevelList(state: LevelSelect, sides: Game['playerCount']): LevelSelect {
  if (state.item === LevelItem.Generate) return { ...state, focus: state.custom ? Focus.Custom : Focus.Generate }
  if (state.item === LevelItem.LevelSetup) return { ...state, focus: Focus.Field }
  const list = LIST_OF[state.item]
  if (list === null) return state
  return { ...state, focus: Focus.List, row: enterList(list, state.row, sides) }
}

/** BACK in the record beside: out of it, onto the item it belongs to; record
 * 46 goes back to record 28 too (`[rec46+0x28]`, 0x42D9A2). */
export const leaveLevelList = (state: LevelSelect): LevelSelect => ({ ...state, focus: Focus.Items })

/** SURVIVAL- or DEATHMATCH-CUSTOM chosen: record 46 comes to stand beside
 * GENERATE, the cursor in it on its first row (0x42D2D0..0x42D2D6). */
export const openCustom = (state: LevelSelect): LevelSelect => ({ ...state, focus: Focus.Custom, row: 0, custom: true })

/** BACK from the first side's PLAYER screen after a generated level was chosen
 * by record 29's `chosen`: record 29 again, whichever the item was, record 46
 * out of its place (0x42DA8F..0x42DAD2, 0x42A3F1..0x42A440). The back routine
 * writes no row, so the item chosen is still the lit one. */
export const backToGenerate = (chosen: GenerateItem): LevelSelect => ({
  item: LevelItem.Generate,
  focus: Focus.Generate,
  row: chosen,
  custom: false
})

/** BACK from the PLAYER screen of a network game's host: record 28 itself, the
 * item as it was lit and the cursor on the items (0x42D83F..0x42D847), its own
 * record beside it on the first row, as nothing stood there when it was entered
 * (0x42822C..0x428238). */
export const backToItems = (state: LevelSelect): LevelSelect => withItem({ ...state, row: 0 }, state.item)

/** What SELECT in the list starts: the lit row's map, and whether it is a
 * death match (0x42CA07..0x42CAB0, 0x4282BC). */
export interface LevelPick {
  map: MapName
  deathMatch: boolean
}

/** The level lit in the list, or null while the cursor is not in one. */
export function pickedLevel(state: LevelSelect): LevelPick | null {
  const list = LIST_OF[state.item]
  if (state.focus !== Focus.List || list === null) return null
  const { map } = LEVELS[list][state.row]
  return map === null ? null : { map, deathMatch: state.item === LevelItem.DeathMatch }
}

/** Record 29's lit item, or null while the cursor is not in it. */
export const litGenerateItem = (state: LevelSelect): GenerateItem | null =>
  state.focus === Focus.Generate ? (state.row as GenerateItem) : null

/** The colours the two row drawers ask for: the lit row of the record the
 * cursor is in, and the others there (0x4298F8..0x429961,
 * 0x429964..0x4299A8). */
const LIT: TextColour = [120, 120, 100]
const PLAIN: TextColour = [90, 90, 70]
/** The record the cursor is not in: the items, and the record beside. */
const ITEMS_AWAY: TextColour = [45, 45, 40]
const LIST_AWAY: TextColour = [40, 40, 40]
/** A level the game's sides cannot play, wherever the cursor is
 * (0x429B05..0x429B39); the level list's alone (`frontend/generate-cursor.md`
 * § The draw). */
const UNOFFERED: TextColour = [30, 30, 30]

/** Where a row's line stands in its box: centred, or left at the box's edge
 * (0x431B90). */
export enum RowAlign {
  Centre = 'centre',
  Left = 'left'
}

/** One row as it is drawn: a fetext id and a shade, and on records 46 and 17
 * a value printed after it on the same line. */
export interface SelectRow {
  text: LevelRow['text']
  shade: Shade
  value: { text: LevelRow['text']; shade: Shade } | null
  align: RowAlign
}

/** The six items. */
export const itemRows = (state: LevelSelect): SelectRow[] =>
  Array.from({ length: ITEM_COUNT }, (_, item) => ({
    text: ITEM_TEXT + item,
    shade: shadeOf(state.focus !== Focus.Items ? ITEMS_AWAY : item === state.item ? LIT : PLAIN),
    value: null,
    align: RowAlign.Centre
  }))

/** The kind-21 head's colour of a row: the record the cursor is not in, its
 * lit row, the rest (0x429964..0x4299AC). */
const headColour = (state: LevelSelect, focus: Focus, row: number): TextColour =>
  state.focus !== focus ? LIST_AWAY : row === state.row ? LIT : PLAIN

/** Record 29: fetext 113 + row, nothing tested (0x4299CA..0x4299D6). */
const generateRows = (state: LevelSelect): SelectRow[] =>
  Array.from({ length: GENERATE_ITEMS }, (_, row) => ({
    text: GENERATE_ITEM_TEXT + row,
    shade: shadeOf(headColour(state, Focus.Generate, row)),
    value: null,
    align: RowAlign.Centre
  }))

/** Record 46: rows 0..7 the label `276 + row` in the head's colour, then the
 * value in (90, 90, 70) whatever the row (0x429A00..0x429AE1); row 8 GENERATE
 * in the head's colour (0x4299E8..0x4299F4). */
const customRows = (state: LevelSelect, states: CustomStates): SelectRow[] =>
  Array.from({ length: CUSTOM_ROW_COUNT }, (_, row) => {
    const shade = shadeOf(headColour(state, Focus.Custom, row))
    if (row === GENERATE_ROW) return { text: GENERATE_TEXT, shade, value: null, align: RowAlign.Centre }
    return {
      text: LABEL_TEXT + row,
      shade,
      value: { text: VALUE_TEXT[row] + states[row], shade: shadeOf(PLAIN) },
      align: RowAlign.Centre
    }
  })

/** Record 17: rows 0..5 the label `297 + row`, a space and the value
 * `base + state`, the whole line in the head's colour and left-aligned
 * (0x429B57..0x429BF2: no colour is set between label and value). */
const fieldRows = (state: LevelSelect, fields: FieldStates): SelectRow[] =>
  Array.from({ length: FIELD_ROW_COUNT }, (_, row) => {
    const shade = shadeOf(headColour(state, Focus.Field, row))
    return {
      text: FIELD_LABEL_TEXT + row,
      shade,
      value: { text: FIELD_VALUE_TEXT[row] + fields[row], shade },
      align: RowAlign.Left
    }
  })

/** The rows of the record beside the items: the level list's ten, record 29's
 * six or record 46's nine beside GENERATE, record 17's six beside LEVEL
 * SETUP. */
export function listRows(
  state: LevelSelect,
  sides: Game['playerCount'],
  custom: CustomStates,
  fields: FieldStates
): SelectRow[] {
  if (state.item === LevelItem.Generate) return state.custom ? customRows(state, custom) : generateRows(state)
  if (state.item === LevelItem.LevelSetup) return fieldRows(state, fields)
  const list = LIST_OF[state.item]
  if (list === null) return []
  return LEVELS[list].map(({ text }, row) => {
    const standing = state.focus === Focus.Items ? LIST_AWAY : row === state.row ? LIT : PLAIN
    return { text, shade: shadeOf(offered(list, row, sides) ? standing : UNOFFERED), value: null, align: RowAlign.Centre }
  })
}
