// MULTI-PLAYER SELECT LEVEL — record 28, six items, and the record that stands
// beside them: the level list, record 31.
//
// Every rule here is the exe's (`frontend/skirmish-level-select.md` and
// `frontend/level-select-drawing.md` in the disasm repo):
//
// - **The list of the lit item shows beside the items before anything is
//   chosen** (0x42823B..0x42826E); SELECT only moves the cursor into it
//   (0x42C890..0x42C8A9), and BACK brings it out again, the lit item and the
//   list as they were (0x42D9A2..0x42D9B1).
// - **One lit row is carried from record to record** as the lit item moves, cut
//   to the last row of the one that comes: ten rows in the level list, six in
//   GENERATE's record 29 and LEVEL SETUP's record 17
//   (0x42822C..0x428235, 0x4282C3..0x4282CF).
// - **DEATH MATCH is the list's own flag**: picking under item 3 starts a death
//   match, under the others a survival game (0x4282B2..0x4282BC).
//
// Records 29 and 17 are not built (senyaak/pigs-of-worldwar#545 and #695): an
// item that leads there lights, and choosing it stays.
//
// Pure: a state and a press in, a state, rows or a level out.

import type { Game } from './game'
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

/** Which of the two records the cursor is in. */
export enum Focus {
  Items = 'items',
  List = 'list'
}

export interface LevelSelect {
  item: LevelItem
  focus: Focus
  /** The lit row of the record beside the items, carried as they move. */
  row: LevelIndex
}

/** As the program starts: the first item, the first row. */
export const FRESH_LEVEL_SELECT: LevelSelect = { item: LevelItem.Novice, focus: Focus.Items, row: 0 }

/** The state with `item` lit: the row beside it carried, cut to the record
 * that comes. */
const withItem = (state: LevelSelect, item: LevelItem): LevelSelect => ({
  item,
  focus: Focus.Items,
  row: Math.min(state.row, (LIST_OF[item] === null ? OTHER_ROWS : LEVEL_ROWS) - 1)
})

/** Coming from MULTI-PLAYER: every navigation lights the first item of the
 * record it goes to (0x42DCA0); the row beside is left as it was. */
export const openLevelSelect = (state: LevelSelect): LevelSelect => withItem(state, LevelItem.Novice)

/** Coming back from a skirmish: lit on the item it was started from
 * (`frontend/generate-cursor.md` § Back from a skirmish, 0x427151..0x42721D),
 * the cursor out of the list, whose row stands. */
export const reopenLevelSelect = (state: LevelSelect): LevelSelect => withItem(state, state.item)

/** One press up (−1) or down (+1), in whichever record the cursor is. */
export function stepLevelSelect(state: LevelSelect, by: 1 | -1, sides: Game['playerCount']): LevelSelect {
  const list = LIST_OF[state.item]
  if (state.focus === Focus.List && list !== null) return { ...state, row: stepLevel(list, state.row, by, sides) }
  return withItem(state, (state.item + by + ITEM_COUNT) % ITEM_COUNT)
}

/** SELECT on an item: the cursor goes into its list, onto a row the game's
 * sides can play (0x42C890..0x42C8A9). An item whose record is not built stays. */
export function enterLevelList(state: LevelSelect, sides: Game['playerCount']): LevelSelect {
  const list = LIST_OF[state.item]
  if (list === null) return state
  return { ...state, focus: Focus.List, row: enterList(list, state.row, sides) }
}

/** BACK in the list: out of it, onto the item it belongs to. */
export const leaveLevelList = (state: LevelSelect): LevelSelect => ({ ...state, focus: Focus.Items })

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

/** The colours the two row drawers ask for: the lit row of the record the
 * cursor is in, and the others there (0x4298F8..0x429961,
 * 0x429964..0x4299A8). */
const LIT: TextColour = [120, 120, 100]
const PLAIN: TextColour = [90, 90, 70]
/** The record the cursor is not in: the items, and the list. */
const ITEMS_AWAY: TextColour = [45, 45, 40]
const LIST_AWAY: TextColour = [40, 40, 40]
/** A level the game's sides cannot play, wherever the cursor is
 * (0x429B05..0x429B39). */
const UNOFFERED: TextColour = [30, 30, 30]

/** One row as it is drawn: a fetext id and a shade. */
export interface SelectRow {
  text: LevelRow['text']
  shade: Shade
}

/** The six items. */
export const itemRows = (state: LevelSelect): SelectRow[] =>
  Array.from({ length: ITEM_COUNT }, (_, item) => ({
    text: ITEM_TEXT + item,
    shade: shadeOf(state.focus === Focus.List ? ITEMS_AWAY : item === state.item ? LIT : PLAIN)
  }))

/** The ten rows of the list beside them, none where the lit item has none. */
export function listRows(state: LevelSelect, sides: Game['playerCount']): SelectRow[] {
  const list = LIST_OF[state.item]
  if (list === null) return []
  return LEVELS[list].map(({ text }, row) => {
    const standing = state.focus === Focus.Items ? LIST_AWAY : row === state.row ? LIT : PLAIN
    return { text, shade: shadeOf(offered(list, row, sides) ? standing : UNOFFERED) }
  })
}
